"""Write a zip backup with database data and uploaded media.

The zip has:
* ``database.json`` - Django ``dumpdata`` output for all apps.
* ``manifest.json`` - time, Django version, database engine and file counts.
* ``media/...`` - every file in ``MEDIA_ROOT``, when it exists.

Restore steps are in SETUP.md. Old backups are removed by ``--keep``.
"""
import io
import json
import zipfile
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import connection
from django.utils import timezone
from django import get_version

PREFIX = 'kimz-pms-backup-'
EXCLUDED_APPS = ('contenttypes', 'auth.permission', 'sessions', 'audit')


class Command(BaseCommand):
    help = 'Write a zip backup with the database data and uploaded media.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--output', default='',
            help='Folder for the zip file. Defaults to the BACKUP_DIR setting.',
        )
        parser.add_argument(
            '--keep', type=int, default=None,
            help='Keep only this many newest backups. 0 keeps all. '
                 'Defaults to BACKUP_KEEP.',
        )

    def handle(self, *args, **options):
        output_dir = Path(options['output'] or settings.BACKUP_DIR)
        output_dir.mkdir(parents=True, exist_ok=True)
        keep = settings.BACKUP_KEEP if options['keep'] is None else options['keep']

        now = timezone.localtime()
        target = output_dir / f'{PREFIX}{now.strftime("%Y%m%d-%H%M%S-%f")}.zip'

        buffer = io.StringIO()
        dump_args = ['dumpdata']
        for label in EXCLUDED_APPS:
            dump_args.extend(['--exclude', label])
        dump_args.extend(['--indent', '2'])
        call_command(*dump_args, stdout=buffer)
        database_json = buffer.getvalue()

        media_root = Path(settings.MEDIA_ROOT)
        media_files = []
        if media_root.exists():
            media_files = sorted(
                path for path in media_root.rglob('*') if path.is_file()
            )

        manifest = {
            'created_at': now.isoformat(),
            'django_version': get_version(),
            'database_engine': connection.settings_dict.get('ENGINE', ''),
            'database_name': str(
                connection.settings_dict.get('NAME', '')
            ).replace('\\', '/').rsplit('/', 1)[-1],
            'has_database': True,
            'media_files': len(media_files),
        }

        with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('database.json', database_json)
            archive.writestr('manifest.json', json.dumps(manifest, indent=2))
            for path in media_files:
                relative = path.relative_to(media_root).as_posix()
                archive.write(path, f'media/{relative}')

        removed = self.prune(output_dir, keep, target)
        self.stdout.write(self.style.SUCCESS(
            f'Backup written: {target} '
            f'({len(media_files)} media files).'
        ))
        if removed:
            self.stdout.write(
                f'Removed {len(removed)} old backup(s): '
                + ', '.join(path.name for path in removed)
            )
        return str(target)

    def prune(self, output_dir, keep, keep_path):
        """Delete old backup zips, but never the backup just written."""
        if keep <= 0:
            return []
        backups = sorted(
            (
                path for path in output_dir.glob(f'{PREFIX}*.zip')
                if path.is_file()
            ),
            key=lambda path: (path.stat().st_mtime_ns, path.name),
            reverse=True,
        )
        removed = []
        for path in backups[keep:]:
            if path.resolve() == keep_path.resolve():
                continue
            path.unlink()
            removed.append(path)
        return removed

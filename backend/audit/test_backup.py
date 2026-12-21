"""backup_data writes a zip with data and media, then prunes old zips."""
import io
import json
import shutil
import tempfile
import time
import zipfile
from pathlib import Path

from django.core.management import call_command
from django.test import TestCase, override_settings

from projects.models import Project
from users.models import Enterprise, User


class BackupDataTests(TestCase):
    def setUp(self):
        self.temp_dir = Path(tempfile.mkdtemp())
        self.backup_dir = self.temp_dir / 'backups'
        self.media_dir = self.temp_dir / 'media'
        self.media_dir.mkdir()
        self.override = override_settings(
            BACKUP_DIR=str(self.backup_dir),
            BACKUP_KEEP=2,
            MEDIA_ROOT=str(self.media_dir),
        )
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.addCleanup(shutil.rmtree, self.temp_dir, True)

        company = Enterprise.objects.create(name='Backup Co', domain='backup.test')
        user = User.objects.create_user(
            username='backup_admin', email='admin@backup.test',
            password='Password123!', role='ADMIN', enterprise=company,
        )
        Project.objects.create(
            name='Backup Marker Project', key='BKUP', created_by=user,
        )
        (self.media_dir / 'uploads').mkdir()
        (self.media_dir / 'uploads' / 'note.txt').write_text('hello media')

    def run_backup(self, **options):
        out = io.StringIO()
        call_command('backup_data', stdout=out, **options)
        return out.getvalue()

    def test_backup_contains_database_manifest_and_media(self):
        self.run_backup()
        backups = list(self.backup_dir.glob('kimz-pms-backup-*.zip'))
        self.assertEqual(len(backups), 1)

        with zipfile.ZipFile(backups[0]) as archive:
            names = archive.namelist()
            self.assertIn('database.json', names)
            self.assertIn('manifest.json', names)
            self.assertIn('media/uploads/note.txt', names)

            manifest = json.loads(archive.read('manifest.json'))
            self.assertEqual(manifest['media_files'], 1)
            self.assertTrue(manifest['django_version'])

            data = json.loads(archive.read('database.json'))
            project_rows = [
                row for row in data
                if row['model'] == 'projects.project'
            ]
            self.assertEqual(
                [row['fields']['name'] for row in project_rows],
                ['Backup Marker Project'],
            )
            self.assertNotIn(
                'audit', {row['model'].split('.')[0] for row in data},
            )

    def test_keep_removes_old_backups(self):
        self.run_backup()
        time.sleep(0.01)
        self.run_backup()
        time.sleep(0.01)
        output = self.run_backup(keep=2)
        backups = list(self.backup_dir.glob('kimz-pms-backup-*.zip'))
        self.assertEqual(len(backups), 2)
        self.assertIn('Removed 1 old backup', output)

        self.run_backup(keep=1)
        backups = list(self.backup_dir.glob('kimz-pms-backup-*.zip'))
        self.assertEqual(len(backups), 1)

        self.run_backup(keep=0)
        backups = list(self.backup_dir.glob('kimz-pms-backup-*.zip'))
        self.assertEqual(len(backups), 2)

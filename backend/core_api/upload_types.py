"""Refuse uploads that are executable or can run as a page.

An attachment is opened by a colleague, and the file may later be stored,
forwarded, or copied to a share, where the download headers the app sets no
longer apply. So the upload itself is refused: a program (.exe, .bat, .sh,
.jar) or a document that a browser can run (HTML, SVG) never enters the
database.

Both the file name and the declared ``Content-Type`` are checked, because
either one can lie on its own. Use ``validate_uploaded_file`` as a serializer
field validator (``validate_file``) or call ``check_uploaded_file`` directly
where a view saves a file without a serializer.
"""
from rest_framework.exceptions import ValidationError

BLOCKED_EXTENSIONS = {
    # Programs and scripts.
    '.app', '.bat', '.cmd', '.com', '.cpl', '.dll', '.exe', '.gadget', '.hta',
    '.iso', '.jar', '.js', '.jse', '.lnk', '.msi', '.msp', '.pif', '.ps1',
    '.psm1', '.reg', '.scr', '.sh', '.vbe', '.vbs', '.wsf', '.wsh',
    # Server-side code, in case the file is ever copied to a web root.
    '.php', '.phtml', '.py', '.rb', '.asp', '.aspx', '.jsp',
    # Documents a browser renders as a page.
    '.htm', '.html', '.shtml', '.svg', '.svgz', '.xhtml',
    # Installers for phones and desktops.
    '.apk', '.deb', '.dmg', '.pkg', '.rpm',
}

BLOCKED_CONTENT_TYPES = {
    'application/java-archive',
    'application/javascript',
    'application/vnd.android.package-archive',
    'application/vnd.microsoft.portable-executable',
    'application/x-dosexec',
    'application/x-elf',
    'application/x-executable',
    'application/x-msdownload',
    'application/x-msdos-program',
    'application/x-msi',
    'application/x-php',
    'application/x-sh',
    'application/x-sharedlib',
    'application/x-shockwave-flash',
    'application/xhtml+xml',
    'image/svg+xml',
    'text/html',
    'text/javascript',
    'text/x-php',
    'text/x-python',
    'text/x-shellscript',
}


def find_blocked_extension(name):
    """Return the blocked suffix in ``name``, or ``None``.

    The last two suffixes are checked, so ``report.exe.pdf`` is refused too.
    Some clients and file managers decide how to open a file from a suffix
    that is not the last one.
    """
    base = (name or '').replace('\\', '/').rsplit('/', 1)[-1].lower()
    for part in base.split('.')[1:][-2:]:
        suffix = '.' + part
        if suffix in BLOCKED_EXTENSIONS:
            return suffix
    return None


def check_uploaded_file(upload):
    """Raise ``ValidationError`` when the upload is a program or a page."""
    extension = find_blocked_extension(getattr(upload, 'name', ''))
    if extension:
        raise ValidationError(
            f'Cannot upload {extension} files. Send documents, images, archives or text.'
        )

    content_type = (getattr(upload, 'content_type', '') or '')
    content_type = content_type.split(';')[0].strip().lower()
    if content_type in BLOCKED_CONTENT_TYPES:
        raise ValidationError(f'Cannot upload files of type {content_type}.')


def validate_uploaded_file(value):
    """Serializer validator: check a file field and return it unchanged."""
    check_uploaded_file(value)
    return value

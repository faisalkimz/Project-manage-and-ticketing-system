"""Neutralise spreadsheet formulas in exported CSV cells.

Excel, LibreOffice and Google Sheets run any cell that starts with ``=``, ``+``,
``-``, ``@``, a tab or a carriage return as a formula. Task titles, project names
and usernames come from users, so a project called
``=HYPERLINK("http://evil.test","open")`` or ``=cmd|'/c calc'!A1`` would run on
the machine of whoever opens the export. Such a cell gets a leading apostrophe,
which the spreadsheets read as "this cell is text".
"""

FORMULA_PREFIXES = ('=', '+', '-', '@', '\t', '\r')


def safe_csv_cell(value):
    if isinstance(value, str) and value.startswith(FORMULA_PREFIXES):
        return "'" + value
    return value


def safe_csv_row(row):
    return [safe_csv_cell(value) for value in row]

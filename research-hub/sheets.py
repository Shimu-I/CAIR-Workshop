"""Reads .xlsx and .csv files into plain rows, with the standard library only."""
import csv
import io
import posixpath
import re
import zipfile
from xml.etree import ElementTree

MAX_ROWS, MAX_COLUMNS, MAX_UNPACKED = 5000, 60, 150 * 1024 * 1024


class SheetError(ValueError):
    pass


def read_table(raw):
    """Returns one list of rows per visible sheet. Every cell is [text, link]; link is "" when there is none."""
    if raw.startswith(b"\xd0\xcf\x11\xe0"):
        raise SheetError("This is an old .xls file or has a password. In Excel, use Save As and choose .xlsx.")
    if not raw.startswith(b"PK"):
        return [read_csv(raw)]
    try:
        return read_xlsx(raw)
    except (zipfile.BadZipFile, ElementTree.ParseError, KeyError, IndexError, ValueError, NotImplementedError, RuntimeError) as error:
        if isinstance(error, SheetError):
            raise
        raise SheetError("This file could not be read. Save it again as .xlsx and try once more.")


def read_csv(raw):
    if b"\0" in raw[:4096] and not raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        raise SheetError("Choose an Excel file (.xlsx) or a .csv file.")
    for encoding in ("utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig", "cp1252", "latin-1"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    first = text.split("\n", 1)[0]
    separator = max(",;\t", key=first.count)
    try:
        rows = list(csv.reader(io.StringIO(text, newline=""), delimiter=separator))
    except csv.Error:
        raise SheetError("This .csv file could not be read.")
    return [[[cell.strip(), ""] for cell in row[:MAX_COLUMNS]] for row in rows[:MAX_ROWS]]


def read_xlsx(raw):
    book = zipfile.ZipFile(io.BytesIO(raw))
    if sum(info.file_size for info in book.infolist()) > MAX_UNPACKED:
        raise SheetError("This file is too large.")
    names = set(book.namelist())

    def xml(path):
        data = book.read(path)
        if b"<!DOCTYPE" in data or b"<!ENTITY" in data:
            raise SheetError("This file could not be read.")
        return ElementTree.fromstring(data)

    def targets(path):
        """The files and web addresses a part refers to, by id."""
        folder, name = posixpath.split(path)
        rels = f"{folder}/_rels/{name}.rels"
        return {r.get("Id"): r.get("Target", "") for r in xml(rels)} if rels in names else {}

    def text_of(node):
        # Rich text comes in runs; phonetic hints (rPh) are not part of the text.
        return "".join(t.text or "" for part in node if not part.tag.endswith("}rPh") for t in part.iter() if t.tag.endswith("}t"))

    def ref_id(node):
        return next((v for k, v in node.attrib.items() if k.endswith("}id")), None)

    if "xl/workbook.xml" not in names:
        raise SheetError("Choose an Excel file (.xlsx) or a .csv file.")
    shared = [text_of(si) for si in xml("xl/sharedStrings.xml")] if "xl/sharedStrings.xml" in names else []
    parts, sheets = targets("xl/workbook.xml"), []
    for sheet in xml("xl/workbook.xml").iterfind("{*}sheets/{*}sheet"):
        target = parts.get(ref_id(sheet), "")
        path = target.lstrip("/") if target.startswith("/") else posixpath.normpath("xl/" + target)
        if sheet.get("state", "visible") != "visible" or path not in names:
            continue
        root, links = xml(path), targets(path)
        addresses = {}
        for link in root.iterfind("{*}hyperlinks/{*}hyperlink"):
            addresses[link.get("ref", "").split(":")[0]] = links.get(ref_id(link), "")
        rows = []
        for row in root.iterfind("{*}sheetData/{*}row"):
            cells = []
            for cell in row.iterfind("{*}c"):
                ref = cell.get("r", "")
                column = column_number(ref) if ref else len(cells)
                if column >= MAX_COLUMNS:
                    continue
                value, kind = cell.find("{*}v"), cell.get("t")
                text = (value.text or "") if value is not None else ""
                if kind == "s" and text:
                    text = shared[int(text)]
                elif kind == "inlineStr":
                    inline = cell.find("{*}is")
                    text = text_of(inline) if inline is not None else ""
                elif kind == "e":
                    text = ""
                formula = cell.find("{*}f")
                found = re.match(r'\s*HYPERLINK\(\s*"([^"]+)"', formula.text or "", re.I) if formula is not None else None
                cells += [["", ""] for _ in range(column + 1 - len(cells))]
                cells[column] = [text.replace("_x000D_", "").strip(), found.group(1) if found else addresses.get(ref, "")]
            rows.append(cells)
            if len(rows) >= MAX_ROWS:
                break
        sheets.append(rows)
    return sheets


def column_number(ref):
    number = 0
    for letter in re.match(r"[A-Z]+", ref).group():
        number = number * 26 + ord(letter) - 64
    return number - 1

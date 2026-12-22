import type { CellValue, ColumnFormat, WorkbookSheets } from '@erc-mission-control/data-access';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

// A small .xlsx reader and writer for the import template: cell values only, no styles, formulas'
// cached results as they are. The template's columns are fixed, so a general spreadsheet library
// isn't needed. Dates and times come back as Excel's plain numbers; the parser knows which is which.

const MAX_UNZIPPED_BYTES = 30_000_000;
const MAX_ROWS = 10_000;
const MAX_COLUMNS = 100;

/** The file can't be read as a workbook; the message is shown to the head judge. */
export class XlsxError extends Error {}

export function readXlsx(data: Uint8Array): WorkbookSheets {
  const files = unzip(data);
  const xml = (path: string) => (files[path] ? parseXml(files[path]) : null);
  // The format lets a program name its parts freely; the relationships say which is which.
  const root = readRelationships(xml('_rels/.rels'), '');
  const workbookPath = pathByType(root, 'officeDocument') ?? 'xl/workbook.xml';
  const workbook = xml(workbookPath);
  const relationshipsXml = xml(workbookPath.replace(/([^/]+)$/, '_rels/$1.rels'));
  if (!workbook || !relationshipsXml) {
    throw new XlsxError('This is not an Excel .xlsx file.');
  }
  const date1904 = elements(workbook, 'workbookPr')[0]?.getAttribute('date1904');
  if (date1904 === '1' || date1904 === 'true') {
    throw new XlsxError(
      'This file uses the 1904 date system, which shifts every date. Copy the data into a fresh template.',
    );
  }

  const relationships = readRelationships(relationshipsXml, workbookPath);
  const stringsPath = pathByType(relationships, 'sharedStrings') ?? 'xl/sharedStrings.xml';
  const strings = elements(xml(stringsPath), 'si').map(richText);
  const sheets: WorkbookSheets = {};
  for (const sheet of elements(workbook, 'sheet')) {
    const id = [...sheet.attributes].find((a) => a.localName === 'id')?.value ?? null;
    const path = relationships.find((r) => r.id === id)?.path ?? '';
    sheets[sheet.getAttribute('name') ?? ''] = readRows(xml(path), strings);
  }
  return sheets;
}

interface Relationship {
  id: string | null;
  type: string;
  /** From the root of the zip. */
  path: string;
}

/** `source` is the part the relationships belong to; relative targets start from its folder. */
function readRelationships(xml: Document | null, source: string): Relationship[] {
  return elements(xml, 'Relationship').map((r) => {
    const target = r.getAttribute('Target') ?? '';
    const parts = target.startsWith('/') ? [] : source.split('/').slice(0, -1);
    for (const part of target.split('/')) {
      if (part === '..') {
        parts.pop();
      } else if (part !== '' && part !== '.') {
        parts.push(part);
      }
    }
    return { id: r.getAttribute('Id'), type: r.getAttribute('Type') ?? '', path: parts.join('/') };
  });
}

function pathByType(relationships: Relationship[], type: string): string | undefined {
  return relationships.find((r) => r.type.endsWith(`/${type}`))?.path;
}

function unzip(data: Uint8Array): Record<string, Uint8Array> {
  let total = 0;
  try {
    return unzipSync(data, {
      filter: ({ name, originalSize }) => {
        if (!/\.(xml|rels)$/.test(name)) {
          return false;
        }
        total += originalSize;
        if (total > MAX_UNZIPPED_BYTES) {
          throw new XlsxError('This file is too large.');
        }
        return true;
      },
    });
  } catch (error) {
    throw error instanceof XlsxError
      ? error
      : new XlsxError('This is not an Excel .xlsx file, or it is password-protected.');
  }
}

function parseXml(bytes: Uint8Array): Document {
  const doc = new DOMParser().parseFromString(strFromU8(bytes), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new XlsxError('This Excel file is damaged.');
  }
  return doc;
}

/** By local name: some programs write the same elements with a namespace prefix. */
function elements(root: Document | Element | null, name: string): Element[] {
  return root ? [...root.getElementsByTagNameNS('*', name)] : [];
}

/** All text runs of a string, without the phonetic hints (`rPh`) Excel may store beside them. */
function richText(element: Element): string {
  return decodeText(
    elements(element, 't')
      .filter((t) => t.parentElement?.localName !== 'rPh')
      .map((t) => t.textContent ?? '')
      .join(''),
  );
}

/** Excel stores some characters, such as a carriage return, as `_x000D_`. */
function decodeText(text: string): string {
  return text
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\r\n?/g, '\n');
}

function readRows(sheet: Document | null, strings: string[]): CellValue[][] {
  const rows: CellValue[][] = [];
  let rowNumber = 0;
  for (const row of elements(sheet, 'row')) {
    rowNumber = Number(row.getAttribute('r')) || rowNumber + 1;
    const cells: CellValue[] = [];
    let index = -1;
    for (const cell of elements(row, 'c')) {
      const letters = /^[A-Z]+/.exec(cell.getAttribute('r') ?? '')?.[0];
      index = letters ? columnIndex(letters) : index + 1;
      const value = index < MAX_COLUMNS ? cellValue(cell, strings) : null;
      if (value !== null) {
        cells[index] = value;
      }
    }
    if (cells.length === 0) {
      continue;
    }
    if (rowNumber > MAX_ROWS) {
      throw new XlsxError(`A sheet has data below row ${MAX_ROWS}.`);
    }
    rows[rowNumber - 1] = Array.from(cells, (value) => value ?? null);
  }
  return Array.from(rows, (row) => row ?? []);
}

function cellValue(cell: Element, strings: string[]): CellValue {
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') {
    return richText(cell) || null;
  }
  const raw = elements(cell, 'v')[0]?.textContent ?? '';
  if (raw === '') {
    return null;
  }
  switch (type) {
    case 's':
      return strings[Number(raw)] || null;
    case 'b':
      return raw === '1';
    case 'str':
      return decodeText(raw);
    case 'e':
    case 'd':
      return raw;
    default:
      return Number(raw);
  }
}

function columnIndex(letters: string): number {
  return [...letters].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function columnLetters(index: number): string {
  const rest = Math.floor(index / 26);
  return (rest > 0 ? columnLetters(rest - 1) : '') + String.fromCharCode(65 + (index % 26));
}

export interface SheetColumn {
  header: string;
  width: number;
  format: ColumnFormat;
  /** Offered as a drop-down list. */
  options?: readonly string[];
}

export interface SheetToWrite {
  name: string;
  columns: SheetColumn[];
  rows: CellValue[][];
}

// Indexes into <cellXfs> below.
const STYLES: Record<ColumnFormat | 'header', number> = {
  number: 0,
  header: 1,
  text: 2,
  date: 3,
  time: 4,
};
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const DOC_RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const CONTENT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

export function writeXlsx(sheets: SheetToWrite[]): Uint8Array<ArrayBuffer> {
  const numbers = sheets.map((_, i) => i + 1);
  const files: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/>${numbers.map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${CONTENT}.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${DOC_RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${DOC_RELS}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACKAGE}/relationships">${numbers.map((n) => `<Relationship Id="rId${n}" Type="${DOC_RELS}/worksheet" Target="worksheets/sheet${n}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${DOC_RELS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0"/><xf numFmtId="0" fontId="1" applyFont="1"/><xf numFmtId="49" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="20" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sheet);
  });
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, body]) => [path, strToU8(XML + body)])),
  ) as Uint8Array<ArrayBuffer>;
}

function sheetXml({ columns, rows }: SheetToWrite): string {
  const cell = (value: CellValue, column: number, row: number, style: number) => {
    const ref = `r="${columnLetters(column)}${row}" s="${style}"`;
    if (value === null || value === '') {
      return '';
    }
    return typeof value === 'number'
      ? `<c ${ref}><v>${value}</v></c>`
      : `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
  };
  const header = columns.map((c, i) => cell(c.header, i, 1, STYLES.header)).join('');
  const body = rows
    .map(
      (row, r) =>
        `<row r="${r + 2}">${row.map((v, i) => cell(v, i, r + 2, STYLES[columns[i].format])).join('')}</row>`,
    )
    .join('');
  const lists = columns.flatMap((c, i) => {
    const letters = columnLetters(i);
    return c.options
      ? `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${letters}2:${letters}1000"><formula1>"${escapeXml(c.options.join(','))}"</formula1></dataValidation>`
      : [];
  });
  return (
    `<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" style="${STYLES[c.format]}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData><row r="1">${header}</row>${body}</sheetData>` +
    (lists.length > 0
      ? `<dataValidations count="${lists.length}">${lists.join('')}</dataValidations>`
      : '') +
    '</worksheet>'
  );
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

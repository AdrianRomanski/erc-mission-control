import { type CellValue, TEMPLATE, type TemplateColumn } from '@erc-mission-control/data-access';
import { type SheetToWrite, writeXlsx } from './xlsx';

export const TEMPLATE_FILE_NAME = 'erc-import-template.xlsx';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type SheetRows = Partial<Record<keyof typeof TEMPLATE, CellValue[][]>>;

/**
 * The import template: a guide sheet (ignored by the import), then the four sheets with their
 * headers. Built from the same column list the parser reads, so the two can't drift apart. `rows`
 * fills the sheets, for tests.
 */
export function buildTemplate(rows: SheetRows = {}): Uint8Array<ArrayBuffer> {
  const keys = Object.keys(TEMPLATE) as (keyof typeof TEMPLATE)[];
  const columnsOf = (key: keyof typeof TEMPLATE) =>
    Object.values<TemplateColumn>(TEMPLATE[key].columns);
  const sheets = keys.map((key): SheetToWrite => ({
    name: TEMPLATE[key].name,
    columns: columnsOf(key).map(({ header, format, options }) => ({
      header,
      format,
      options,
      width: header === 'Description' ? 60 : 24,
    })),
    rows: rows[key] ?? [],
  }));
  const guide: SheetToWrite = {
    name: 'Guide',
    columns: [
      { header: 'Sheet', width: 12, format: 'text' },
      { header: 'Column', width: 18, format: 'text' },
      { header: 'Required', width: 10, format: 'text' },
      { header: 'What to enter', width: 70, format: 'text' },
      { header: 'Example', width: 28, format: 'text' },
    ],
    rows: keys.flatMap((key) =>
      columnsOf(key).map((c) => [
        TEMPLATE[key].name,
        c.header,
        c.required ? 'yes' : 'no',
        c.help,
        c.example,
      ]),
    ),
  };
  return writeXlsx([guide, ...sheets]);
}

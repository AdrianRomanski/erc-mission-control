import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TEMPLATE, parseCompetition } from '@erc-mission-control/data-access';
import { strToU8, zipSync } from 'fflate';
import { sampleRows } from '../../../../../libs/data-access/src/lib/competition.sample';
import { buildTemplate } from './template';
import { XlsxError, readXlsx, writeXlsx } from './xlsx';

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';

/** A hand-made workbook with one sheet, in the forms Excel itself writes. */
function excelFile(sheetData: string, sharedStrings = '', workbookPr = ''): Uint8Array {
  return zipSync({
    'xl/workbook.xml': strToU8(
      `<workbook ${NS} xmlns:r="r">${workbookPr}<sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      `<worksheet ${NS}><sheetData>${sheetData}</sheetData></worksheet>`,
    ),
    'xl/sharedStrings.xml': strToU8(`<sst ${NS}>${sharedStrings}</sst>`),
  });
}

describe('xlsx', () => {
  it('reads back what it wrote, including special characters and gaps', () => {
    const column = { width: 10, format: 'text' } as const;
    const data = writeXlsx([
      {
        name: 'A & B',
        columns: [
          { header: 'One', ...column },
          { header: 'Two', ...column },
          { header: 'Three', ...column },
        ],
        rows: [['<Łódź> "x" & y', null, 1.5], [], [null, 'line 1\nline 2']],
      },
    ]);

    expect(readXlsx(data)).toEqual({
      'A & B': [
        ['One', 'Two', 'Three'],
        ['<Łódź> "x" & y', null, 1.5],
        [],
        [null, 'line 1\nline 2'],
      ],
    });
  });

  it('reads shared strings with rich text, formula results, booleans and skipped rows', () => {
    const data = excelFile(
      '<row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2"><f>1+1</f><v>2</v></c><c r="D2" t="b"><v>1</v></c><c r="E2" t="str"><v>txt</v></c><c r="F2" t="e"><v>#REF!</v></c><c r="G2" s="4"/></row>',
      '<si><r><t>Find </t></r><r><t>probes</t></r><rPh><t>ignored</t></rPh></si>',
    );

    expect(readXlsx(data)).toEqual({ A: [[], ['Find probes', null, 2, true, 'txt', '#REF!']] });
  });

  it('decodes the characters Excel escapes', () => {
    const data = excelFile(
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="str"><v>a_x000D_b</v></c></row>',
      '<si><t>one_x000D_\ntwo _x005F_x000D_</t></si>',
    );

    expect(readXlsx(data)).toEqual({ A: [['one\ntwo _x000D_', 'a\nb']] });
  });

  it('finds the parts by their relationships, whatever they are called', () => {
    const type = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const data = zipSync({
      '_rels/.rels': strToU8(
        `<Relationships><Relationship Id="r1" Type="${type}/officeDocument" Target="/book/main.xml"/></Relationships>`,
      ),
      'book/main.xml': strToU8(
        `<workbook ${NS} xmlns:r="r"><sheets><sheet name="A" sheetId="1" r:id="r1"/></sheets></workbook>`,
      ),
      'book/_rels/main.xml.rels': strToU8(
        `<Relationships><Relationship Id="r1" Type="${type}/worksheet" Target="one.xml"/><Relationship Id="r2" Type="${type}/sharedStrings" Target="../texts.xml"/></Relationships>`,
      ),
      'book/one.xml': strToU8(
        `<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
      ),
      'texts.xml': strToU8(`<sst ${NS}><si><t>found</t></si></sst>`),
    });

    expect(readXlsx(data)).toEqual({ A: [['found']] });
  });

  it.each([
    ['not a zip', strToU8('Team ID,Team name'), /not an Excel .xlsx file/],
    ['another zip', zipSync({ 'a.txt': strToU8('a') }), /not an Excel .xlsx file/],
    ['1904 dates', excelFile('', '', '<workbookPr date1904="1"/>'), /1904 date system/],
    [
      'data too far down',
      excelFile('<row r="20000"><c r="A20000"><v>1</v></c></row>'),
      /below row 10000/,
    ],
  ])('refuses %s with a message', (_case, data, message) => {
    expect(() => readXlsx(data)).toThrow(XlsxError);
    expect(() => readXlsx(data)).toThrow(message);
  });
});

describe('template', () => {
  it('has a guide and the four sheets, and only lacks data', () => {
    const sheets = readXlsx(buildTemplate());

    expect(Object.keys(sheets)).toEqual(['Guide', 'Teams', 'Tasks', 'Items', 'Schedule']);
    const columns = Object.values(TEMPLATE).flatMap((sheet) => Object.values(sheet.columns));
    expect(sheets['Guide']).toHaveLength(columns.length + 1);
    expect(parseCompetition(sheets)).toEqual({
      ok: false,
      problems: [
        { sheet: 'Teams', row: null, message: 'Add at least one team' },
        { sheet: 'Tasks', row: null, message: 'Add at least one task' },
      ],
    });
  });

  it('imports once filled in', () => {
    const result = parseCompetition(readXlsx(buildTemplate({ ...sampleRows() })));

    expect(result.ok && result.competition.runs).toHaveLength(2);
  });

  it('imports a template filled in and saved by a real spreadsheet program', () => {
    // Saved by LibreOffice, with real date and time cells in its first run; also the e2e's upload.
    // Workspace-relative: the spec is bundled, so its own location can't be used.
    const file = resolve('apps/erc-mission-control-offline-e2e/src/fixtures/competition.xlsx');

    const result = parseCompetition(readXlsx(new Uint8Array(readFileSync(file))));

    expect(result.ok && result.competition.runs.map((run) => run.id)).toEqual([
      '2026-09-10-0900~probing~T01',
      '2026-09-10-1000~probing~T02',
    ]);
  });
});

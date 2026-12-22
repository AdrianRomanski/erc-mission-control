import { TestBed } from '@angular/core/testing';
import { parseCompetition } from '@erc-mission-control/data-access';
import { sampleRows } from '../../../../../libs/data-access/src/lib/competition.sample';
import { ImportPreview } from './import-preview';
import { ImportProblems } from './import-problems';
import { buildTemplate } from './template';
import { readXlsx } from './xlsx';

function sample(noRuns = false) {
  const rows = sampleRows();
  const result = parseCompetition(
    readXlsx(buildTemplate({ ...rows, schedule: noRuns ? [] : rows.schedule })),
  );
  if (!result.ok) {
    throw new Error('the sample must be valid');
  }
  return result.competition;
}

/** Text with one space between elements, which Angular's templates don't keep in the DOM. */
const text = (el: Element | null | undefined): string => {
  const parts: string[] = [];
  const walk = (node: Node) =>
    node.nodeType === Node.TEXT_NODE
      ? parts.push(node.textContent ?? '')
      : node.childNodes.forEach(walk);
  if (el) {
    walk(el);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
};

describe('ImportProblems', () => {
  async function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(ImportProblems);
    fixture.componentRef.setInput('fileName', 'erc.xlsx');
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists each problem with its sheet and row', async () => {
    const el = await render({
      problems: [
        { sheet: 'Tasks', row: null, message: 'The sheet is missing' },
        { sheet: 'Items', row: 4, message: 'Title is empty' },
      ],
    });

    const items = [...el.querySelectorAll('[data-testid="import-problem"]')].map(text);
    expect(items).toEqual(['Tasks The sheet is missing', 'Items , row 4 Title is empty']);
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('shows the first 50 and says how many more there are', async () => {
    const problems = Array.from({ length: 53 }, (_, i) => ({
      sheet: 'Items',
      row: i + 2,
      message: 'x',
    }));
    const el = await render({ problems });

    expect(el.querySelectorAll('[data-testid="import-problem"]')).toHaveLength(50);
    expect(text(el.querySelector('[data-testid="import-problems-hidden"]'))).toBe('…and 3 more.');
  });
});

describe('ImportPreview', () => {
  async function render(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ImportPreview);
    const values = { fileName: 'erc.xlsx', competition: sample(), ...inputs };
    Object.entries(values).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    const confirmed: string[] = [];
    fixture.componentInstance.confirmed.subscribe((name) => confirmed.push(name));
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { fixture, el, get, confirmed };
  }

  it('sums up the file', async () => {
    const { el, get } = await render({ currentEdition: 'ERC 2026' });

    expect(['teams', 'tasks', 'runs', 'judges'].map((k) => text(get(`preview-${k}`)))).toEqual([
      '2',
      '2',
      '2',
      '2',
    ]);
    expect(text(el)).toContain('Probing 4 items, max 200 points');
    expect(text(el)).toContain('2027-09-10 2 runs');
    expect(text(get('preview-single-judge'))).toBe('1 run has only one judge.');
    expect(text(get('preview-replaces'))).toContain('"ERC 2026" stays stored, unchanged.');
  });

  it('points out a file without runs', async () => {
    const { get } = await render({ competition: sample(true) });
    expect(get('preview-no-runs')).not.toBeNull();
  });

  it('asks for a name, then emits it trimmed', async () => {
    const { fixture, get, confirmed } = await render();
    const input = get('edition-name') as HTMLInputElement;

    get('import-confirm')!.click();
    await fixture.whenStable();
    expect(get('edition-name-hint')).not.toBeNull();
    expect(document.activeElement).toBe(input);
    expect(confirmed).toEqual([]);

    input.value = ' ERC 2027 ';
    input.dispatchEvent(new Event('input'));
    get('import-confirm')!.click();
    await fixture.whenStable();
    expect(get('edition-name-hint')).toBeNull();
    expect(confirmed).toEqual(['ERC 2027']);
  });

  it('locks the form while importing', async () => {
    const { get } = await render({ importing: true });

    expect((get('import-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect(text(get('import-confirm'))).toBe('Importing…');
    expect((get('edition-name') as HTMLInputElement).disabled).toBe(true);
  });
});

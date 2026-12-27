import { TestBed } from '@angular/core/testing';
import {
  type EditCells,
  type EditTarget,
  editRows,
  parseCompetition,
} from '@erc-mission-control/data-access';
import {
  addSampling,
  sampleRows,
} from '../../../../../libs/data-access/src/lib/competition.sample';
import { NEW_JUDGE } from './edit-fields';
import { EditForm } from './edit-form';
import { buildTemplate } from './template';
import { readXlsx } from './xlsx';

function sample() {
  const rows = sampleRows();
  addSampling(rows);
  const result = parseCompetition(readXlsx(buildTemplate(rows)));
  if (!result.ok) {
    throw new Error('the sample must be valid');
  }
  return result.competition;
}

describe('EditForm', () => {
  async function render(target: EditTarget, inputs: Record<string, unknown> = {}) {
    const competition = sample();
    const opened = editRows(competition, target)[0].cells;
    const fixture = TestBed.createComponent(EditForm);
    const all = { heading: 'Edit', target, action: 'change', opened, competition, ...inputs };
    Object.entries(all).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    const saved = vi.fn<(cells: EditCells) => void>();
    fixture.componentInstance.saved.subscribe(saved);
    document.body.replaceChildren(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector<HTMLInputElement>(`[data-testid="${id}"]`)!;
    const type = async (id: string, value: string) => {
      get(id).value = value;
      get(id).dispatchEvent(new Event(get(id).tagName === 'SELECT' ? 'change' : 'input'));
      await fixture.whenStable();
    };
    const click = async (id: string) => {
      get(id).click();
      await fixture.whenStable();
    };
    return { fixture, el, get, type, click, saved, opened };
  }

  it('shows the fixed columns as text and emits what was typed', async () => {
    const { fixture, get, type, click, saved, opened } = await render('teams');
    expect(get('field-id')).toBeNull();
    expect(get('fixed-id').textContent).toContain('T01');
    expect(fixture.componentInstance.changed()).toBe(false);

    await type('field-name', 'Alpha');
    expect(fixture.componentInstance.changed()).toBe(true);
    await click('edit-save');
    expect(saved).toHaveBeenCalledWith({ ...opened, name: 'Alpha' });
  });

  it('asks for a unit and bands, or for what to compare with instead of a unit', async () => {
    const opened = { taskId: 'sampling', type: 'bands', ruleId: 'O/SCI-999' };
    const { get, el, type } = await render('items', { action: 'add', opened });
    expect(get('field-unit')).not.toBeNull();
    expect(get('field-maxCount')).toBeNull();
    const choices = [...get('field-compareWith').querySelectorAll('option')].map((o) => o.value);
    // Only what is measured itself: no marks, and no readings that are compared already.
    expect(choices).toEqual([
      '',
      'O/SCI-210-1',
      'O/SCI-210-3',
      'O/SCI-210-4',
      'O/SCI-310-1',
      'O/SCI-310-2',
    ]);
    expect(el.textContent).toContain('Points above a limit');
    await type('field-compareWith', 'O/SCI-210-1');
    expect(get('field-unit')).toBeNull();
    expect(el.textContent).toContain('Points below each difference');
  });

  it('asks for a unit, a formula and the lowest points', async () => {
    const opened = { taskId: 'sampling', type: 'formula', ruleId: 'O/SCI-999' };
    const { get, el } = await render('items', { action: 'add', opened });
    for (const column of ['unit', 'formula', 'minPoints']) {
      expect(get(`field-${column}`)).not.toBeNull();
    }
    expect(get('field-bands')).toBeNull();
    expect(el.textContent).toContain('each step away from it');
  });

  it('refuses a blank new judge instead of saving the run without one', async () => {
    const { get, type, click, saved } = await render('schedule');
    expect(get('field-judge2').value).not.toBe('');
    await type('field-judge2', NEW_JUDGE);
    await click('edit-save');

    expect(saved).not.toHaveBeenCalled();
    expect(get('field-judge2Email').getAttribute('aria-invalid')).toBe('true');
    expect(get('field-judge2Name').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(get('field-judge2Email'));

    await type('field-judge2', '');
    await click('edit-save');
    expect(saved).toHaveBeenCalledWith(
      expect.objectContaining({ judge2Email: '', judge2Name: '' }),
    );
  });

  it('takes over the stored values, but keeps what was typed', async () => {
    const { fixture, get, type, click, opened } = await render('teams');
    await type('field-name', 'Mine');
    const conflict = { ...opened, name: 'Theirs', origin: 'Spain' };
    fixture.componentRef.setInput('conflict', conflict);
    await fixture.whenStable();
    await click('edit-latest');
    expect(get('field-name').value).toBe('Mine');
    expect(get('field-origin').value).toBe('Spain');
    expect(document.activeElement).toBe(get('field-name'));
    expect(get('edit-waiting').textContent).toContain('Latest version loaded');
  });

  it("never joins a typed judge's email with a stored judge's name", async () => {
    const { fixture, get, type, click, opened } = await render('schedule');
    await type('field-judge1', NEW_JUDGE);
    await type('field-judge1Email', 'new@example.test');
    // The same name as before, so on its own this field looks untouched.
    await type('field-judge1Name', opened['judge1Name']);
    const conflict = { ...opened, judge1Email: 'carl@example.test', judge1Name: 'Carl' };
    fixture.componentRef.setInput('conflict', conflict);
    await fixture.whenStable();
    await click('edit-latest');
    expect(get('field-judge1Email').value).toBe('new@example.test');
    expect(get('field-judge1Name').value).toBe(opened['judge1Name']);
  });

  it.each([
    ['yes/no', false],
    ['per unit', true],
  ])('asks for a max count only where it applies: %s', async (kind, asked) => {
    const { get, type } = await render('items');
    await type('field-type', kind);
    expect(!!get('field-maxCount')).toBe(asked);
  });
});

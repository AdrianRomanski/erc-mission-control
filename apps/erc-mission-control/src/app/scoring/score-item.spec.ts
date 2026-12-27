import { TestBed } from '@angular/core/testing';
import { type ItemEntry, type ScoringItem, scoreTask } from '@erc-mission-control/data-access';
import { ScoreItem, pointsText } from './score-item';

const PROBES: ScoringItem = {
  ruleId: 'P-1',
  title: 'Find probes',
  type: 'perUnit',
  points: 40,
  maxCount: 3,
  requires: null,
};
const BLANK: ItemEntry = { ruleId: 'P-1', value: null, override: null, feedback: '' };

describe('ScoreItem', () => {
  async function render(change: Partial<ScoringItem> = {}, given: Partial<ItemEntry> = {}) {
    const fixture = TestBed.createComponent(ScoreItem);
    const el: HTMLElement = fixture.nativeElement;
    document.body.append(el);
    const item = { ...PROBES, ...change };
    let entry = { ...BLANK, ...given };
    const show = async () => {
      const rules = { version: 1, timeDeductions: [], items: [item] };
      const [result] = scoreTask(rules, { seconds: null, items: [entry] }).items;
      Object.entries({ item, entry, result, name: 'row' }).forEach(([key, value]) =>
        fixture.componentRef.setInput(key, value),
      );
      await fixture.whenStable();
    };
    fixture.componentInstance.entryChange.subscribe((changed) => (entry = changed));
    await show();
    const get = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = async (id: string) => {
      get(id)!.click();
      await show();
    };
    return { get, click, entry: () => entry };
  }

  it('shows the points and asks for feedback only once points are lost', async () => {
    const blank = await render();
    expect(blank.get('item-points')?.textContent).toBe('0 of 120 pts');
    expect(blank.get('item-feedback')).toBeNull();
    const lost = await render({}, { value: 2 });
    expect(lost.get('item-points')?.textContent).toBe('80 of 120 pts');
    expect(lost.get('item-feedback')).not.toBeNull();
  });

  it('moves the focus on when changing points, and back', async () => {
    const { get, click } = await render({}, { value: 2 });
    await click('item-change-points');
    expect(get('item-change-points')).toBeNull();
    expect(document.activeElement).toBe(get('item-override'));
    await click('item-calculated');
    expect(get('item-override')).toBeNull();
    expect(document.activeElement).toBe(get('item-change-points'));
  });

  it('takes a yes or a no, and says which one was given', async () => {
    const { get, click, entry } = await render({ type: 'yesNo', maxCount: null });
    expect(get('item-no')?.getAttribute('aria-pressed')).toBe('false');
    await click('item-no');
    expect(entry().value).toBe(0);
    expect(get('item-no')?.getAttribute('aria-pressed')).toBe('true');
    expect(get('item-yes')?.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('pointsText', () => {
  it.each([
    [1, '1 pt'],
    [-20, '−20 pts'],
    [2.5, '2.5 pts'],
  ])('writes %s as "%s"', (points, text) => expect(pointsText(points)).toBe(text));
});

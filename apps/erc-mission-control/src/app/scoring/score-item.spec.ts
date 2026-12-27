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
  async function render(
    change: Partial<ScoringItem> = {},
    given: Partial<ItemEntry> = {},
    compared: number | null = null,
  ) {
    const fixture = TestBed.createComponent(ScoreItem);
    const el: HTMLElement = fixture.nativeElement;
    document.body.append(el);
    const item = { ...PROBES, ...change };
    let entry = { ...BLANK, ...given };
    const show = async () => {
      const rules = { version: 1, timeDeductions: [], items: [item] };
      const other = { ...BLANK, ruleId: 'W', value: compared };
      const [result] = scoreTask(rules, { seconds: null, items: [entry, other] }).items;
      Object.entries({ item, entry, result, compared, name: 'row' }).forEach(([key, value]) =>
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
    const type = async (id: string, text: string) => {
      const field = get(id) as HTMLInputElement;
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await show();
    };
    return { get, click, type, entry: () => entry };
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

  const WEIGHT: Partial<ScoringItem> = {
    type: 'bands',
    points: 25,
    maxCount: null,
    unit: 'g',
    bands: [
      { op: '>', limit: 0, points: 5 },
      { op: '>=', limit: 25, points: 25 },
    ],
  };

  it('turns a measurement into points, and shows the bands', async () => {
    const { get, type, entry } = await render(WEIGHT);
    expect(get('item-bands')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '> 0 g: 5 pts>= 25 g: 25 pts',
    );
    expect(get('item-comparison')).toBeNull();
    await type('item-value', '24,9');
    expect(entry().value).toBe(24.9);
    expect(get('item-points')?.textContent).toBe('5 of 25 pts');
    await type('item-value', '25');
    expect(get('item-points')?.textContent).toBe('25 of 25 pts');
  });

  it('says how far a reading is from the measurement', async () => {
    const reading: Partial<ScoringItem> = {
      ...WEIGHT,
      points: 6,
      bands: [{ op: '<', limit: 10, points: 6 }],
      compareWith: 'W',
    };
    const { get, type } = await render(reading, {}, 30);
    expect(get('item-comparison')?.textContent).toBe('Points go by the difference from W.');
    await type('item-value', '37');
    expect(get('item-comparison')?.textContent).toBe('Difference from W (30 g): 7 g.');
    expect(get('item-points')?.textContent).toBe('6 of 6 pts');
    const nothing = await render(reading, { value: 37 }, 0);
    expect(nothing.get('item-comparison')?.textContent).toBe('No points: W is 0.');

    const early = await render(reading, { value: 37 });
    expect(early.get('item-comparison')?.textContent).toBe('Enter the measurement for W too.');
  });

  const MASS: Partial<ScoringItem> = {
    type: 'formula',
    points: 30,
    minPoints: -50,
    maxCount: null,
    unit: 'kg',
    formula: [
      { op: '<=', limit: 75, start: 15, step: 1, per: 1, count: 'full' },
      { op: '>', limit: 75, start: 0, step: -1, per: 0.5, count: 'started' },
    ],
  };

  it('turns a mass into a bonus or a penalty, and says how', async () => {
    const { get, type } = await render(MASS);
    const lines = [...get('item-bands')!.children].map((line) => line.textContent?.trim());
    expect(lines).toEqual([
      '<= 75 kg: 15 pts, +1 for each full 1 kg below',
      '> 75 kg: 0 pts, −1 for each started 0.5 kg above',
    ]);
    expect(get('item-zero')?.textContent).toContain('0 kg means not measured');
    await type('item-value', '70.5');
    expect(get('item-points')?.textContent).toBe('19 of 30 pts');
    expect(get('item-zero')).toBeNull();
    await type('item-value', '80');
    expect(get('item-points')?.textContent).toBe('−10 of 30 pts');
  });

  it('warns that 0 is the best distance, not a missing one', async () => {
    const waypoint: Partial<ScoringItem> = {
      ...MASS,
      minPoints: 0,
      unit: 'm',
      formula: [{ op: '>=', limit: 0, start: 30, step: -6, per: 1, count: 'rounded' }],
    };
    const { get, type, click, entry } = await render(waypoint);
    expect(get('item-points')?.textContent).toBe('0 of 30 pts');
    await type('item-value', '0');
    expect(get('item-points')?.textContent).toBe('30 of 30 pts');
    expect(get('item-zero')?.textContent).toContain('0 m is a real measurement');
    await click('item-change-points');
    // It can't be worth less than 0, so there is nothing to choose.
    expect(get('item-minus')).toBeNull();
    await type('item-override', '0');
    expect(entry().override).toBe(0);
    expect(get('item-zero')).toBeNull();
  });

  it('takes the judge’s own points above or below 0, starting on the calculated side', async () => {
    const { get, type, click, entry } = await render(MASS, { value: 80 });
    await click('item-change-points');
    expect(get('item-minus')?.getAttribute('aria-pressed')).toBe('true');
    await type('item-override', '4');
    expect(entry().override).toBe(-4);
    await click('item-plus');
    expect(entry().override).toBe(4);
    expect(get('item-points')?.textContent).toBe('4 of 30 pts');
    await click('item-minus');
    await type('item-override', '');
    expect(entry().override).toBeNull();
    await type('item-override', '7');
    expect(entry().override).toBe(-7);

    // Opened again later, it still says which side.
    const again = await render(MASS, { value: 70, override: -7 });
    expect(again.get('item-minus')?.getAttribute('aria-pressed')).toBe('true');
    expect((again.get('item-override') as HTMLInputElement).value).toBe('7');
  });

  it('follows the calculated side until the judge has chosen one', async () => {
    const { get, type, click, entry } = await render(MASS);
    await click('item-change-points');
    expect(get('item-plus')?.getAttribute('aria-pressed')).toBe('true');
    await type('item-value', '80');
    expect(get('item-minus')?.getAttribute('aria-pressed')).toBe('true');
    await click('item-plus');
    await type('item-value', '81');
    await type('item-override', '8');
    expect(entry().override).toBe(8);
  });

  it.each([{}, { override: -7 }])('never takes the side for the mass itself (%o)', async (own) => {
    const { get, type, click, entry } = await render(MASS, { value: 80, ...own });
    await type('item-value', '81');
    expect(entry().value).toBe(81);
    if (!get('item-override')) {
      await click('item-change-points');
    }
    await click('item-calculated');
    await type('item-value', '82');
    expect(entry()).toMatchObject({ value: 82, override: null });
    expect(get('item-points')?.textContent).toBe('−14 of 30 pts');
  });

  it('takes a percentage without a minus', async () => {
    const { get, type, entry } = await render({ type: 'percent', points: -100, maxCount: null });
    await type('item-value', '12.5');
    expect(entry().value).toBe(12.5);
    expect(get('item-points')?.textContent).toBe('0 pts');
  });
});

describe('pointsText', () => {
  it.each([
    [1, '1 pt'],
    [-20, '−20 pts'],
    [2.5, '2.5 pts'],
  ])('writes %s as "%s"', (points, text) => expect(pointsText(points)).toBe(text));
});

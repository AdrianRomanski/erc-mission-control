import { type CompetitionTask, TEMPLATE, parseCompetition } from './competition';
import { sampleRows } from './competition.sample';
import {
  type ItemEntry,
  type RuleChange,
  type ScoreEntries,
  type ScoringRules,
  effectiveScore,
  entriesAfter,
  pointsRange,
  rulesAfter,
  sameScoring,
  scoreId,
  scoreProblems,
  scoreTask,
  scoringRules,
  timePercent,
} from './scoring';

const [FIND, LOAD, FINISH, HARDWARE, CONTACT] = [
  'O/PRB-010',
  'O/PRB-020',
  'O/PRB-050',
  'O/PRB-100',
  'O/PRB-110',
];

/** The Probing task as an import reads it, with all five of its rules. */
function probing(): CompetitionTask {
  const rows = sampleRows();
  const hardware = ['probing', HARDWARE, 'Hardware change', '-20 pts.', 'penalty', -20];
  rows.items.splice(3, 0, [...hardware, null, null, null]);
  const sheets = Object.fromEntries(
    (Object.keys(TEMPLATE) as (keyof typeof rows)[]).map((key) => [
      TEMPLATE[key].name,
      [Object.values(TEMPLATE[key].columns).map(({ header }) => header), ...rows[key]],
    ]),
  );
  const result = parseCompetition(sheets);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.problems));
  }
  return result.competition.tasks[0];
}

const TASK = probing();
const RULES = scoringRules(TASK, 1);

function entries(
  seconds: number | null,
  values: Record<string, number | Partial<ItemEntry>>,
): ScoreEntries {
  return {
    seconds,
    items: Object.entries(values).map(([ruleId, entry]) => ({
      ruleId,
      value: null,
      override: null,
      feedback: '',
      ...(typeof entry === 'number' ? { value: entry } : entry),
    })),
  };
}

const at = (time: string) => {
  const [minutes, seconds] = time.split(':').map(Number);
  return minutes * 60 + seconds;
};
const FULL = { [FIND]: 3, [LOAD]: 3, [FINISH]: 1 };
const total = (time: string, values: Parameters<typeof entries>[1]) =>
  scoreTask(RULES, entries(at(time), values)).total;

describe('Probing points', () => {
  // Points and times of real rows in the last edition's score sheet; the totals are the sheet's own.
  it.each([
    ['5:28', FULL, 200, 200],
    ['3:49', FULL, 200, 200],
    ['24:51', { ...FULL, [HARDWARE]: 2 }, 160, 96],
    ['24:37', FULL, 200, 120],
    ['30:00', { [FIND]: 1, [LOAD]: 1, [FINISH]: 0, [HARDWARE]: 2 }, 20, 12],
    ['30:00', { [FIND]: 0, [LOAD]: 0, [FINISH]: 0 }, 0, 0],
  ])('match the score sheet for a run of %s', (time, values, net, sum) => {
    const result = scoreTask(RULES, entries(at(time), values));
    expect(result.net).toBe(net);
    expect(result.total).toBe(sum);
  });

  it.each([
    ['7:30', 0],
    ['7:31', 10],
    ['12:30', 10],
    ['12:31', 20],
    ['17:31', 30],
    ['22:30', 30],
    ['22:31', 40],
    // The sheet forgets the hour and would give no cut.
    ['65:00', 40],
  ])('are cut for time: %s takes off %i%%', (time, percent) => {
    expect(timePercent(RULES.timeDeductions, at(time))).toBe(percent);
  });

  it('give the finish line only with all probes loaded, not only found', () => {
    expect(total('5:00', { [FIND]: 3, [LOAD]: 2, [FINISH]: 1 })).toBe(160);
    expect(total('5:00', { [FIND]: 2, [LOAD]: 3, [FINISH]: 1 })).toBe(160);
    const { items } = scoreTask(RULES, entries(0, { [LOAD]: 2, [FINISH]: 1 }));
    expect(items[2]).toMatchObject({ points: 0, requirementUnmet: true });
  });

  it('take off every penalty, without a cap, also below zero', () => {
    expect(total('5:00', { [CONTACT]: 3, [HARDWARE]: 2 })).toBe(-100);
    // (1 - 10%) x -40, as the sheet calculates it.
    expect(total('8:00', { [CONTACT]: 2 })).toBe(-36);
  });

  it('never exceed an item’s maximum', () => {
    expect(total('5:00', { [FIND]: 9 })).toBe(120);
  });

  it('are not cut while the time is missing', () => {
    expect(scoreTask(RULES, entries(null, FULL))).toMatchObject({ timePercent: 0, total: 200 });
  });
});

describe('an override', () => {
  it('replaces the calculated points, and both are kept', () => {
    const { items } = scoreTask(RULES, entries(0, { [FIND]: { value: 2, override: 100 } }));
    expect(items[0]).toMatchObject({ calculated: 80, points: 100, feedbackNeeded: true });
  });

  it('stays within the item’s range', () => {
    const points = (ruleId: string, override: number) =>
      scoreTask(RULES, entries(0, { [ruleId]: { override } })).net;
    expect(points(FIND, 500)).toBe(120);
    expect(points(FIND, -5)).toBe(0);
    expect(points(CONTACT, 10)).toBe(0);
    expect(points(CONTACT, -50)).toBe(-50);
  });

  it('counts for the items that require this one', () => {
    const loaded = (override: number) =>
      scoreTask(RULES, entries(0, { [LOAD]: { value: 3, override }, [FINISH]: 1 })).items[2].points;
    expect(loaded(60)).toBe(20);
    expect(loaded(50)).toBe(0);
  });
});

describe('other item types', () => {
  const item = { ruleId: 'R', title: 'R', requires: null, maxCount: null };
  const rules = (part: object): ScoringRules => ({
    version: 1,
    timeDeductions: [],
    items: [{ ...item, type: 'manual', points: 50, ...part }],
  });

  it('take manual points as entered, within their range', () => {
    expect(scoreTask(rules({}), entries(null, { R: 32.5 })).total).toBe(32.5);
    expect(scoreTask(rules({}), entries(null, { R: 60 })).total).toBe(50);
    expect(scoreTask(rules({ points: -30 }), entries(null, { R: -40 })).total).toBe(-30);
  });

  it('cap a penalty that has a maximum count', () => {
    const capped = rules({ type: 'penalty', points: -20, maxCount: 1 });
    expect(scoreTask(capped, entries(null, { R: 3 })).total).toBe(-20);
    expect(pointsRange(capped.items[0])).toEqual({ min: -20, max: 0 });
  });

  it('leave no binary tails in a sum', () => {
    const three = { type: 'perUnit', points: 0.7, maxCount: 3 };
    expect(scoreTask(rules(three), entries(null, { R: 3 })).total).toBe(2.1);
  });
});

describe('what is missing before submitting', () => {
  const problems = (score: ScoreEntries) =>
    scoreProblems(RULES, score).map(({ ruleId, field }) => `${ruleId} ${field}`);

  it('is nothing for a full score without penalties', () => {
    expect(problems(entries(300, FULL))).toEqual([]);
  });

  it('is every measurement of an empty score, but not the penalties', () => {
    // The finish line can't count yet, so it only needs its reason.
    expect(problems(entries(null, {}))).toEqual([
      'null seconds',
      `${FIND} value`,
      `${LOAD} value`,
      `${FINISH} feedback`,
    ]);
  });

  it('is feedback for each lost point and each penalty, not for the time cut', () => {
    const score = { ...FULL, [FIND]: 2, [CONTACT]: 1 };
    expect(problems(entries(at('30:00'), score))).toEqual([
      `${FIND} feedback`,
      `${CONTACT} feedback`,
    ]);
    const explained = {
      ...score,
      [FIND]: { value: 2, feedback: 'Third probe not found' },
      [CONTACT]: { value: 1, feedback: 'Shouting' },
    };
    expect(problems(entries(at('30:00'), explained))).toEqual([]);
  });

  it('does not take blank feedback', () => {
    const score = entries(300, { ...FULL, [FIND]: { value: 2, feedback: ' \n ' } });
    expect(problems(score)).toEqual([`${FIND} feedback`]);
  });

  it('is no measurement for an overridden item', () => {
    const score = entries(300, { ...FULL, [FIND]: { override: 120 } });
    expect(problems(score)).toEqual([]);
  });

  it('is a value within the range of the item', () => {
    const messages = (rules: ScoringRules, score: ScoreEntries) =>
      scoreProblems(rules, score).map(({ field, message }) => `${field}: ${message}`);
    const override = (ruleId: string, points: number) =>
      entries(300, { ...FULL, [ruleId]: { value: 1, override: points, feedback: 'x' } });
    expect(messages(RULES, override(FIND, 130))).toEqual(['override: Must be from 0 to 120']);
    expect(messages(RULES, override(CONTACT, 5))).toEqual(['override: Must be 0 or more']);
    const manual = { ...RULES.items[0], type: 'manual', points: 50, maxCount: null } as const;
    const rules = { ...RULES, timeDeductions: [], items: [manual] };
    expect(messages(rules, entries(null, { [FIND]: 51 }))).toEqual(['value: Must be from 0 to 50']);
  });

  it('is no time for a task without time deductions', () => {
    expect(scoreProblems({ ...RULES, timeDeductions: [] }, entries(null, FULL))).toEqual([]);
  });
});

describe('rule changes', () => {
  const withPoints = (points: number, version: number, decision: RuleChange['decision']) => ({
    ...RULES,
    version,
    decision,
    items: RULES.items.map((item) => (item.ruleId === FIND ? { ...item, points } : item)),
  });
  const given = entries(300, FULL);
  const score = {
    rulesVersion: 1,
    rules: { timeDeductions: RULES.timeDeductions, items: RULES.items },
    entries: given,
    result: scoreTask(RULES, given),
  };
  const worth = (...changes: RuleChange[]) => effectiveScore(score, changes).result.total;

  it('leave a score alone unless the head judge decided to recalculate', () => {
    expect(worth()).toBe(200);
    expect(worth(withPoints(30, 2, 'keep'))).toBe(200);
    expect(worth(withPoints(30, 2, 'noEffect'))).toBe(200);
    expect(worth(withPoints(30, 2, 'recalculate'))).toBe(170);
  });

  it('are applied in version order, whatever order they arrive in', () => {
    const [second, third] = [withPoints(30, 2, 'recalculate'), withPoints(10, 3, 'keep')];
    expect(worth(third, second)).toBe(170);
    expect(worth(withPoints(30, 2, 'keep'), withPoints(10, 3, 'recalculate'))).toBe(110);
  });

  it('recalculate only what that change changed, so an earlier "keep" stands', () => {
    const contact = (change: RuleChange): RuleChange => ({
      ...change,
      items: change.items.map((item) =>
        item.ruleId === CONTACT ? { ...item, points: -30 } : item,
      ),
    });
    const once = { ...score, entries: entries(300, { ...FULL, [CONTACT]: 1 }) };
    const changes = [withPoints(30, 2, 'keep'), contact(withPoints(30, 3, 'recalculate'))];
    const after = effectiveScore(once, changes);
    // 3 probes stay at 40 each; only the contact costs 30 instead of 20.
    expect(after.result.total).toBe(170);

    // Sent again under these rules, it follows the next change the same way.
    const next = contact(withPoints(30, 4, 'noEffect'));
    const { version, ...rules } = after.rules;
    const again = { rulesVersion: version, rules, entries: once.entries, result: after.result };
    expect(version).toBe(3);
    expect(effectiveScore(again, [...changes, next]).result.total).toBe(170);
  });

  it('keep an item whose deletion was answered with "keep"', () => {
    const without = (version: number, decision: RuleChange['decision'], points = 40) => {
      const change = withPoints(points, version, decision);
      return { ...change, items: change.items.filter(({ ruleId }) => ruleId !== CONTACT) };
    };
    const once = { ...score, entries: entries(300, { ...FULL, [CONTACT]: 1 }) };
    const total = (...changes: RuleChange[]) => effectiveScore(once, changes).result.total;
    expect(total(without(2, 'recalculate'))).toBe(200);
    expect(total(without(2, 'keep'), without(3, 'recalculate', 30))).toBe(150);
  });

  it('never apply to a score given under later rules', () => {
    const later = { ...score, rulesVersion: 2 };
    const changes = [withPoints(30, 2, 'recalculate')];
    expect(effectiveScore(later, changes).result).toBe(score.result);
  });

  it('show the stored points, not a new calculation, of a kept score', () => {
    const stored = { ...score, result: { ...score.result, total: 199 } };
    expect(effectiveScore(stored, [withPoints(30, 2, 'keep')]).result.total).toBe(199);
  });

  it('keep an override, within the new range', () => {
    const overridden = entries(300, { ...FULL, [FIND]: { value: 2, override: 100 } });
    const recalculated = (points: number) =>
      effectiveScore({ ...score, entries: overridden }, [withPoints(points, 2, 'recalculate')])
        .result.items[0].points;
    expect(recalculated(50)).toBe(100);
    expect(recalculated(20)).toBe(60);
  });

  it('keep the points of an item that became another type, instead of reading its count anew', () => {
    const manual: RuleChange = {
      ...withPoints(100, 2, 'recalculate'),
      items: RULES.items.map((item) =>
        item.ruleId === FIND ? { ...item, type: 'manual', points: 100, maxCount: null } : item,
      ),
    };
    // 3 probes were worth 120 and the new maximum is 100; not 3 points.
    expect(effectiveScore(score, [manual]).result.items[0].points).toBe(100);
  });

  it('leave an item nobody measured yet open when its type changes', () => {
    const counted: ScoringRules = {
      ...RULES,
      version: 2,
      items: RULES.items.map((item) =>
        item.ruleId === FIND ? { ...item, type: 'manual', maxCount: null } : item,
      ),
    };
    const draft = entries(null, { [FIND]: { value: null, override: null, feedback: 'later' } });
    expect(entriesAfter(draft, RULES, counted)).toEqual(draft);
  });

  it('do not change the answers they were given', () => {
    const changes = [withPoints(1, 3, 'keep'), withPoints(1, 2, 'recalculate')];
    rulesAfter(RULES, changes);
    expect(changes.map(({ version }) => version)).toEqual([3, 2]);
  });
});

describe('sameScoring', () => {
  const change = (part: object) => ({
    ...TASK,
    items: TASK.items.map((item) =>
      item.ruleId === CONTACT ? ({ ...item, ...part } as typeof item) : item,
    ),
  });

  it('ignores texts, warnings and order', () => {
    expect(sameScoring(TASK, change({ title: 'New', description: 'New', warnAt: 5 }))).toBe(true);
    expect(sameScoring(TASK, { ...TASK, name: 'New', items: [...TASK.items].reverse() })).toBe(
      true,
    );
  });

  it.each([
    ['points', change({ points: -10 })],
    ['a cap', change({ maxCount: 2 })],
    ['the time bands', { ...TASK, timeDeductions: TASK.timeDeductions.slice(1) }],
    ['a removed item', { ...TASK, items: TASK.items.slice(1) }],
  ])('notices %s', (_, changed) => {
    expect(sameScoring(TASK, changed)).toBe(false);
  });
});

it('puts the judge first in a score id', () => {
  expect(scoreId('uid-1', '2027-09-10-0900~probing~T01')).toBe('uid-1~2027-09-10-0900~probing~T01');
});

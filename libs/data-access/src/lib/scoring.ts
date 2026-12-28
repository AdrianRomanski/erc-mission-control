// Points for one task run, from what the judge entered (FR-008, FR-009). Pure: no Angular, no Firebase.
//
// A score keeps the rules it was given under. When the head judge changes a rule, their answer is
// stored next to the task and applied here when a score is read; a stored score is never rewritten
// (context/changes/probing-run-scoring/plan.md).
import {
  type Band,
  type CompetitionItem,
  type CompetitionTask,
  type FormulaLine,
  type ItemType,
  type TimeDeduction,
  countsZero,
  fitsLimit,
  formatBands,
  formatFormula,
  formulaPoints,
  withoutTail,
} from './competition';

export const SCORES_SUBCOLLECTION = 'scores';
/** Under a task: one document per rules version, holding the head judge's answer. */
export const RULE_CHANGES_SUBCOLLECTION = 'ruleChanges';

/** The part of an item that decides points, and its title, so an old score stays readable. */
export interface ScoringItem {
  ruleId: string;
  title: string;
  type: ItemType;
  points: number;
  maxCount: number | null;
  requires: string | null;
  /** The rest only for a measurement. Scores stored before S-04 don't have them. */
  unit?: string | null;
  bands?: Band[] | null;
  compareWith?: string | null;
  /** Only for a formula, together with the unit. */
  formula?: FormulaLine[] | null;
  minPoints?: number | null;
}

export interface ScoringRules {
  /** The task's `rulesVersion`. */
  version: number;
  timeDeductions: TimeDeduction[];
  items: ScoringItem[];
}

export interface ItemEntry {
  ruleId: string;
  /**
   * A count, 1 or 0 for yes/no, the points of a manual item, a measurement, or a percentage. Null
   * until entered.
   */
  value: number | null;
  /** The judge's own points instead of the calculated ones. */
  override: number | null;
  feedback: string;
}

export interface ScoreEntries {
  /** How long the run took. */
  seconds: number | null;
  items: ItemEntry[];
}

export interface ItemResult {
  ruleId: string;
  calculated: number;
  /** `calculated`, or the judge's override. */
  points: number;
  max: number;
  /** Below the maximum, so the judge has to say why. */
  feedbackNeeded: boolean;
  /** Counts for nothing now, because the item it requires isn't at its maximum. */
  requirementUnmet: boolean;
}

export interface TaskResult {
  items: ItemResult[];
  /** Sum of the items, before the time cut. */
  net: number;
  timePercent: number;
  total: number;
}

export type ProblemField = 'seconds' | 'value' | 'override' | 'feedback';

export interface ScoreProblem {
  /** Null for the run's time. */
  ruleId: string | null;
  field: ProblemField;
  message: string;
}

/** What the head judge decided for the scores given before a rule change. */
export type RuleDecision = 'keep' | 'recalculate';

export interface RuleChange extends ScoringRules {
  /** `noEffect`: only texts changed, so nobody was asked. */
  decision: RuleDecision | 'noEffect';
}

export const MAX_FEEDBACK = 2_000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function scoringItem(item: CompetitionItem): ScoringItem {
  return {
    ruleId: item.ruleId,
    title: item.title,
    type: item.type,
    points: item.points,
    maxCount: 'maxCount' in item ? item.maxCount : null,
    requires: 'requires' in item ? item.requires : null,
    ...(item.type === 'bands'
      ? { unit: item.unit, bands: item.bands, compareWith: item.compareWith }
      : {}),
    ...(item.type === 'formula'
      ? { unit: item.unit, formula: item.formula, minPoints: item.minPoints }
      : {}),
  };
}

export function scoringRules(task: CompetitionTask, version: number): ScoringRules {
  return { version, timeDeductions: task.timeDeductions, items: task.items.map(scoringItem) };
}

/** What decides an item's points, in a form that can be compared. */
function pointsContent(item: ScoringItem): unknown[] {
  const { type, points, maxCount, requires, unit, compareWith, minPoints } = item;
  const [bands, formula] = [formatBands(item.bands ?? []), formatFormula(item.formula ?? [])];
  return [type, points, maxCount, requires, unit, bands, compareWith, formula, minPoints];
}

/** Whether two versions of a task's rules give every score the same points. */
export function sameScoring(a: CompetitionTask, b: CompetitionTask): boolean {
  const content = (task: CompetitionTask) =>
    JSON.stringify(
      task.items
        .map(scoringItem)
        .map((item) => [item.ruleId, ...pointsContent(item)])
        .sort(([x], [y]) => String(x).localeCompare(String(y))),
    );
  return sameSteps(a.timeDeductions, b.timeDeductions) && content(a) === content(b);
}

/** The lowest and highest points an item can have. A penalty without a cap has no lowest. */
export function pointsRange(item: ScoringItem): { min: number; max: number } {
  const { type, points, maxCount } = item;
  switch (type) {
    case 'perUnit':
      return { min: 0, max: withoutTail(points * (maxCount ?? 0)) };
    case 'penalty':
      return { min: maxCount === null ? -Infinity : withoutTail(points * maxCount), max: 0 };
    case 'percent':
      // How much that is depends on the other items.
      return { min: -Infinity, max: 0 };
    case 'formula':
      return { min: item.minPoints ?? 0, max: points };
    default:
      return { min: Math.min(0, points), max: Math.max(0, points) };
  }
}

/** The most points a team can get in a task. */
export function maxTaskPoints(task: CompetitionTask): number {
  return withoutTail(task.items.reduce((sum, item) => sum + pointsRange(scoringItem(item)).max, 0));
}

export function blankEntry(ruleId: string): ItemEntry {
  return { ruleId, value: null, override: null, feedback: '' };
}

export function entryFor(entries: ScoreEntries, ruleId: string): ItemEntry {
  return entries.items.find((entry) => entry.ruleId === ruleId) ?? blankEntry(ruleId);
}

/** How far a measurement is from the one it is compared with; null when one of them is missing or 0. */
export function measuredDifference(value: number | null, compared: number | null): number | null {
  return value && compared ? withoutTail(Math.abs(value - compared)) : null;
}

/** Whether a 0 entered for this item is a measurement, and not "nothing was measured". */
export function zeroIsMeasured({ formula }: ScoringItem): boolean {
  return countsZero(formula ?? []);
}

function bandPoints(bands: readonly Band[], measured: number): number {
  const fitting = bands.filter((band) => fitsLimit(band, measured));
  return Math.max(0, ...fitting.map(({ points }) => points));
}

/** `scored`: the points of all items that can give points, for a percentage of them. */
function calculate(
  item: ScoringItem,
  value: number,
  entries: ScoreEntries,
  scored: () => number,
): number {
  const { min, max } = pointsRange(item);
  switch (item.type) {
    case 'bands': {
      // 0 means that there was nothing to measure.
      const measured = item.compareWith
        ? measuredDifference(value, entryFor(entries, item.compareWith).value)
        : value || null;
      return measured === null ? 0 : bandPoints(item.bands ?? [], measured);
    }
    case 'percent':
      // A sum below 0 has nothing to take off; the percentage would add points.
      return withoutTail((-Math.max(0, scored()) * clamp(value, 0, -item.points)) / 100);
    case 'formula':
      return clamp(formulaPoints(item.formula ?? [], value), min, max);
    case 'perUnit':
    case 'penalty':
      return withoutTail(item.points * clamp(value, 0, item.maxCount ?? Infinity));
    case 'yesNo':
      return value > 0 ? item.points : 0;
    case 'manual':
      return clamp(value, min, max);
  }
}

/** The percent cut for a run of this length. A run of exactly the limit has no cut. */
export function timePercent(steps: readonly TimeDeduction[], seconds: number | null): number {
  return steps.reduce(
    (percent, step) =>
      seconds !== null && seconds > step.afterSeconds ? Math.max(percent, step.percent) : percent,
    0,
  );
}

export function scoreTask(rules: ScoringRules, entries: ScoreEntries): TaskResult {
  const results = new Map<string, ItemResult>();

  // Never includes a percentage itself, so this ends too.
  const scored = () =>
    rules.items
      .filter((item) => pointsRange(item).max > 0)
      .reduce((sum, item) => sum + resultOf(item).points, 0);
  const resultOf = (item: ScoringItem): ItemResult => {
    const known = results.get(item.ruleId);
    if (known) {
      return known;
    }
    const { min, max } = pointsRange(item);
    const { value, override } = entryFor(entries, item.ruleId);
    // The import refuses circular requirements, so this ends.
    const required = rules.items.find(({ ruleId }) => ruleId === item.requires);
    const needs = required ? resultOf(required) : null;
    const requirementUnmet = !!needs && needs.points < needs.max;
    // Nothing entered gives nothing. It is not a 0, which can be a perfect distance.
    const calculated =
      requirementUnmet || value === null ? 0 : calculate(item, value, entries, scored);
    const points = override === null ? calculated : clamp(override, min, max);
    const result = {
      ruleId: item.ruleId,
      calculated,
      points,
      max,
      feedbackNeeded: points < max,
      requirementUnmet,
    };
    results.set(item.ruleId, result);
    return result;
  };

  const items = rules.items.map(resultOf);
  const net = withoutTail(items.reduce((sum, { points }) => sum + points, 0));
  const percent = timePercent(rules.timeDeductions, entries.seconds);
  // As in the score sheet, a negative sum is cut too.
  return { items, net, timePercent: percent, total: withoutTail((net * (100 - percent)) / 100) };
}

/** Penalties are entered as points to take off, so their range is said without a minus. */
function rangeMessage(min: number, max: number): string {
  if (min < 0 && max > 0) {
    return `Must be from −${-min} to ${max}`;
  }
  const most = max > 0 ? max : -min;
  return Number.isFinite(most) ? `Must be from 0 to ${most}` : 'Must be 0 or more';
}

/** What to ask for when nothing was entered. Null: may stay empty, as no penalty is the normal case. */
const MISSING: Record<ItemType, string | null> = {
  perUnit: 'Enter a count',
  yesNo: 'Choose yes or no',
  manual: 'Enter points',
  bands: 'Enter the measurement, or 0 if there is none',
  formula: 'Enter the measurement, or 0 if there is none',
  penalty: null,
  percent: null,
};

/** Everything that still has to be entered before the score can be submitted (FR-009). */
export function scoreProblems(rules: ScoringRules, entries: ScoreEntries): ScoreProblem[] {
  const problems: ScoreProblem[] = [];
  if (rules.timeDeductions.length > 0 && entries.seconds === null) {
    problems.push({ ruleId: null, field: 'seconds', message: 'Enter how long the run took' });
  }
  const { items } = scoreTask(rules, entries);
  rules.items.forEach((item, index) => {
    const { ruleId, type } = item;
    const { value, override, feedback } = entryFor(entries, ruleId);
    const result = items[index];
    const { min, max } = pointsRange(item);
    const outside = (points: number | null) => points !== null && (points < min || points > max);
    if (outside(override) || (type === 'manual' && outside(value))) {
      const field = outside(override) ? 'override' : 'value';
      problems.push({ ruleId, field, message: rangeMessage(min, max) });
      return;
    }
    if (type === 'percent' && value !== null && value > -item.points) {
      problems.push({ ruleId, field: 'value', message: rangeMessage(item.points, 0) });
      return;
    }
    // Its points may be the judge's own, but another item's still depend on what was measured.
    const compared = rules.items.some((other) => {
      if (other.compareWith !== ruleId) {
        return false;
      }
      const entry = entryFor(entries, other.ruleId);
      return !!entry.value && entry.override === null;
    });
    // An item that can't count needs no measurement.
    const optional = result.requirementUnmet || (override !== null && !compared);
    const missing = zeroIsMeasured(item)
      ? 'Enter the measurement, or change the points to 0 if there is none'
      : MISSING[type];
    if (value === null && missing && !optional) {
      problems.push({ ruleId, field: 'value', message: missing });
    } else if (result.feedbackNeeded && feedback.trim() === '') {
      const message = result.max > 0 ? 'Say why points were lost' : 'Say what the penalty is for';
      problems.push({ ruleId, field: 'feedback', message });
    }
  });
  return problems;
}

function sameItem(a: ScoringItem | undefined, b: ScoringItem | undefined): boolean {
  const content = (item: ScoringItem | undefined) => item && [item.title, ...pointsContent(item)];
  return JSON.stringify(content(a)) === JSON.stringify(content(b));
}

function sameSteps(a: readonly TimeDeduction[], b: readonly TimeDeduction[]): boolean {
  const content = (steps: readonly TimeDeduction[]) =>
    JSON.stringify(steps.map(({ afterSeconds, percent }) => [afterSeconds, percent]));
  return content(a) === content(b);
}

/**
 * The rules that apply to a score given under `rules`, after the head judge's answers to later
 * changes, in version order. A change without an answer keeps the score as it is.
 *
 * Each change holds the whole task as it was then. Only what that change changed is applied, or
 * recalculating for one item would undo an earlier "keep" for another.
 */
export function rulesAfter(rules: ScoringRules, changes: readonly RuleChange[]): ScoringRules {
  const find = (items: readonly ScoringItem[], ruleId: string) =>
    items.find((item) => item.ruleId === ruleId);
  // The rules may already mix versions, so what the task was then comes first.
  let before: ScoringRules = changes.find(({ version }) => version === rules.version) ?? rules;
  let current = rules;
  const later = changes
    .filter(({ version }) => version > rules.version)
    .sort((a, b) => a.version - b.version);
  for (const change of later) {
    if (change.decision === 'recalculate') {
      const kept = current;
      const previous = before;
      current = {
        version: change.version,
        timeDeductions: sameSteps(previous.timeDeductions, change.timeDeductions)
          ? kept.timeDeductions
          : change.timeDeductions,
        items: change.items.flatMap((item) =>
          sameItem(find(previous.items, item.ruleId), item)
            ? (find(kept.items, item.ruleId) ?? [])
            : item,
        ),
      };
      // Deleted by a change that was answered with "keep".
      const gone = kept.items.filter(
        ({ ruleId }) => !find(previous.items, ruleId) && !find(change.items, ruleId),
      );
      current.items.push(...gone);
    }
    before = change;
  }
  return current;
}

/**
 * The entries of a score given under `from`, for use under `to`. A count means nothing for an item
 * that became, say, manual, and grams mean nothing in kilograms. So such an item keeps the points it
 * had, within its new range, and so does one whose comparison lacks its measurement now.
 */
export function entriesAfter(
  entries: ScoreEntries,
  from: ScoringRules,
  to: ScoringRules,
): ScoreEntries {
  const now = new Map(to.items.map((item) => [item.ruleId, item]));
  const rewritten = new Set(
    from.items
      .filter((old) => {
        const item = now.get(old.ruleId);
        if (!item) {
          return false;
        }
        // A 0 that meant "not measured" doesn't become a perfect distance, or the other way round.
        const zeroChanged =
          zeroIsMeasured(item) !== zeroIsMeasured(old) && entryFor(entries, old.ruleId).value === 0;
        return item.type !== old.type || (item.unit ?? null) !== (old.unit ?? null) || zeroChanged;
      })
      .map(({ ruleId }) => ruleId),
  );
  const changed = from.items.filter(({ ruleId, compareWith }) => {
    const other = now.get(ruleId)?.compareWith;
    if (rewritten.has(ruleId)) {
      return true;
    }
    if (!other) {
      return false;
    }
    // Compared with something new that this judge was never asked to measure.
    const unmeasured = other !== compareWith && entryFor(entries, other).value === null;
    return !now.has(other) || rewritten.has(other) || unmeasured;
  });
  if (changed.length === 0) {
    return entries;
  }
  const { items } = scoreTask(from, entries);
  return {
    ...entries,
    items: entries.items.map((entry) => {
      const item = changed.find(({ ruleId }) => ruleId === entry.ruleId);
      if (!item || (entry.value === null && entry.override === null)) {
        return entry;
      }
      // A draft's reading without the weight has no points yet, so the judge is asked again.
      const unfinished =
        entry.override === null &&
        !!entry.value &&
        !!item.compareWith &&
        entryFor(entries, item.compareWith).value === null;
      const points = items.find(({ ruleId }) => ruleId === entry.ruleId)?.points ?? 0;
      return { ...entry, value: null, override: unfinished ? null : points };
    }),
  };
}

export interface StoredScore {
  runId: string;
  taskId: string;
  teamId: string;
  judgeUid: string;
  judgeEmail: string;
  judgeName: string;
  rulesVersion: number;
  rules: { timeDeductions: TimeDeduction[]; items: ScoringItem[] };
  entries: ScoreEntries;
  result: TaskResult;
  /** S-11 adds approval; a judge can change a score only while it is `submitted`. */
  status: string;
  /** New with every submission, so a device can recognise its own. */
  submissionId: string;
  /** The submission this one is based on; the rules refuse it when another one is stored. */
  replaces: string | null;
  /** True for qualification stages so reviewers can query qualification scores directly (S-06). */
  qualification?: boolean;
}

/** The judge comes first, so rules can tell whose a score is before it exists. */
export function scoreId(uid: string, runId: string): string {
  return `${uid}~${runId}`;
}

/** What a score is worth now. Recalculated only when the head judge decided so. */
export function effectiveScore(
  score: Pick<StoredScore, 'rulesVersion' | 'rules' | 'entries' | 'result'>,
  changes: readonly RuleChange[],
): { rules: ScoringRules; entries: ScoreEntries; result: TaskResult } {
  const given: ScoringRules = { version: score.rulesVersion, ...score.rules };
  const rules = rulesAfter(given, changes);
  const entries = entriesAfter(score.entries, given, rules);
  return { rules, entries, result: rules === given ? score.result : scoreTask(rules, entries) };
}

/** Rounds to two decimal places symmetrically so averages avoid floating-point tails. */
export function roundPoints(value: number): number {
  return (Math.sign(value) * Math.round((Math.abs(value) + 1e-12) * 100)) / 100 + 0;
}

/** Threshold ratio above which a 2-checker disagreement requires a 3rd checker (FR-011). */
export const QUALIFICATION_GAP_THRESHOLD = 0.5;

export type QualificationStatus = 'waiting' | 'averaged' | 'needsThirdChecker' | 'final';

export interface QualificationCheckerScore {
  judgeUid: string;
  judgeEmail: string;
  judgeName: string;
  points: number;
  feedback: string;
}

export interface QualificationItemResult {
  ruleId: string;
  title: string;
  min: number;
  max: number;
  scores: QualificationCheckerScore[];
  /** Absolute difference between Checker 1 and Checker 2; null until two checkers submit. */
  gap: number | null;
  /** `gap / span` where `span = |max - min|`; null when < 2 checkers or span is not positive/finite. */
  gapRatio: number | null;
  /** Strictly above 50% of the item's point span between Checker 1 and Checker 2. */
  flagged: boolean;
  /** Average across all submitted checkers (2 or 3), rounded to 2 decimal places; null when < 2. */
  average: number | null;
}

export interface QualificationResult {
  status: QualificationStatus;
  checkerCount: number;
  items: QualificationItemResult[];
  flaggedRuleIds: string[];
  /** Sum of item averages when status is `averaged` or `final`; null while waiting or flagged. */
  total: number | null;
}

/**
 * Averages 2 or 3 checkers' scores for a qualification task (FR-011). Any item where Checker 1 and
 * Checker 2 differ by strictly more than 50% of its point span flags the run for a 3rd checker;
 * once 3 checkers submit, all 3 scores are averaged per item.
 */
export function scoreQualification(
  rules: ScoringRules,
  scores: readonly StoredScore[],
  changes: readonly RuleChange[] = [],
  checkerEmails: readonly string[] = [],
): QualificationResult {
  const byEmail = new Map<string, StoredScore>();
  for (const score of scores) {
    byEmail.set(score.judgeEmail.toLowerCase(), score);
  }
  const ordered: StoredScore[] = [];
  for (const email of checkerEmails) {
    const match = byEmail.get(email.toLowerCase());
    if (match) {
      ordered.push(match);
      byEmail.delete(email.toLowerCase());
    }
  }
  for (const remaining of byEmail.values()) {
    ordered.push(remaining);
  }
  const active = ordered.slice(0, 3);
  const resolved = active.map((score) => ({
    score,
    effective: effectiveScore(score, changes),
  }));

  const items: QualificationItemResult[] = rules.items.map((item) => {
    const { min, max } = pointsRange(item);
    const span = Math.abs(max - min);
    const itemScores: QualificationCheckerScore[] = resolved.map(({ score, effective }) => {
      const result = effective.result.items.find((r) => r.ruleId === item.ruleId);
      const entry = entryFor(effective.entries, item.ruleId);
      return {
        judgeUid: score.judgeUid,
        judgeEmail: score.judgeEmail,
        judgeName: score.judgeName,
        points: result?.points ?? 0,
        feedback: entry.feedback,
      };
    });
    const gap =
      itemScores.length >= 2 ? withoutTail(Math.abs(itemScores[0].points - itemScores[1].points)) : null;
    const gapRatio =
      gap !== null && Number.isFinite(span) && span > 0 ? withoutTail(gap / span) : null;
    const flagged = gapRatio !== null && gapRatio > QUALIFICATION_GAP_THRESHOLD;
    const average =
      itemScores.length >= 2
        ? roundPoints(itemScores.reduce((sum, s) => sum + s.points, 0) / itemScores.length)
        : null;
    return {
      ruleId: item.ruleId,
      title: item.title,
      min,
      max,
      scores: itemScores,
      gap,
      gapRatio,
      flagged,
      average,
    };
  });

  const flaggedRuleIds = items.filter((item) => item.flagged).map((item) => item.ruleId);
  const checkerCount = active.length;
  let status: QualificationStatus;
  if (checkerCount < 2) {
    status = 'waiting';
  } else if (checkerCount >= 3) {
    status = 'final';
  } else if (flaggedRuleIds.length > 0) {
    status = 'needsThirdChecker';
  } else {
    status = 'averaged';
  }

  const total =
    status === 'averaged' || status === 'final'
      ? roundPoints(items.reduce((sum, item) => sum + (item.average ?? 0), 0))
      : null;

  return { status, checkerCount, items, flaggedRuleIds, total };
}

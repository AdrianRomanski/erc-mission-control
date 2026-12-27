import { Component, Injectable, Signal, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  type CompetitionRun,
  type CompetitionTask,
  type ItemEntry,
  type ScoreEntries,
  type StoredScore,
  scoreTask,
  scoringRules,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { type LocalScore, LocalScores, toLocalRun } from '../scoring/local-scores';
import { type RemoteScore, type RunSheet, ScoreGateway } from '../scoring/score-gateway';
import { ScoreItem } from '../scoring/score-item';
import { ScorePage } from '../scoring/score-page';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { NumberInput } from '../ui/number-input';
import { Page } from '../ui/page';

const UID = 'ks-judge';
const EMAIL = 'jo.judge@example.test';

const RUN: CompetitionRun = {
  id: 'ks-run',
  date: '2026-06-15',
  // Local time, so the screenshot is the same in every time zone.
  startsAt: new Date(2026, 5, 15, 11, 0),
  endsAt: new Date(2026, 5, 15, 11, 30),
  task: { id: 'probing', name: 'Probing' },
  team: { id: 'T01', name: 'Rover Team Alpha', origin: 'Poland, Wrocław' },
  judges: [{ email: EMAIL, name: 'Jo Judge' }],
};
const TASK: CompetitionTask = {
  id: 'probing',
  name: 'Probing',
  timeDeductions: [{ afterSeconds: 450, percent: 10 }],
  items: [
    {
      ruleId: 'O/PRB-010',
      title: 'Find probes',
      description: '40 pts per probe.',
      type: 'perUnit',
      points: 40,
      maxCount: 3,
      requires: null,
    },
    {
      ruleId: 'O/PRB-050',
      title: 'Finish line',
      description: 'Only with 3 probes.',
      type: 'yesNo',
      points: 20,
      requires: 'O/PRB-010',
    },
    {
      ruleId: 'O/PRB-060',
      title: 'Handling',
      description: 'Up to 10 pts.',
      type: 'manual',
      points: 10,
    },
    {
      ruleId: 'O/PRB-110',
      title: 'Observer contact',
      description: '-20 pts each time.',
      type: 'penalty',
      points: -20,
      maxCount: null,
      warnAt: 3,
    },
  ],
};
/** One item is enough where only the message matters. */
const SHORT_TASK: CompetitionTask = { ...TASK, timeDeductions: [], items: [TASK.items[0]] };
/** The science tasks' items: measurements, a comparison and a percentage. */
export const SCIENCE_TASK: CompetitionTask = {
  id: 'sampling',
  name: 'Sampling',
  timeDeductions: [],
  items: [
    {
      ruleId: 'O/SCI-210-1',
      title: 'Regolith weight',
      description: 'By weight.',
      type: 'bands',
      points: 25,
      unit: 'g',
      bands: [0, 25, 50, 75, 100].map((limit, i) => ({ op: '>', limit, points: 5 * (i + 1) })),
      compareWith: null,
    },
    {
      ruleId: 'O/SCI-240-1',
      title: 'Regolith weighed by the rover',
      description: 'By the difference from the weight.',
      type: 'bands',
      points: 10,
      unit: 'g',
      bands: [
        { op: '<', limit: 1, points: 10 },
        { op: '<', limit: 10, points: 6 },
        { op: '<', limit: 50, points: 3 },
        { op: '<', limit: 500, points: 1 },
      ],
      compareWith: 'O/SCI-210-1',
    },
    {
      ruleId: 'O/SCI-310-2',
      title: 'Drilling depth',
      description: 'By depth.',
      type: 'bands',
      points: 70,
      unit: 'cm',
      bands: [
        { op: '>', limit: 0, points: 10 },
        { op: '>=', limit: 15, points: 40 },
        { op: '>=', limit: 30, points: 70 },
      ],
      compareWith: null,
    },
    {
      ruleId: 'O/SCI-940',
      title: 'Late report',
      description: '20% for every hour.',
      type: 'percent',
      points: -100,
    },
  ],
};

/** Formulas: a distance, where 0 is the best, and a mass that can cost points. */
const FORMULA_TASK: CompetitionTask = {
  id: 'formulas',
  name: 'Traverse and mass',
  timeDeductions: [],
  items: [
    ...['O/NAV-010-1', 'O/NAV-010-2', 'O/NAV-010-3'].map((ruleId, i) => ({
      ruleId,
      title: `Waypoint ${i + 1}`,
      description: '30 less 6 for each metre.',
      type: 'formula' as const,
      points: 30,
      minPoints: 0,
      unit: 'm',
      formula: [
        { op: '>=' as const, limit: 0, start: 30, step: -6, per: 1, count: 'rounded' as const },
      ],
    })),
    {
      ruleId: 'O/ADP-TRV',
      title: 'Rover mass',
      description: 'Up to 75 kg a bonus, above it a penalty.',
      type: 'formula',
      points: 30,
      minPoints: -50,
      unit: 'kg',
      formula: [
        { op: '<=', limit: 75, start: 15, step: 1, per: 1, count: 'full' },
        { op: '>', limit: 75, start: 0, step: -1, per: 0.5, count: 'started' },
      ],
    },
  ],
};

function entry(ruleId: string, value: number | null, more: Partial<ItemEntry> = {}): ItemEntry {
  return { ruleId, value, override: null, feedback: '', ...more };
}

const FILLED: ScoreEntries = {
  seconds: 495,
  items: [
    entry('O/PRB-010', 2, { feedback: 'The third probe was never found.' }),
    entry('O/PRB-060', 7.5, { override: 8, feedback: 'Dropped one probe.' }),
    entry('O/PRB-110', 3, { feedback: 'Stuck at the start, twice at the ramp.' }),
  ],
};
const BY_FORMULA: ScoreEntries = {
  seconds: null,
  items: [
    entry('O/NAV-010-1', 1.5, { feedback: 'Stopped 1.5 m short.' }),
    entry('O/NAV-010-3', 0),
    entry('O/ADP-TRV', 80, { override: -8, feedback: 'The scale was not level.' }),
  ],
};
const MEASURED: ScoreEntries = {
  seconds: null,
  items: [
    entry('O/SCI-210-1', 30, { feedback: 'Half of it fell off.' }),
    entry('O/SCI-240-1', 37.5),
    entry('O/SCI-940', 10, { feedback: 'Half an hour late.' }),
  ],
};
const HALF: ScoreEntries = { seconds: null, items: [entry('O/PRB-010', 2)] };
const SHORT: ScoreEntries = { seconds: null, items: [FILLED.items[0]] };

function local(entries: ScoreEntries, task: CompetitionTask, submitted: boolean): LocalScore {
  return {
    uid: UID,
    editionId: 'ks',
    run: toLocalRun({ ...RUN, task }),
    judgeName: 'Jo Judge',
    rules: scoringRules(task, 1),
    entries,
    changed: !submitted,
    basedOn: null,
    submission: submitted ? { id: 'mine', confirmed: false } : null,
  };
}

function remote(submissionId: string, pending: boolean, entries: ScoreEntries = SHORT) {
  const scoring = scoringRules(SHORT_TASK, 1);
  const { version: rulesVersion, ...rules } = scoring;
  const score: StoredScore = {
    runId: RUN.id,
    taskId: 'probing',
    teamId: 'T01',
    judgeUid: UID,
    judgeEmail: EMAIL,
    judgeName: 'Jo Judge',
    rulesVersion,
    rules,
    entries,
    result: scoreTask(scoring, entries),
    status: 'submitted',
    submissionId,
    replaces: null,
  };
  return { score, pending, fromCache: pending };
}

const NOTHING: RemoteScore = { score: null, pending: false, fromCache: false };
const SHEET: RunSheet = {
  run: RUN,
  task: TASK,
  rulesVersion: 1,
  changes: [],
  current: true,
  fromCache: false,
};
const SHORT_SHEET: RunSheet = { ...SHEET, task: SHORT_TASK };
const SENT_ELSEWHERE = remote('theirs', false, {
  seconds: null,
  items: [entry('O/PRB-010', 3)],
});

interface KsScore {
  name: string;
  label: string;
  /** Null never answers. */
  sheet: RunSheet | 'error' | null;
  remote?: RemoteScore;
  local?: LocalScore;
  checked?: boolean;
  storageFailed?: boolean;
  notQueued?: boolean;
}

export const KS_SCORES: KsScore[] = [
  { name: 'loading', label: 'Loading, then waiting for a connection', sheet: null },
  { name: 'failed', label: 'Load failed', sheet: 'error' },
  { name: 'missing', label: 'Run deleted', sheet: { ...SHEET, run: null, task: null } },
  {
    name: 'not-assigned',
    label: "Someone else's run",
    sheet: { ...SHEET, run: { ...RUN, judges: [] } },
  },
  { name: 'blank', label: 'Nothing entered', sheet: SHEET },
  {
    name: 'two-judges',
    label: 'With another judge',
    sheet: {
      ...SHORT_SHEET,
      run: { ...RUN, judges: [...RUN.judges, { email: 'gina@example.test', name: 'Gina Google' }] },
    },
  },
  { name: 'filled', label: 'Filled in', sheet: SHEET, local: local(FILLED, TASK, false) },
  {
    name: 'problems',
    label: 'Submitted with something missing',
    sheet: SHEET,
    local: local(HALF, TASK, false),
    checked: true,
  },
  {
    name: 'sync',
    label: 'Waiting to sync',
    sheet: SHORT_SHEET,
    remote: remote('mine', true),
    local: local(SHORT, SHORT_TASK, true),
  },
  { name: 'sent', label: 'Sent', sheet: SHORT_SHEET, remote: remote('mine', false) },
  {
    name: 'refused',
    label: 'Not accepted by the server',
    sheet: SHORT_SHEET,
    local: local(SHORT, SHORT_TASK, true),
  },
  {
    name: 'conflict',
    label: 'Submitted from another device',
    sheet: SHORT_SHEET,
    remote: SENT_ELSEWHERE,
    local: local(SHORT, SHORT_TASK, false),
  },
  {
    name: 'blocked',
    label: 'Taken off the run',
    sheet: { ...SHORT_SHEET, run: { ...RUN, judges: [] } },
    local: local(SHORT, SHORT_TASK, true),
  },
  {
    name: 'storage',
    label: "The device can't store entries",
    sheet: SHORT_SHEET,
    local: local(SHORT, SHORT_TASK, false),
    storageFailed: true,
  },
  {
    name: 'not-queued',
    label: "The device couldn't send it",
    sheet: SHORT_SHEET,
    local: local(SHORT, SHORT_TASK, false),
    notQueued: true,
  },
  // Last, so that the rows above keep their place, and their screenshots, to the pixel.
  {
    name: 'science',
    label: 'Measurements and a percentage',
    sheet: { ...SHEET, run: { ...RUN, task: SCIENCE_TASK }, task: SCIENCE_TASK },
    local: local(MEASURED, SCIENCE_TASK, false),
    checked: true,
  },
  {
    name: 'formula',
    label: 'Formulas, one with points of the judge’s own below 0',
    sheet: { ...SHEET, run: { ...RUN, task: FORMULA_TASK }, task: FORMULA_TASK },
    local: local(BY_FORMULA, FORMULA_TASK, false),
    checked: true,
  },
];

/** The device's scores for one kitchen-sink row; nothing is stored. */
@Injectable()
class StaticLocalScores {
  state: () => KsScore | null = () => null;
  private readonly edited = signal<LocalScore | null>(null);
  readonly failed: Signal<boolean> = computed(() => !!this.state()?.storageFailed);

  get(): LocalScore | null {
    return this.edited() ?? this.state()?.local ?? null;
  }

  save(score: LocalScore): void {
    this.edited.set(score);
  }

  remove(): void {
    this.edited.set(null);
  }
}

@Injectable()
class StaticScoreGateway {
  state: () => KsScore | null = () => null;

  newSubmissionId(): string {
    return 'ks-submission';
  }

  watchScore(_key: unknown, next: (score: RemoteScore) => void): () => void {
    next(this.state()?.remote ?? NOTHING);
    return () => undefined;
  }

  watchSheet(
    _editionId: string,
    _runId: string,
    next: (sheet: RunSheet) => void,
    error: (code: string) => void,
  ): () => void {
    const sheet = this.state()?.sheet;
    if (sheet === 'error') {
      error('unavailable');
    } else if (sheet) {
      next(sheet);
    }
    return () => undefined;
  }

  submit(): Promise<void> {
    return new Promise(() => undefined);
  }
}

/** Kitchen-sink only: the real scoring page in one state, fed by a fake device and server. */
@Component({
  selector: 'app-ks-score-state',
  imports: [Button, DatePipe, Field, NumberInput, Page, RouterLink, ScoreItem],
  providers: [
    StaticLocalScores,
    StaticScoreGateway,
    { provide: LocalScores, useExisting: StaticLocalScores },
    { provide: ScoreGateway, useExisting: StaticScoreGateway },
    {
      provide: AuthSession,
      useValue: {
        user: signal({ uid: UID, email: EMAIL, displayName: 'Jo Judge', role: 'judge' }),
      },
    },
  ],
  templateUrl: '../scoring/score-page.html',
  styleUrl: '../scoring/score-page.scss',
  // In a screenshot of a whole row, the bar belongs at the end.
  styles: '.score__bar { position: static; }',
})
export class KsScoreState extends ScorePage {
  readonly state = input.required<KsScore>();

  constructor() {
    super();
    inject(StaticLocalScores).state = () => this.state();
    inject(StaticScoreGateway).state = () => {
      this.checked.set(!!this.state().checked);
      this.notQueued.set(!!this.state().notQueued);
      return this.state();
    };
  }
}

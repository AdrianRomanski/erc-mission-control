import { DatePipe } from '@angular/common';
import {
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type ItemEntry,
  type ScoreEntries,
  type ScoreProblem,
  type ScoringRules,
  type StoredScore,
  effectiveScore,
  entriesAfter,
  entryFor,
  isAssigned,
  otherJudges,
  rulesAfter,
  scoreProblems,
  scoreTask,
  scoringRules,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { CONFIRM } from '../ui/confirm';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { NumberInput } from '../ui/number-input';
import { Page } from '../ui/page';
import {
  type LocalRun,
  type LocalScore,
  LocalScores,
  type ScoreKey,
  toLocalRun,
} from './local-scores';
import { type RunSheet, ScoreGateway, isRefusal } from './score-gateway';
import { ScoreItem, pointsText } from './score-item';
import { STATUS_LABELS, isConflict } from './score-status';
import { injectScore } from './score-watch';

/** How long the run may be missing from an offline device before the page says so. */
export const WAITING_DELAY_MS = 3_000;
export const DISCARD_CONFIRMATION =
  "Discard what you entered on this device? The jury doesn't have it, and it can't be brought back.";

let pages = 0;

interface TimeParts {
  minutes: number | null;
  seconds: number | null;
}

interface TimeSource {
  key: ScoreKey | null;
  total: number | null;
}

/** Null while it can't be a run's time: only a few seconds, or more than 59 next to minutes. */
function totalSeconds({ minutes, seconds }: TimeParts): number | null {
  if (minutes === null) {
    // A stopwatch may show only seconds, e.g. 495.
    return seconds !== null && seconds > 59 ? seconds : null;
  }
  return (seconds ?? 0) > 59 ? null : minutes * 60 + (seconds ?? 0);
}

/** What the judge sees and edits: their own copy, else the stored score, else a blank one. */
interface View {
  run: LocalRun;
  rules: ScoringRules;
  entries: ScoreEntries;
}

/**
 * A judge scores one run (FR-007 to FR-010). Everything entered is stored on the device at once.
 * Submitting works without a connection, and the page always says where the score is.
 */
@Component({
  selector: 'app-score-page',
  imports: [Button, DatePipe, Field, NumberInput, Page, RouterLink, ScoreItem],
  templateUrl: './score-page.html',
  styleUrl: './score-page.scss',
})
export class ScorePage {
  private readonly gateway = inject(ScoreGateway);
  private readonly locals = inject(LocalScores);
  private readonly session = inject(AuthSession);
  private readonly injector = inject(Injector);
  private readonly confirm = inject(CONFIRM);

  /** Prefixes every id, so that the kitchen sink can show several of these pages. */
  protected readonly id = `score-${++pages}`;

  /** Route parameters. */
  readonly editionId = input.required<string>();
  readonly runId = input.required<string>();

  private readonly email = computed(() => this.session.user()?.email.toLowerCase() ?? '');
  protected readonly sheet = signal<RunSheet | null>(null);
  protected readonly failed = signal(false);
  private readonly attempt = signal(0);
  private readonly waited = signal(false);
  private readonly watched = injectScore(() => ({
    editionId: this.editionId(),
    runId: this.runId(),
  }));
  private readonly key = this.watched.key;
  protected readonly status = this.watched.status;
  protected readonly statusLabel = computed(() => STATUS_LABELS[this.status()]);
  protected readonly storageFailed = this.locals.failed;

  /** This device's copy, while it says more than the stored score. */
  private readonly local = computed(() => {
    const local = this.watched.local();
    const settled = !!local && !local.changed && !!local.submission?.confirmed;
    return settled && this.watched.remote()?.score ? null : local;
  });

  protected readonly view = computed<View | null>(() => {
    const [local, sheet] = [this.local(), this.sheet()];
    const stored = this.watched.remote()?.score;
    const changes = sheet?.changes ?? [];
    const live = sheet?.task ? scoringRules(sheet.task, sheet.rulesVersion) : null;
    if (local) {
      // The head judge's answer is about scores already given; a draft follows the task.
      const given = local.submission || local.basedOn;
      const rules = given ? rulesAfter(local.rules, changes) : (live ?? local.rules);
      return { run: local.run, rules, entries: entriesAfter(local.entries, local.rules, rules) };
    }
    const run = sheet?.run;
    if (!run) {
      return null;
    }
    if (stored) {
      const { rules, entries } = effectiveScore(stored, changes);
      return { run: toLocalRun(run), rules, entries };
    }
    const assigned = isAssigned(run, this.email());
    return live && assigned
      ? { run: toLocalRun(run), rules: live, entries: { seconds: null, items: [] } }
      : null;
  });

  /** Why there is nothing to score. */
  protected readonly nothing = computed(() => {
    const sheet = this.sheet();
    if (this.view()) {
      return null;
    }
    if (this.failed()) {
      return 'failed';
    }
    if (!sheet || (sheet.fromCache && !(sheet.run && sheet.task))) {
      return this.waited() ? 'waiting' : 'loading';
    }
    return sheet.run && sheet.task ? 'notAssigned' : 'missing';
  });

  /** Why the jury can't take this score, as far as this device knows. */
  protected readonly blocked = computed(() => {
    const sheet = this.sheet();
    const stored = this.watched.remote()?.score;
    if (stored && stored.status !== 'submitted') {
      return 'This score is already approved, so it can only be changed by the task main judge.';
    }
    if (sheet && !sheet.current) {
      return 'Another competition was imported, so this run no longer counts.';
    }
    if (sheet && !sheet.run && !sheet.fromCache) {
      return 'This run was deleted from the schedule.';
    }
    if (sheet?.run && !isAssigned(sheet.run, this.email())) {
      return "You're no longer a judge of this run.";
    }
    return null;
  });
  /** Each judge scores alone (FR-010); the others are only named. */
  protected readonly otherJudge = computed(() => {
    const run = this.sheet()?.run;
    if (!run || this.blocked()) {
      return null;
    }
    const names = otherJudges(run, this.email()).map(({ name }) => name);
    if (names.length === 0) {
      return null;
    }
    return names.length === 1
      ? `${names[0]} scores this run too. You don't see each other's scores.`
      : `${names.join(' and ')} score this run too. You don't see each other's scores.`;
  });
  protected readonly conflict = computed(() =>
    isConflict(this.watched.local(), this.watched.remote(), this.status()),
  );
  protected readonly storedTotal = computed(() => {
    const stored = this.watched.remote()?.score;
    const changes = this.sheet()?.changes ?? [];
    return stored ? pointsText(effectiveScore(stored, changes).result.total) : '';
  });

  protected readonly result = computed(() => {
    const view = this.view();
    return view && scoreTask(view.rules, view.entries);
  });
  protected readonly total = computed(() => pointsText(this.result()?.total ?? 0));
  protected readonly timed = computed(() => !!this.view()?.rules.timeDeductions.length);
  /** Shown from the first attempt to submit on, and updated while the judge fixes them. */
  protected readonly checked = signal(false);
  protected readonly problems = computed(() => {
    const view = this.view();
    return view && this.checked() ? scoreProblems(view.rules, view.entries) : [];
  });
  protected readonly timeError = computed(
    () => this.problems().find(({ field }) => field === 'seconds')?.message ?? null,
  );
  protected readonly items = computed(() => {
    const [view, result] = [this.view(), this.result()];
    if (!view || !result) {
      return [];
    }
    const task = this.sheet()?.task;
    return view.rules.items.map((item, index) => {
      const live = task?.items.find(({ ruleId }) => ruleId === item.ruleId);
      return {
        item,
        name: `${this.id}-${index}`,
        entry: entryFor(view.entries, item.ruleId),
        result: result.items[index],
        description: live?.description ?? null,
        warnAt: live?.type === 'penalty' ? live.warnAt : null,
        compared: item.compareWith ? entryFor(view.entries, item.compareWith).value : null,
        problem: this.problems().find(({ ruleId }) => ruleId === item.ruleId) ?? null,
      };
    });
  });
  /** The two time fields as typed. Kept apart from the stored total, or an emptied one reads as 0. */
  protected readonly time = linkedSignal<TimeSource, TimeParts>({
    source: () => ({ key: this.key(), total: this.view()?.entries.seconds ?? null }),
    computation: ({ key, total }, previous) =>
      // Another judge may sign in while this page stays open in a second tab.
      previous?.source.key === key && totalSeconds(previous.value) === total
        ? previous.value
        : total === null
          ? { minutes: null, seconds: null }
          : { minutes: Math.floor(total / 60), seconds: total % 60 },
  });
  /** The device couldn't even queue the last submission. */
  protected readonly notQueued = signal(false);
  /** This device has something that the jury doesn't, and that isn't on its way. */
  protected readonly unsent = computed(() =>
    ['draft', 'changed', 'refused'].includes(this.status()),
  );
  protected readonly canDiscard = computed(
    () => this.unsent() && (!this.conflict() || !!this.blocked()),
  );
  protected readonly canSubmit = computed(() => {
    const status = this.status();
    return !this.blocked() && !this.conflict() && status !== 'waiting' && status !== 'sent';
  });
  protected readonly submitLabel = computed(() => {
    switch (this.status()) {
      case 'refused':
        return 'Send again';
      case 'changed':
        return 'Submit changes';
      default:
        return 'Submit';
    }
  });

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      // For another judge, everything starts again.
      this.key();
      const [editionId, runId] = [this.editionId(), this.runId()];
      this.sheet.set(null);
      this.failed.set(false);
      this.waited.set(false);
      this.checked.set(false);
      this.notQueued.set(false);
      const timer = setTimeout(() => this.waited.set(true), WAITING_DELAY_MS);
      const stop = this.gateway.watchSheet(
        editionId,
        runId,
        (sheet) => this.sheet.set(sheet),
        (code) => {
          console.error('run listener failed', code);
          this.failed.set(true);
        },
      );
      onCleanup(() => {
        clearTimeout(timer);
        stop();
      });
    });
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  protected enterTime(change: Partial<TimeParts>): void {
    const time = { ...this.time(), ...change };
    this.time.set(time);
    this.edit({ seconds: totalSeconds(time) });
  }

  protected enterItem(entry: ItemEntry): void {
    const items = this.view()?.entries.items.filter(({ ruleId }) => ruleId !== entry.ruleId) ?? [];
    this.edit({ items: [...items, entry] });
  }

  private edit(change: Partial<ScoreEntries>): void {
    const [key, view] = [this.key(), this.view()];
    if (!key || !view || this.blocked()) {
      return;
    }
    const { uid, editionId } = key;
    this.locals.save({
      uid,
      editionId,
      ...view,
      judgeName: this.judgeName(),
      entries: { ...view.entries, ...change },
      changed: true,
      ...this.base(),
    });
  }

  /** What the entries started from: this device's copy, or the stored score. */
  private base(): Pick<LocalScore, 'basedOn' | 'submission'> {
    const local = this.local();
    if (local) {
      return { basedOn: local.basedOn, submission: local.submission };
    }
    return {
      basedOn: this.watched.remote()?.score?.submissionId ?? null,
      submission: null,
    };
  }

  private judgeName(): string {
    const judges = this.sheet()?.run?.judges ?? [];
    const own = judges.find(({ email }) => email.toLowerCase() === this.email());
    const user = this.session.user();
    return own?.name ?? this.local()?.judgeName ?? user?.displayName ?? this.email();
  }

  protected submit(): void {
    const [key, view, result] = [this.key(), this.view(), this.result()];
    if (!key || !view || !result || !this.canSubmit()) {
      return;
    }
    this.checked.set(true);
    const [problem] = this.problems();
    if (problem) {
      this.focusOn(problem, view.rules);
      return;
    }
    const { run, rules } = view;
    const { version, timeDeductions, items } = rules;
    const entries: ScoreEntries = {
      seconds: view.entries.seconds,
      items: items.map(({ ruleId }) => {
        const entry = entryFor(view.entries, ruleId);
        return { ...entry, feedback: entry.feedback.trim() };
      }),
    };
    const judgeName = this.judgeName();
    const submissionId = this.gateway.newSubmissionId();
    const replaces = this.replaces();
    const qualification = Boolean(run.qualification || this.sheet()?.task?.qualification);
    const score: StoredScore = {
      runId: run.id,
      taskId: run.taskId,
      teamId: run.teamId,
      judgeUid: key.uid,
      judgeEmail: this.email(),
      judgeName,
      rulesVersion: version,
      rules: { timeDeductions, items },
      entries,
      result,
      status: 'submitted',
      submissionId,
      replaces,
      ...(qualification ? { qualification: true } : {}),
    };
    const before = this.base();
    // The device copy comes first: Firestore forgets a write the server refuses.
    this.locals.save({
      uid: key.uid,
      editionId: key.editionId,
      run,
      judgeName,
      rules,
      entries,
      changed: false,
      basedOn: replaces,
      submission: { id: submissionId, confirmed: false },
    });
    this.watched.setSending(submissionId);
    this.checked.set(false);
    this.notQueued.set(false);
    this.focusStatus();
    this.gateway.submit(key, score).catch((error: unknown) => {
      console.error('the score was not accepted', error);
      const local = this.locals.get(key);
      const neverSent = !isRefusal(error) && local?.submission?.id === submissionId;
      if (neverSent) {
        // It never left Firestore's queue on this device, so nothing is on its way.
        this.locals.save({ ...local, ...before, changed: true });
      }
      if (this.key() !== key) {
        // Another judge's page by now.
        return;
      }
      if (neverSent) {
        this.watched.setSending(null);
        this.notQueued.set(true);
      } else {
        this.watched.setRefused(submissionId);
      }
    });
  }

  /** The submission this one takes the place of; the server's answer outranks what we remember. */
  private replaces(): string | null {
    const remote = this.watched.remote();
    if (remote?.score || (remote && !remote.fromCache)) {
      return remote.score?.submissionId ?? null;
    }
    const local = this.watched.local();
    return local?.submission?.id ?? local?.basedOn ?? null;
  }

  protected keepMine(): void {
    const [local, stored] = [this.watched.local(), this.watched.remote()?.score];
    if (local && stored) {
      this.locals.save({ ...local, changed: true, basedOn: stored.submissionId, submission: null });
      this.focusStatus();
    }
  }

  protected discard(): void {
    const [key, local, remote] = [this.key(), this.local(), this.watched.remote()];
    if (!key || !local || !this.confirm(DISCARD_CONFIRMATION)) {
      return;
    }
    if (remote?.score && remote.pending && local.submission) {
      // The earlier submission is still on its way; this copy is needed if it's refused.
      const { rulesVersion: version, rules, entries } = remote.score;
      this.locals.save({ ...local, rules: { version, ...rules }, entries, changed: false });
    } else {
      this.locals.remove(key);
    }
    this.checked.set(false);
    this.notQueued.set(false);
    this.focusStatus();
  }

  protected useStored(): void {
    const key = this.key();
    if (key) {
      this.locals.remove(key);
      this.focusStatus();
    }
  }

  /** For when the button just used goes away, or the keyboard would start again from the top. */
  private focusStatus(): void {
    afterNextRender(
      () => document.getElementById(`${this.id}-status`)?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  private focusOn({ ruleId, field }: ScoreProblem, { items }: ScoringRules): void {
    const index = items.findIndex((item) => item.ruleId === ruleId);
    const id = ruleId === null ? `${this.id}-minutes` : `${this.id}-${index}-${field}`;
    afterNextRender(
      () => {
        const target = document.getElementById(id);
        target?.focus({ preventScroll: true });
        // Not hidden behind the bar at the bottom.
        target?.scrollIntoView?.({ block: 'center' });
      },
      { injector: this.injector },
    );
  }
}

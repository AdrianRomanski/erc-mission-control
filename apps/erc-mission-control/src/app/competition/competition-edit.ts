import {
  Component,
  ElementRef,
  Injector,
  type WritableSignal,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import {
  type Competition,
  type CompetitionEdit as Edit,
  type EditCells,
  type EditProblem,
  type EditRow,
  type EditTarget,
  type RuleDecision,
  VENUE_TIME_ZONE,
  applyEdit,
  competitionChanges,
  editRows,
  hasChanges,
  itemKey,
  rowLabel,
  venueWallClock,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { CONFIRM } from '../ui/confirm';
import { Clock } from '../schedule/clock';
import { Button } from '../ui/button';
import { Page } from '../ui/page';
import { SectionLink } from '../ui/section-link';
import {
  CompetitionEditGateway,
  type LoadedEdition,
  SCORED_RUN,
  SaveError,
} from './competition-edit-gateway';
import { type EditBlocked, EditForm } from './edit-form';
import { EDIT_SECTIONS, type EditSection } from './edit-sections';

/** How long loading or saving may take before the page says what it waits for. */
export const SLOW_AFTER_MS = 3_000;
const ALL_TASKS = '';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'none' }
  | { kind: 'ready'; edition: LoadedEdition };

interface OpenForm {
  target: EditTarget;
  action: 'add' | 'change';
  /** The row's key; for a new run, its future id; '' for other new rows until they are saved. */
  key: string;
  opened: EditCells;
  heading: string;
  note: string | null;
  removeRefusal: string | null;
  saving: boolean;
  problems: EditProblem[];
  failure: string | null;
  conflict: EditCells | null;
  blocked: EditBlocked | null;
  /** An attempt may have been stored, so the list can be out of date. */
  unconfirmed: boolean;
  reloadOnLeave: boolean;
  /** An edit that affects points, waiting for the answer about the scores already given. */
  asking: Edit | null;
  /** The answer to `asking`, kept so that saving the same edit again doesn't ask again. */
  decided: { edit: string; decision: RuleDecision } | null;
}

interface Row {
  key: string;
  title: string;
  details: string[];
  /** Read out for the row's button, which only shows "Edit". */
  name: string;
}

interface Group {
  target: EditTarget;
  heading: string;
  rows: Row[];
  add: string | null;
  empty: string | null;
}

const REMOVABLE: readonly EditTarget[] = ['teams', 'items', 'schedule'];
const NOUNS: Record<EditTarget, string> = {
  teams: 'team',
  tasks: 'task',
  items: 'item',
  schedule: 'run',
  judges: 'judge',
};

/**
 * Corrections to the current edition by the head judge (FR-002): lists to find a row, and one form
 * at a time in place of the row.
 */
@Component({
  selector: 'app-competition-edit',
  imports: [Button, EditForm, NgTemplateOutlet, Page, RouterLink, RouterLinkActive, SectionLink],
  templateUrl: './competition-edit.html',
  styleUrl: './competition-edit.scss',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class CompetitionEdit {
  private readonly gateway = inject(CompetitionEditGateway);
  private readonly session = inject(AuthSession);
  private readonly confirm = inject(CONFIRM);
  private readonly clock = inject(Clock);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly section = input.required<EditSection>();

  protected readonly sections = EDIT_SECTIONS;
  protected readonly timeZone = VENUE_TIME_ZONE;
  protected readonly state = signal<LoadState>({ kind: 'loading' });
  protected readonly form = signal<OpenForm | null>(null);
  protected readonly status = signal('');
  protected readonly teamFilter = signal('');
  protected readonly chosenTask = signal('');
  protected readonly chosenDay = signal('');
  /** The schedule's task filter. */
  protected readonly runTask = signal(ALL_TASKS);
  protected readonly slow = signal(false);
  private readonly editForm = viewChild(EditForm);
  private loaded: Promise<void> = Promise.resolve();

  protected readonly competition = computed<Competition>(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.edition.competition : { teams: [], tasks: [], runs: [] };
  });
  private readonly scoredRuns = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.edition.scoredRuns : [];
  });
  protected readonly days = computed(() => [
    ...new Set(this.competition().runs.map(({ date }) => date)),
  ]);
  protected readonly day = computed(() => {
    const [days, chosen] = [this.days(), this.chosenDay()];
    // The chosen day, or, once its last run is gone, the next one.
    return days.find((day) => day >= chosen) ?? days[days.length - 1] ?? '';
  });
  protected readonly task = computed(() => {
    const { tasks } = this.competition();
    return tasks.find(({ id }) => id === this.chosenTask()) ?? tasks[0];
  });

  protected readonly groups = computed<Group[]>(() => {
    switch (this.section()) {
      case 'teams':
        return [this.teamGroup()];
      case 'tasks':
        return this.taskGroups();
      case 'schedule':
        return this.scheduleGroups();
    }
  });

  constructor() {
    this.chosenDay.set(venueWallClock(this.clock.now()).date);
    void this.load();
    // Leaving a section was confirmed by `canLeave`; the router keeps this component.
    effect(() => {
      this.section();
      untracked(() => {
        const form = this.form();
        const stale = form?.unconfirmed || form?.reloadOnLeave;
        this.form.set(null);
        this.status.set('');
        if (stale) {
          void this.load();
        }
      });
    });
    effect((onCleanup) => {
      const busy = this.state().kind === 'loading' || !!this.form()?.saving;
      if (busy) {
        const timer = setTimeout(() => this.slow.set(true), SLOW_AFTER_MS);
        onCleanup(() => {
          clearTimeout(timer);
          this.slow.set(false);
        });
      }
    });
  }

  protected load(): Promise<void> {
    return (this.loaded = this.loadEdition());
  }

  private async loadEdition(): Promise<void> {
    this.state.set({ kind: 'loading' });
    try {
      const edition = await this.gateway.load();
      this.state.set(edition ? { kind: 'ready', edition } : { kind: 'none' });
    } catch (error) {
      console.error('loading the competition failed', error);
      this.state.set({ kind: 'error' });
    }
  }

  protected async retry(): Promise<void> {
    await this.load();
    this.focus(this.state().kind === 'error' ? '[data-testid="edit-retry"]' : 'h1');
  }

  private teamGroup(): Group {
    const competition = this.competition();
    const wanted = this.teamFilter().trim().toLowerCase();
    const matches = ({ cells }: EditRow) =>
      Object.values(cells).some((cell) => cell.toLowerCase().includes(wanted));
    const rows = editRows(competition, 'teams').filter((row) => this.isOpen(row) || matches(row));
    rows.sort((a, b) => a.cells['name'].localeCompare(b.cells['name']));
    return {
      target: 'teams',
      heading: `Teams (${competition.teams.length})`,
      add: 'Add a team',
      empty: 'No team matches.',
      rows: rows.map((row) => ({
        key: row.key,
        title: row.cells['name'],
        details: [`${row.key} · ${row.cells['origin']}`],
        name: row.cells['name'],
      })),
    };
  }

  private taskGroups(): Group[] {
    const competition = this.competition();
    const task = this.task();
    if (!task) {
      return [];
    }
    const [row] = editRows(competition, 'tasks').filter(({ key }) => key === task.id);
    const items = editRows(competition, 'items').filter(({ cells }) => cells['taskId'] === task.id);
    return [
      {
        target: 'tasks',
        heading: 'Task',
        add: null,
        empty: null,
        rows: [
          {
            key: row.key,
            title: task.name,
            details: [`Time deductions: ${row.cells['timeDeductions'] || 'none'}`],
            name: task.name,
          },
        ],
      },
      {
        target: 'items',
        heading: `Scored items (${items.length})`,
        add: 'Add an item',
        empty: null,
        rows: items.map(({ key, cells }) => ({
          key,
          title: `${cells['ruleId']} ${cells['title']}`,
          details: [
            `${cells['type']}, ${cells['points']} points` +
              (cells['maxCount'] ? `, at most ${cells['maxCount']} times` : ''),
          ],
          name: `${cells['ruleId']} ${cells['title']}`,
        })),
      },
    ];
  }

  private scheduleGroups(): Group[] {
    const competition = this.competition();
    const [day, taskId] = [this.day(), this.runTask()];
    const runs = competition.runs.filter(
      (run) =>
        this.isOpen({ key: run.id }) ||
        (run.date === day && (taskId === ALL_TASKS || run.task.id === taskId)),
    );
    const judges = editRows(competition, 'judges');
    const schedule: Group = {
      target: 'schedule',
      heading: `Runs (${runs.length})`,
      add: 'Add a run',
      empty: this.days().length === 0 ? 'No runs yet.' : 'No runs of this task on this day.',
      rows: runs.map((run) => {
        const start = venueWallClock(run.startsAt).time;
        return {
          key: run.id,
          title: `${start}–${venueWallClock(run.endsAt).time} ${run.team.name}`,
          details: [run.task.name, run.judges.map(({ name }) => name).join(' and ')],
          name: `${start} ${run.team.name}, ${run.task.name}`,
        };
      }),
    };
    return judges.length === 0
      ? [schedule]
      : [
          schedule,
          {
            target: 'judges',
            heading: `Judges (${judges.length})`,
            add: null,
            empty: null,
            rows: judges.map(({ key, cells }) => ({
              key,
              title: cells['name'],
              details: [key],
              name: cells['name'],
            })),
          },
        ];
  }

  private isOpen({ key }: { key: string }): boolean {
    const form = this.form();
    return form?.action === 'change' && form.key === key;
  }

  /** Whether this row's form is open in its place. */
  protected formFor(target: EditTarget, key: string): OpenForm | null {
    const form = this.form();
    return form?.target === target && this.isOpen({ key }) ? form : null;
  }

  protected formToAdd(target: EditTarget): OpenForm | null {
    const form = this.form();
    return form?.target === target && form.action === 'add' ? form : null;
  }

  protected isRemovable({ target, action }: OpenForm): boolean {
    return action === 'change' && REMOVABLE.includes(target);
  }

  protected async edit(target: EditTarget, key: string): Promise<void> {
    if (!(await this.readyForForm())) {
      return;
    }
    const competition = this.competition();
    const row = editRows(competition, target).find((r) => r.key === key);
    if (!row) {
      this.status.set(`This ${NOUNS[target]} no longer exists.`);
      this.focusRow(target, null);
      return;
    }
    const runs = competition.runs.filter((run) => run.judges.some(({ email }) => email === key));
    const refusal = REMOVABLE.includes(target)
      ? applyEdit(competition, { action: 'remove', target, key })
      : null;
    this.open({
      target,
      action: 'change',
      key,
      opened: row.cells,
      heading: `Edit ${rowLabel(competition, target, row)}`,
      note:
        target === 'judges'
          ? `Changes ${runs.length === 1 ? 'their only run' : `all ${runs.length} of their runs`}. To replace them on one run, edit that run.`
          : null,
      removeRefusal:
        target === 'schedule' && this.scoredRuns().includes(key)
          ? SCORED_RUN
          : refusal && !refusal.ok
            ? refusal.problems[0].message
            : null,
    });
  }

  protected async add(target: EditTarget): Promise<void> {
    if (!(await this.readyForForm())) {
      return;
    }
    const cells: Partial<Record<EditTarget, EditCells>> = {
      items: { taskId: this.task()?.id ?? '' },
      schedule: { date: this.day(), taskId: this.runTask() },
    };
    this.open({
      target,
      action: 'add',
      key: target === 'schedule' ? this.gateway.newRunId() : '',
      opened: cells[target] ?? {},
      heading: `Add ${target === 'items' ? `an item to ${this.task()?.name}` : `a ${NOUNS[target]}`}`,
      note: null,
      removeRefusal: null,
    });
  }

  private open(
    form: Pick<
      OpenForm,
      'target' | 'action' | 'key' | 'opened' | 'heading' | 'note' | 'removeRefusal'
    >,
  ): void {
    this.status.set('');
    this.form.set({
      ...form,
      saving: false,
      problems: [],
      failure: null,
      conflict: null,
      blocked: null,
      unconfirmed: false,
      reloadOnLeave: false,
      asking: null,
      decided: null,
    });
    this.focus('app-edit-form :is(input, select, textarea)');
  }

  /** Closes the open form. Waits for the reload that may start, so the next one has fresh data. */
  private async readyForForm(): Promise<boolean> {
    const section = this.section();
    if (!this.close()) {
      return false;
    }
    if (this.state().kind === 'loading') {
      await this.loaded;
    }
    return this.state().kind === 'ready' && this.section() === section;
  }

  /** Closes the open form, asking first if something would be lost. False when the user stays. */
  private close(): boolean {
    const form = this.form();
    if (!form) {
      return true;
    }
    if (!this.canLeave()) {
      return false;
    }
    this.form.set(null);
    if (form.unconfirmed || form.reloadOnLeave) {
      void this.load();
    }
    return true;
  }

  /** Also the route's `canDeactivate`. */
  canLeave(): boolean {
    // Nothing can be saved any more, and the app is on its way to the login page.
    if (this.session.ended()) {
      return true;
    }
    const form = this.form();
    if (form?.saving) {
      this.status.set('Still saving. Wait for the result.');
      return false;
    }
    const lost = !!form && !form.blocked && !!this.editForm()?.changed();
    return !lost || this.confirm('Discard your changes? They are not saved.');
  }

  protected beforeUnload(event: Event): void {
    const form = this.form();
    if (form?.saving || (!form?.blocked && this.editForm()?.changed())) {
      event.preventDefault();
    }
  }

  protected async cancel(): Promise<void> {
    const form = this.form();
    if (form && (await this.readyForForm())) {
      this.focusRow(form.target, form.action === 'add' ? null : form.key);
    }
  }

  /** Changes what is listed, unless that would close a form the user wants to keep. */
  protected filter(
    control: HTMLSelectElement,
    current: string,
    filter: WritableSignal<string>,
  ): void {
    if (this.close()) {
      filter.set(control.value);
    } else {
      control.value = current;
    }
  }

  protected save(cells: EditCells): Promise<void> {
    const form = this.form()!;
    const key =
      form.key ||
      (form.target === 'items'
        ? itemKey(cells['taskId'], (cells['ruleId'] ?? '').trim())
        : (cells['id'] ?? '').trim());
    return this.submit({ action: form.action, target: form.target, key, cells });
  }

  protected async remove(): Promise<void> {
    const { target, key, heading } = this.form()!;
    const what = `Delete the ${NOUNS[target]} ${heading.replace('Edit ', '')}?`;
    if (this.confirm(target === 'schedule' ? `${what} Judges stop seeing it at once.` : what)) {
      await this.submit({ action: 'remove', target, key });
    }
  }

  /** The answer to what happens to the scores already given; null goes back to the form. */
  protected async decide(decision: RuleDecision | null): Promise<void> {
    const form = this.form();
    if (!form?.asking) {
      return;
    }
    const edit = form.asking;
    const decided = decision ? { edit: JSON.stringify(edit), decision } : null;
    this.form.set({ ...form, asking: null, decided });
    if (decided) {
      await this.submit(edit);
    }
  }

  private async submit(edit: Edit): Promise<void> {
    const state = this.state();
    const form = this.form();
    if (state.kind !== 'ready' || !form || form.saving) {
      return;
    }
    const { edition } = state;
    const attempt = { ...form, problems: [], failure: null, conflict: null };
    // Mistakes are shown at once, without the network.
    const checked = applyEdit(edition.competition, edit);
    if (!checked.ok) {
      this.form.set({ ...attempt, problems: checked.problems });
      return;
    }
    const changes = competitionChanges(edition.competition, checked.competition);
    const nothingNew = !hasChanges(changes);
    if (nothingNew && !form.unconfirmed) {
      this.finish(edition, edit, 'Nothing to change');
      return;
    }

    const decision = form.decided?.edit === JSON.stringify(edit) ? form.decided.decision : null;
    if (!decision && changes.tasks.some(({ scoringChanged }) => scoringChanged)) {
      this.form.set({ ...attempt, asking: edit });
      return;
    }

    this.form.set({ ...attempt, saving: true });
    try {
      const opened = form.action === 'add' ? null : form.opened;
      const decidedBy = this.session.user()?.uid ?? '';
      const result = await this.gateway.save(edition.editionId, edit, opened, decidedBy, decision);
      this.status.set('');
      const isGone = result.kind === 'conflict' && !result.cells;
      // The form is shown in its row, so a row that is gone stays listed until the form is closed.
      if (result.kind !== 'editionChanged' && !isGone) {
        this.state.set({ kind: 'ready', edition: result.edition });
      }
      switch (result.kind) {
        case 'saved':
          this.finish(
            result.edition,
            edit,
            edit.action === 'remove' ? 'Deleted' : 'Saved',
            edition,
          );
          break;
        case 'problems':
          this.form.set({ ...attempt, problems: result.problems });
          break;
        case 'undecided':
          // Someone else's edit meanwhile made this one matter for points.
          this.form.set({ ...attempt, asking: edit });
          break;
        case 'conflict':
          this.form.set(
            result.cells
              ? { ...attempt, conflict: result.cells }
              : {
                  ...attempt,
                  reloadOnLeave: true,
                  blocked: {
                    message: form.unconfirmed
                      ? `This ${NOUNS[form.target]} is no longer stored as you opened it, perhaps because of your own earlier save. Your last change was not saved.`
                      : `This ${NOUNS[form.target]} was deleted meanwhile. Your change was not saved.`,
                    action: 'Close',
                  },
                },
          );
          break;
        case 'editionChanged':
          this.form.set({
            ...attempt,
            reloadOnLeave: true,
            blocked: {
              message: 'Another competition was imported. Your change was not saved.',
              action: 'Open the current competition',
            },
          });
          break;
      }
    } catch (error) {
      console.error('saving the edit failed', error);
      this.status.set('');
      const unconfirmed = form.unconfirmed || (error instanceof SaveError && error.maybeStored);
      this.form.set({
        ...attempt,
        failure: failureMessage(error, unconfirmed),
        unconfirmed,
      });
    }
  }

  /** The form took over the stored values, so its next save is based on them. */
  protected rebase(): void {
    this.form.update((form) =>
      form?.conflict
        ? { ...form, opened: form.conflict, conflict: null, unconfirmed: false }
        : form,
    );
  }

  private finish(
    edition: LoadedEdition,
    edit: Edit,
    result: string,
    before: LoadedEdition = edition,
  ): void {
    const removed = edit.action === 'remove';
    const key =
      edit.target === 'judges' && !removed ? edit.cells['email'].trim().toLowerCase() : edit.key;
    const { competition } = removed ? before : edition;
    const row = editRows(competition, edit.target).find((r) => r.key === key);
    this.form.set(null);
    this.status.set(row ? `${result}: ${rowLabel(competition, edit.target, row)}.` : `${result}.`);
    if (edit.target === 'schedule' && row && !removed) {
      // Follow a run that moved to another day.
      this.chosenDay.set(row.cells['date']);
      if (this.runTask() !== row.cells['taskId']) {
        this.runTask.set(ALL_TASKS);
      }
    }
    if (edit.target === 'teams' && edit.action === 'add') {
      this.teamFilter.set('');
    }
    this.focusRow(edit.target, removed ? null : key);
  }

  /** To the row's button, or the list's heading when there is no row to go back to. */
  private focusRow(target: EditTarget, key: string | null): void {
    this.focus(`[data-list="${target}"] h2`, `${target} ${key}`);
  }

  private focus(selector: string, button?: string): void {
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        const buttons = [...host.querySelectorAll<HTMLElement>('button[data-row]')];
        const row = buttons.find((b) => b.dataset['row'] === button);
        const target = row ?? host.querySelector<HTMLElement>(selector);
        target?.focus();
        // WebKit focuses a heading without scrolling to it.
        target?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }
}

function failureMessage(error: unknown, unconfirmed: boolean): string {
  const code = error instanceof SaveError ? error.code : '';
  if (unconfirmed) {
    if (code === 'permission-denied' || code === 'unauthenticated') {
      return "Your account is not allowed to edit, and an earlier save couldn't be confirmed. Sign out, sign in again and check what is stored.";
    }
    return "The save couldn't be confirmed. Check your connection and save again; it won't be applied twice.";
  }
  switch (code) {
    case 'permission-denied':
    case 'unauthenticated':
      return 'Your account is not allowed to edit. Nothing was saved. Sign out, sign in again and retry.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'No connection. Nothing was saved; your changes are still here.';
    default:
      return 'Nothing was saved. Try again; your changes are still here.';
  }
}

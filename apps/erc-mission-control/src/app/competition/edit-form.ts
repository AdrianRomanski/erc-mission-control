import {
  Component,
  ElementRef,
  Injector,
  type OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  type Competition,
  type EditCells,
  type EditProblem,
  type EditTarget,
  type RuleDecision,
  competitionJudges,
} from '@erc-mission-control/data-access';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { type EditField, NEW_JUDGE, columnLabel, editFields } from './edit-fields';

/** Why the form can't be saved any more; its button leaves it. */
export interface EditBlocked {
  message: string;
  action: string;
}

const MAX_SHOWN_VALUE = 120;
let instances = 0;

/**
 * The form for one row of the competition, new or stored. It holds what was typed and says what is
 * wrong; the page checks, saves and moves the focus.
 */
@Component({
  selector: 'app-edit-form',
  imports: [Button, Field],
  templateUrl: './edit-form.html',
  styleUrl: './edit-form.scss',
})
export class EditForm implements OnInit {
  readonly heading = input.required<string>();
  readonly target = input.required<EditTarget>();
  readonly action = input.required<'add' | 'change'>();
  /** The row as it was opened. */
  readonly opened = input.required<EditCells>();
  readonly competition = input.required<Competition>();
  /** Said above the fields, e.g. how many runs a change affects. */
  readonly note = input<string | null>(null);
  readonly problems = input<EditProblem[]>([]);
  readonly failure = input<string | null>(null);
  /** What someone else stored in this row meanwhile. */
  readonly conflict = input<EditCells | null>(null);
  /** An earlier save may be stored, so what differs now may be the user's own. */
  readonly unconfirmed = input(false);
  readonly blocked = input<EditBlocked | null>(null);
  readonly saving = input(false);
  /** The change affects points: ask what happens to the scores already given. */
  readonly asking = input(false);
  /** Saving takes long enough to say why. */
  readonly waiting = input(false);
  readonly removable = input(false);
  /** Why the row can't be deleted, when it can't. */
  readonly removeRefusal = input<string | null>(null);

  readonly saved = output<EditCells>();
  readonly cancelled = output<void>();
  readonly removed = output<void>();
  readonly latestLoaded = output<void>();
  readonly decided = output<RuleDecision | null>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly id = `edit-${++instances}`;

  protected readonly cells = signal<EditCells>({});
  private readonly newJudges = signal<ReadonlySet<number>>(new Set());
  /** Stored values of fields the user had already changed when the latest version was loaded. */
  private readonly storedNow = signal<EditCells>({});
  /** New judges left blank. The parser would read a blank second judge as none. */
  private readonly blankJudges = signal<EditProblem[]>([]);
  private readonly allProblems = computed(() => [...this.blankJudges(), ...this.problems()]);
  private submitted = false;
  /** Said after the stored values were taken over. */
  protected readonly latestShown = signal(false);

  /** Whether closing the form would lose something. */
  readonly changed = computed(() => {
    const [cells, opened] = [this.cells(), this.opened()];
    return Object.keys({ ...cells, ...opened }).some(
      (column) => (cells[column] ?? '') !== (opened[column] ?? ''),
    );
  });

  protected readonly fields = computed(() => {
    const fields = editFields(
      this.target(),
      this.action(),
      this.cells(),
      this.competition(),
      this.newJudges(),
    );
    return fields.map((field) => {
      const problem = this.allProblems().find(
        ({ column }) => column && field.covers.includes(column),
      );
      return { ...field, id: `${this.id}-${field.column}`, error: problem?.message ?? null };
    });
  });

  /** Problems without a field of their own on screen. */
  protected readonly otherProblems = computed(() => {
    const shown = new Set(this.fields().flatMap(({ covers }) => covers));
    return this.allProblems().filter(({ column }) => !column || !shown.has(column));
  });

  protected readonly conflicts = computed(() => {
    const [stored, opened] = [this.conflict(), this.opened()];
    return Object.keys(stored ?? {})
      .filter((column) => stored![column] !== opened[column])
      .map((column) => ({
        label: columnLabel(this.target(), column),
        value: shorten(stored![column]),
      }));
  });

  protected readonly locked = computed(() => this.saving() || this.asking());

  constructor() {
    effect(() => {
      if (this.asking() && this.submitted) {
        this.focus('.form__question');
      }
    });
    // Only after the user's own attempt, so a form that merely shows problems takes no focus.
    effect(() => {
      const failed =
        this.allProblems().length > 0 || this.failure() || this.conflict() || this.blocked();
      if (failed && !this.saving() && this.submitted) {
        this.submitted = false;
        this.focus('[aria-invalid]', '.form__alert');
      }
    });
  }

  ngOnInit(): void {
    this.cells.set({ ...this.opened() });
  }

  /** Moves to the first of these that is in the form, with its label or reason in view. */
  private focus(...selectors: string[]): void {
    afterNextRender(
      () => {
        const form = this.host.nativeElement;
        const target = selectors
          .map((selector) => form.querySelector<HTMLElement>(selector))
          .find((element) => element !== null);
        target?.focus();
        target?.scrollIntoView?.({ block: 'center' });
      },
      { injector: this.injector },
    );
  }

  protected remove(): void {
    this.submitted = true;
    this.removed.emit();
  }

  protected value({ column }: EditField): string {
    const cells = this.cells();
    if (column === 'judge1' || column === 'judge2') {
      return this.newJudges().has(Number(column.slice(-1)))
        ? NEW_JUDGE
        : (cells[`${column}Email`] ?? '');
    }
    return cells[column] ?? '';
  }

  /** The option's text, for a value that can't be changed. */
  protected fixedText(field: EditField): string {
    const value = this.value(field);
    return field.options.find((option) => option.value === value)?.label ?? value;
  }

  /** The column of this field that is stored with another value than the one shown. */
  protected storedColumn(field: EditField): string | undefined {
    return [field.column, ...field.covers].find((c) => this.storedNow()[c] !== undefined);
  }

  protected help(field: EditField): string | null {
    const covered = this.storedColumn(field);
    return covered === undefined ? field.help : `Now stored: ${shorten(this.storedNow()[covered])}`;
  }

  protected set({ column }: EditField, value: string): void {
    if (column === 'judge1' || column === 'judge2') {
      this.chooseJudge(Number(column.slice(-1)), value);
      return;
    }
    this.cells.update((cells) => ({ ...cells, [column]: value }));
  }

  private chooseJudge(n: number, value: string): void {
    const isNew = value === NEW_JUDGE;
    const known = competitionJudges(this.competition()).find(({ email }) => email === value);
    this.newJudges.update((current) => {
      const next = new Set(current);
      if (isNew) {
        next.add(n);
      } else {
        next.delete(n);
      }
      return next;
    });
    this.cells.update((cells) => ({
      ...cells,
      [`judge${n}Email`]: known?.email ?? '',
      [`judge${n}Name`]: known?.name ?? '',
    }));
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.locked()) {
      return;
    }
    this.submitted = true;
    this.latestShown.set(false);
    const cells = this.cells();
    this.blankJudges.set(
      [...this.newJudges()].sort().flatMap((n) =>
        ['Email', 'Name']
          .map((part) => ({
            column: `judge${n}${part}`,
            message: `${part} is empty`,
            where: null,
          }))
          .filter(({ column }) => !cells[column]?.trim()),
      ),
    );
    if (this.blankJudges().length === 0) {
      this.saved.emit(cells);
    }
  }

  /** Takes over what someone else stored, except where the user has typed something else. */
  protected loadLatest(): void {
    const [stored, opened, cells] = [this.conflict()!, this.opened(), this.cells()];
    const merged = { ...cells };
    const storedNow: EditCells = {};
    const typed = (column: string) => (cells[column] ?? '') !== (opened[column] ?? '');
    for (const column of Object.keys(stored)) {
      // An email and a name are one judge: never one's email with another's name.
      const [judge] = /^judge\d/.exec(column) ?? [];
      const keep = judge ? typed(`${judge}Email`) || typed(`${judge}Name`) : typed(column);
      if (!keep) {
        merged[column] = stored[column];
      } else if (stored[column] !== opened[column] && stored[column] !== cells[column]) {
        storedNow[column] = stored[column];
      }
    }
    this.cells.set(merged);
    this.storedNow.set(storedNow);
    this.latestLoaded.emit();
    this.latestShown.set(true);
    this.focus('[data-changed]', 'input, select, textarea');
  }
}

function shorten(value: string): string {
  const text = value === '' ? 'empty' : value;
  return text.length > MAX_SHOWN_VALUE ? `${text.slice(0, MAX_SHOWN_VALUE)}…` : text;
}

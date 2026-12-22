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
  readonly blocked = input<EditBlocked | null>(null);
  readonly saving = input(false);
  /** Saving takes long enough to say why. */
  readonly waiting = input(false);
  readonly removable = input(false);
  /** Why the row can't be deleted, when it can't. */
  readonly removeRefusal = input<string | null>(null);

  readonly saved = output<EditCells>();
  readonly cancelled = output<void>();
  readonly removed = output<void>();
  readonly latestLoaded = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly id = `edit-${++instances}`;

  protected readonly cells = signal<EditCells>({});
  private readonly newJudges = signal<ReadonlySet<number>>(new Set());
  /** Stored values of fields the user had already changed when the latest version was loaded. */
  private readonly storedNow = signal<EditCells>({});
  private submitted = false;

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
      const problem = this.problems().find(({ column }) => column && field.covers.includes(column));
      return { ...field, id: `${this.id}-${field.column}`, error: problem?.message ?? null };
    });
  });

  /** Problems without a field of their own on screen. */
  protected readonly otherProblems = computed(() => {
    const shown = new Set(this.fields().flatMap(({ covers }) => covers));
    return this.problems().filter(({ column }) => !column || !shown.has(column));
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

  constructor() {
    // Only after the user's own attempt, so a form that merely shows problems takes no focus.
    effect(() => {
      if (this.problems().length > 0 && this.submitted) {
        this.submitted = false;
        afterNextRender(
          () => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid]')?.focus(),
          { injector: this.injector },
        );
      }
    });
  }

  ngOnInit(): void {
    this.cells.set({ ...this.opened() });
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

  protected help(field: EditField): string | null {
    const covered = [field.column, ...field.covers].find((c) => this.storedNow()[c] !== undefined);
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
    if (!this.saving()) {
      this.submitted = true;
      this.saved.emit(this.cells());
    }
  }

  /** Takes over what someone else stored, except where the user has typed something else. */
  protected loadLatest(): void {
    const [stored, opened, cells] = [this.conflict()!, this.opened(), this.cells()];
    const merged = { ...cells };
    const storedNow: EditCells = {};
    for (const column of Object.keys(stored)) {
      if ((cells[column] ?? '') === (opened[column] ?? '')) {
        merged[column] = stored[column];
      } else if (stored[column] !== opened[column] && stored[column] !== cells[column]) {
        storedNow[column] = stored[column];
      }
    }
    this.cells.set(merged);
    this.storedNow.set(storedNow);
    this.latestLoaded.emit();
  }
}

function shorten(value: string): string {
  const text = value === '' ? 'empty' : value;
  return text.length > MAX_SHOWN_VALUE ? `${text.slice(0, MAX_SHOWN_VALUE)}…` : text;
}

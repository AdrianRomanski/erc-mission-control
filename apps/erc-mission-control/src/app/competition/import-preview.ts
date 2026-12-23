import {
  Component,
  type ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  type Competition,
  VENUE_TIME_ZONE,
  competitionJudges,
  maxTaskPoints,
} from '@erc-mission-control/data-access';
import { Button } from '../ui/button';
import { Field } from '../ui/field';

/** Longer names would not fit a phone's header. */
const MAX_NAME = 60;

interface Day {
  date: string;
  runs: number;
}

/** What the file holds, for a last check, and the form that names and imports the new edition. */
@Component({
  selector: 'app-import-preview',
  imports: [Button, Field],
  templateUrl: './import-preview.html',
  styleUrl: './import-preview.scss',
})
export class ImportPreview {
  readonly fileName = input.required<string>();
  readonly competition = input.required<Competition>();
  /** The edition judges see now; null when there is none, undefined when it isn't known. */
  readonly currentEdition = input<string | null | undefined>(undefined);
  readonly importing = input(false);
  readonly error = input<string | null>(null);

  /** The new edition's name. */
  readonly confirmed = output<string>();

  protected readonly maxName = MAX_NAME;
  protected readonly timeZone = VENUE_TIME_ZONE;
  protected readonly name = signal('');
  protected readonly nameMissing = signal(false);
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');

  protected readonly judges = computed(() => competitionJudges(this.competition()));
  protected readonly tasks = computed(() =>
    this.competition().tasks.map((task) => ({
      id: task.id,
      name: task.name,
      items: task.items.length,
      points: maxTaskPoints(task),
    })),
  );
  protected readonly days = computed<Day[]>(() => {
    const days = new Map<string, number>();
    this.competition().runs.forEach(({ date }) => days.set(date, (days.get(date) ?? 0) + 1));
    return [...days].map(([date, runs]) => ({ date, runs }));
  });
  protected readonly singleJudgeRuns = computed(
    () => this.competition().runs.filter((run) => run.judges.length === 1).length,
  );

  protected setName(value: string): void {
    this.name.set(value);
    this.nameMissing.set(false);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const name = this.name().trim();
    if (name === '') {
      this.nameMissing.set(true);
      this.nameInput().nativeElement.focus();
      return;
    }
    this.confirmed.emit(name);
  }
}

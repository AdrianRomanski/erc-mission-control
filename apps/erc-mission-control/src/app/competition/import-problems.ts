import { Component, computed, input } from '@angular/core';
import type { ImportProblem } from '@erc-mission-control/data-access';

const MAX_SHOWN = 50;

/** Why a file can't be imported: one message about the file, or each problem with its sheet and row. */
@Component({
  selector: 'app-import-problems',
  templateUrl: './import-problems.html',
  styleUrl: './import-problems.scss',
})
export class ImportProblems {
  readonly fileName = input.required<string>();
  /** Set when the file couldn't be read at all. */
  readonly message = input<string | null>(null);
  readonly problems = input<ImportProblem[]>([]);

  protected readonly shown = computed(() => this.problems().slice(0, MAX_SHOWN));
  protected readonly hidden = computed(() => this.problems().length - this.shown().length);
}

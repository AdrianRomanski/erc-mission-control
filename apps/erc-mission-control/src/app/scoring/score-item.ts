import {
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  type FormulaLine,
  type ItemEntry,
  type ItemResult,
  MAX_FEEDBACK,
  measuredDifference,
  type ScoreProblem,
  type ScoringItem,
  pointsRange,
  zeroIsMeasured,
} from '@erc-mission-control/data-access';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { NumberInput } from '../ui/number-input';
import { Stepper } from '../ui/stepper';

/** "120 pts", "1 pt", "−20 pts", with a real minus sign. */
export function pointsText(points: number): string {
  const amount = `${points}`.replace('-', '−');
  return `${amount} ${Math.abs(points) === 1 ? 'pt' : 'pts'}`;
}

/** "15 pts, +1 for each full 1 kg below", with a real minus sign. */
function formulaText({ op, limit, start, step, per, count }: FormulaLine, unit: string): string {
  if (step === 0) {
    return pointsText(start);
  }
  const change = `${step > 0 ? '+' : '−'}${Math.abs(step)}`;
  const part = { full: 'full ', started: 'started ', rounded: '', exact: '' }[count];
  const side = op.startsWith('<') ? ' below' : limit > 0 ? ' above' : '';
  const ending = count === 'rounded' ? ', rounded' : '';
  return `${pointsText(start)}, ${change} for each ${part}${per} ${unit}${side}${ending}`;
}

/** One scored item: its rule, what the judge measured, the points, and the feedback (FR-007 to 009). */
@Component({
  selector: 'app-score-item',
  imports: [Button, Field, NumberInput, Stepper],
  templateUrl: './score-item.html',
  styleUrl: './score-item.scss',
})
export class ScoreItem {
  private readonly injector = inject(Injector);

  readonly item = input.required<ScoringItem>();
  readonly entry = input.required<ItemEntry>();
  readonly result = input.required<ItemResult>();
  /** Unique on the page. */
  readonly name = input.required<string>();
  readonly description = input<string | null>(null);
  /** From this many on, the task main judge has to look at the run. */
  readonly warnAt = input<number | null>(null);
  /** What was entered for the item this one is compared with. */
  readonly compared = input<number | null>(null);
  readonly problem = input<ScoreProblem | null>(null);
  readonly locked = input(false);
  readonly entryChange = output<ItemEntry>();

  protected readonly maxFeedback = MAX_FEEDBACK;
  protected readonly pointsText = pointsText;

  /** An item that only costs points; they are entered without the minus. */
  protected readonly takesOff = computed(() => this.result().max <= 0);
  private readonly range = computed(() => pointsRange(this.item()));
  /** It can be worth more or less than 0, and a phone's number keyboard has no minus. */
  protected readonly eitherSign = computed(() => this.range().min < 0 && this.range().max > 0);
  /** The side the judge chose, or typed points on. */
  private readonly side = signal<boolean | null>(null);
  /** Whether the judge's own points take off. Until they say so, like the calculated ones. */
  protected readonly minus = computed(() => {
    const own = this.entry().override;
    return own ? own < 0 : (this.side() ?? this.result().calculated < 0);
  });
  protected readonly maxCount = computed(() => this.item().maxCount ?? Infinity);
  protected readonly worth = computed(() => {
    const { type, points, maxCount } = this.item();
    const each = pointsText(points);
    switch (type) {
      case 'perUnit':
        return `${each} each, up to ${maxCount}`;
      case 'penalty':
        return maxCount === null ? `${each} each time` : `${each} each time, up to ${maxCount}`;
      case 'manual':
        return points > 0 ? `0 to ${each}` : `${each} at most`;
      case 'percent':
        return `Up to ${-points}% off the points of the scored items`;
      case 'bands':
        return `Up to ${each}`;
      case 'formula':
        return `${this.range().min} to ${each}`.replace('-', '−');
      default:
        return each;
    }
  });
  /** What is typed in; a count and a yes or no go by the title instead. */
  protected readonly numberLabel = computed(() => {
    const { type, unit, compareWith } = this.item();
    switch (type) {
      case 'manual':
        return this.takesOff() ? 'Points to take off' : 'Points';
      case 'percent':
        return 'Percent to take off';
      case 'bands':
        return `${compareWith ? 'Reading' : 'Measured'} (${unit})`;
      case 'formula':
        return `Measured (${unit})`;
      default:
        return null;
    }
  });
  /** "> 25 g: 10 pts", one for each band or line of the formula. */
  protected readonly bands = computed(() => {
    const { bands, formula, unit } = this.item();
    return [
      ...(bands ?? []).map((band) => ({ ...band, text: pointsText(band.points) })),
      ...(formula ?? []).map((line) => ({ ...line, text: formulaText(line, unit ?? '') })),
    ].map(({ op, limit, text }) => ({ from: `${op} ${limit} ${unit}`, points: text }));
  });
  /** 0 is easily typed for "not reached", where it is the best there is. */
  protected readonly zeroNote = computed(() => {
    const { type, unit } = this.item();
    const { value, override } = this.entry();
    // The message about a missing measurement says the same.
    if (type !== 'formula' || value || override !== null || this.error('value')) {
      return null;
    }
    if (!zeroIsMeasured(this.item())) {
      return `0 ${unit} means not measured, and gives no points.`;
    }
    return `0 ${unit} is a real measurement. If there is none, change the points to 0.`;
  });
  protected readonly comparison = computed(() => {
    const { compareWith, unit } = this.item();
    if (!compareWith) {
      return null;
    }
    const [value, compared] = [this.entry().value, this.compared()];
    if (!value) {
      return `Points go by the difference from ${compareWith}.`;
    }
    if (compared === null) {
      return `Enter the measurement for ${compareWith} too.`;
    }
    if (compared === 0) {
      return `No points: ${compareWith} is 0.`;
    }
    const difference = measuredDifference(value, compared);
    return `Difference from ${compareWith} (${compared} ${unit}): ${difference} ${unit}.`;
  });
  protected readonly points = computed(() => {
    const { points, max } = this.result();
    return max > 0 ? `${points} of ${pointsText(max)}`.replace('-', '−') : pointsText(points);
  });
  protected readonly warning = computed(() => {
    const [value, warnAt] = [this.entry().value, this.warnAt()];
    return warnAt !== null && value !== null && value >= warnAt
      ? `${value} times: tell the task main judge, who decides about the run.`
      : null;
  });

  protected readonly overriding = linkedSignal({
    source: () => this.entry().override !== null,
    // Clearing the field isn't leaving it.
    computation: (overridden: boolean, previous?: { value: boolean }) =>
      overridden || (previous?.value ?? false),
  });
  /** Asked for once points are lost, and never hidden with text in it. */
  protected readonly showFeedback = computed(() => {
    const { value, override, feedback } = this.entry();
    const { feedbackNeeded, requirementUnmet } = this.result();
    const entered = value !== null || override !== null || requirementUnmet;
    return feedback !== '' || (entered && feedbackNeeded) || this.problem()?.field === 'feedback';
  });

  protected error(field: ScoreProblem['field']): string | null {
    const problem = this.problem();
    return problem?.field === field ? problem.message : null;
  }

  protected enter(value: number | null): void {
    this.entryChange.emit({ ...this.entry(), value });
  }

  /** Only points have a sign. A measurement, or a percentage to take off, is stored as typed. */
  protected enterNumber(value: number | null): void {
    this.enter(this.item().type === 'manual' ? this.signed(value) : value);
  }

  /** What is typed for an item that takes points off has no minus. */
  protected signed(points: number | null): number | null {
    const takesOff = this.eitherSign() ? this.minus() : this.takesOff();
    return points !== null && takesOff ? 0 - points : points;
  }

  protected unsigned(points: number | null): number | null {
    return points === null ? null : Math.abs(points);
  }

  protected override(points: number | null): void {
    // Kept when the field is emptied to type another number.
    this.side.set(this.minus());
    this.entryChange.emit({ ...this.entry(), override: this.signed(points) });
  }

  protected setMinus(minus: boolean): void {
    const points = this.unsigned(this.entry().override);
    this.side.set(minus);
    this.entryChange.emit({ ...this.entry(), override: points && minus ? -points : points });
  }

  protected changePoints(): void {
    this.side.set(null);
    this.overriding.set(true);
    this.focusOn('override');
  }

  protected useCalculated(): void {
    this.overriding.set(false);
    this.entryChange.emit({ ...this.entry(), override: null });
    this.focusOn('change');
  }

  /** The button just used is gone, so the focus goes to what took its place. */
  private focusOn(control: 'override' | 'change'): void {
    afterNextRender(() => document.getElementById(`${this.name()}-${control}`)?.focus(), {
      injector: this.injector,
    });
  }

  protected say(feedback: string): void {
    this.entryChange.emit({ ...this.entry(), feedback });
  }
}

import { Component, booleanAttribute, input, output } from '@angular/core';
import { Button } from './button';
import { NumberInput } from './number-input';

/** A count with − and + buttons, big enough to tap during a run. Typing works too. */
@Component({
  selector: 'div[appStepper]',
  imports: [Button, NumberInput],
  template: `
    <button
      appButton
      variant="secondary"
      type="button"
      data-step="less"
      [attr.aria-label]="'One less: ' + label()"
      [disabled]="disabled() || value() === 0"
      (click)="step(-1)"
    >
      −
    </button>
    <input
      appNumberInput
      class="app-stepper__value"
      [id]="inputId()"
      [value]="value()"
      [max]="max()"
      [disabled]="disabled()"
      [attr.aria-label]="label()"
      [attr.aria-invalid]="invalid() || null"
      [attr.aria-describedby]="describedBy()"
      (valueChange)="valueChange.emit($event)"
    />
    <button
      appButton
      variant="secondary"
      type="button"
      data-step="more"
      [attr.aria-label]="'One more: ' + label()"
      [disabled]="disabled() || value() === max()"
      (click)="step(1)"
    >
      +
    </button>
  `,
  styleUrl: './stepper.scss',
  host: { class: 'app-stepper' },
})
export class Stepper {
  /** Null until something is entered; the first − then enters 0. */
  readonly value = input.required<number | null>();
  readonly max = input(Infinity);
  readonly label = input.required<string>();
  readonly inputId = input.required<string>();
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string | null>(null);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly valueChange = output<number | null>();

  protected step(by: 1 | -1): void {
    this.valueChange.emit(Math.min(this.max(), Math.max(0, (this.value() ?? 0) + by)));
  }
}

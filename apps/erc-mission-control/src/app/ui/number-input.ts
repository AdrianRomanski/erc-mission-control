import {
  Directive,
  ElementRef,
  booleanAttribute,
  effect,
  inject,
  input,
  output,
} from '@angular/core';

/**
 * A native text input for a number of 0 or more, with the phone's number keyboard. Not
 * `type="number"`: that one changes on scroll and hides what was typed when it isn't a number.
 */
@Directive({
  selector: 'input[appNumberInput]',
  host: {
    type: 'text',
    autocomplete: 'off',
    '[attr.inputmode]': "decimal() ? 'decimal' : 'numeric'",
    '(input)': 'read()',
  },
})
export class NumberInput {
  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  readonly value = input<number | null>(null);
  readonly max = input(Infinity);
  readonly decimal = input(false, { transform: booleanAttribute });
  readonly valueChange = output<number | null>();

  constructor() {
    effect(() => {
      const value = this.value();
      // A number being typed, such as "1.", already says the value; rewriting it would eat the point.
      if (parse(this.element.value) !== value) {
        this.element.value = value === null ? '' : String(value);
      }
    });
  }

  protected read(): void {
    const [whole, ...rest] = this.element.value
      .replace(',', '.')
      .replace(/[^\d.]/g, '')
      .split('.');
    const text = this.decimal() && rest.length > 0 ? `${whole}.${rest.join('')}` : whole;
    const typed = parse(text);
    const value = typed === null ? null : Math.min(typed, this.max());
    // Left alone while it is a number being typed, such as "1.", so the cursor doesn't jump.
    const shown = value === typed ? text : String(value);
    if (this.element.value !== shown) {
      this.element.value = shown;
    }
    this.valueChange.emit(value);
  }
}

function parse(text: string): number | null {
  return /\d/.test(text) ? Number(text) : null;
}

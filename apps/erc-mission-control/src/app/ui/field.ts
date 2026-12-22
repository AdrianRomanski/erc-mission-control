import { Component, computed, input } from '@angular/core';

/**
 * One form field: the consumer's own `<label>` and control, then help and an error. Native elements,
 * so the control's `id`, `aria-invalid` and `data-testid` stay with the consumer, who points
 * `aria-describedby` at `describedBy()`.
 */
@Component({
  selector: 'div[appField]',
  exportAs: 'appField',
  template: `
    <ng-content />
    @if (help(); as help) {
      <small class="app-field__help" [id]="helpId()">{{ help }}</small>
    }
    @if (error(); as error) {
      <small class="app-field__error" [id]="errorId()" [attr.data-testid]="errorId()">{{
        error
      }}</small>
    }
  `,
  styleUrl: './field.scss',
  host: { class: 'app-field' },
})
export class Field {
  /** Unique on the page; prefixes the ids of the help and the error. */
  readonly name = input.required<string>();
  readonly help = input<string | null>(null);
  readonly error = input<string | null>(null);

  protected readonly helpId = computed(() => `${this.name()}-help`);
  protected readonly errorId = computed(() => `${this.name()}-hint`);

  /** For the control's `aria-describedby`; null when there is nothing to describe it. */
  readonly describedBy = computed(
    () =>
      [this.error() && this.errorId(), this.help() && this.helpId()].filter(Boolean).join(' ') ||
      null,
  );
}

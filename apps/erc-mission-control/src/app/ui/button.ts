import { Component, booleanAttribute, input } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet';

/**
 * The app's one button, for a native `<button>`, or an `<a>` that navigates. Native, so `type`, `disabled`, form submission
 * and `data-testid` stay on the element the consumer writes; this component never binds them.
 */
@Component({
  selector: 'button[appButton], a[appButton]',
  template: '<ng-content />',
  styleUrl: './button.scss',
  host: {
    class: 'app-button',
    '[class.app-button--primary]': "variant() === 'primary'",
    '[class.app-button--secondary]': "variant() === 'secondary'",
    '[class.app-button--quiet]': "variant() === 'quiet'",
    '[class.app-button--block]': 'block()',
  },
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');
  readonly block = input(false, { transform: booleanAttribute });
}

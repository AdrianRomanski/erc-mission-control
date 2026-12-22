import { TestBed } from '@angular/core/testing';
import { KitchenSink } from './kitchen-sink';

describe('KitchenSink', () => {
  async function render() {
    await TestBed.configureTestingModule({ imports: [KitchenSink] }).compileComponents();
    const fixture = TestBed.createComponent(KitchenSink);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it.each(['ks-buttons', 'ks-inputs', 'ks-form-error', 'ks-button-primary'])(
    'renders %s',
    async (testId) => {
      const el = await render();

      expect(el.querySelector(`[data-testid="${testId}"]`)).not.toBeNull();
    },
  );

  it('shows every button variant, default and disabled, and the loading label', async () => {
    const el = await render();

    const buttons = Array.from(
      el.querySelectorAll<HTMLButtonElement>('[data-testid="ks-buttons"] button'),
    );
    for (const variant of ['primary', 'secondary', 'quiet']) {
      const ofVariant = buttons.filter((b) => b.classList.contains(`app-button--${variant}`));
      expect(ofVariant.some((b) => !b.disabled)).toBe(true);
      expect(ofVariant.some((b) => b.disabled)).toBe(true);
    }
    expect(buttons.some((b) => b.textContent?.trim() === 'Signing in…')).toBe(true);
  });

  it('wires the invalid input to its hint', async () => {
    const el = await render();

    const invalid = el.querySelector<HTMLInputElement>('[aria-invalid="true"]')!;
    const hint = el.querySelector(`#${invalid.getAttribute('aria-describedby')}`);
    expect(hint?.textContent).toContain('Enter a valid email.');
    expect(hint?.closest('label')).toBeNull();
    expect(
      el.querySelector<HTMLInputElement>('[data-testid="ks-inputs"] input:disabled'),
    ).not.toBeNull();
  });
});

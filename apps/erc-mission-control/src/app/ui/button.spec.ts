import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Button, ButtonVariant } from './button';

@Component({
  imports: [Button, ReactiveFormsModule],
  template: `
    <button appButton type="button" [variant]="variant()" data-testid="variant">Go</button>
    <button appButton type="button" disabled data-testid="disabled">Off</button>
    <button appButton type="button" block data-testid="block">Wide</button>
    <a appButton href="/there" variant="secondary" data-testid="link">There</a>
    <form [formGroup]="form" (ngSubmit)="submitted = submitted + 1">
      <button appButton type="submit" data-testid="submit">Submit</button>
    </form>
  `,
})
class Host {
  readonly variant = signal<ButtonVariant>('primary');
  readonly form = new FormGroup({ name: new FormControl('') });
  submitted = 0;
}

describe('Button', () => {
  async function render() {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const byTestId = (id: string) => el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
    return { fixture, byTestId };
  }

  it.each<ButtonVariant>(['primary', 'secondary', 'quiet'])(
    'sets the host class for the %s variant',
    async (variant) => {
      const { fixture, byTestId } = await render();
      fixture.componentInstance.variant.set(variant);
      await fixture.whenStable();

      const button = byTestId('variant');
      expect(button.classList).toContain('app-button');
      expect(button.classList).toContain(`app-button--${variant}`);
      for (const other of ['primary', 'secondary', 'quiet'].filter((v) => v !== variant)) {
        expect(button.classList).not.toContain(`app-button--${other}`);
      }
    },
  );

  it('styles a link and keeps it a link', async () => {
    const { byTestId } = await render();

    expect(byTestId('link').classList).toContain('app-button--secondary');
    expect(byTestId('link').getAttribute('href')).toBe('/there');
  });

  it('defaults to the primary variant', async () => {
    const { byTestId } = await render();

    expect(byTestId('disabled').classList).toContain('app-button--primary');
  });

  it('sets the block class from a bare attribute', async () => {
    const { byTestId } = await render();

    expect(byTestId('block').classList).toContain('app-button--block');
    expect(byTestId('variant').classList).not.toContain('app-button--block');
  });

  it('keeps the native disabled attribute set by the consumer', async () => {
    const { byTestId } = await render();

    const button = byTestId('disabled');
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(button.disabled).toBe(true);
  });

  it('keeps type="submit" working inside a form', async () => {
    const { fixture, byTestId } = await render();

    byTestId('submit').click();
    await fixture.whenStable();

    expect(byTestId('submit').type).toBe('submit');
    expect(fixture.componentInstance.submitted).toBe(1);
  });
});

import { TestBed } from '@angular/core/testing';
import { Stepper } from './stepper';

describe('Stepper', () => {
  async function render(value: number | null, inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Stepper);
    const all = { value, label: 'Find probes', inputId: 'probes', max: 3, ...inputs };
    Object.entries(all).forEach(([name, input]) => fixture.componentRef.setInput(name, input));
    const changed = vi.fn<(value: number | null) => void>();
    fixture.componentInstance.valueChange.subscribe(changed);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const [less, more] = [...el.querySelectorAll('button')];
    return { less, more, input: el.querySelector('input')!, changed };
  }

  it('steps within 0 and the maximum', async () => {
    const middle = await render(1);
    middle.less.click();
    middle.more.click();
    expect(middle.changed.mock.calls).toEqual([[0], [2]]);
    expect((await render(0)).less.disabled).toBe(true);
    expect((await render(3)).more.disabled).toBe(true);
  });

  it('enters 0 with one tap while nothing is entered', async () => {
    const { less, input, changed } = await render(null);
    expect(input.value).toBe('');
    less.click();
    expect(changed).toHaveBeenCalledWith(0);
  });

  it('names every control, and passes on the error', async () => {
    const { less, more, input } = await render(1, { invalid: true, describedBy: 'hint' });
    expect(less.getAttribute('aria-label')).toBe('One less: Find probes');
    expect(more.getAttribute('aria-label')).toBe('One more: Find probes');
    expect(input.getAttribute('aria-label')).toBe('Find probes');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('hint');
  });

  it('can be disabled', async () => {
    const { less, more, input } = await render(1, { disabled: true });
    expect([less.disabled, more.disabled, input.disabled]).toEqual([true, true, true]);
  });
});

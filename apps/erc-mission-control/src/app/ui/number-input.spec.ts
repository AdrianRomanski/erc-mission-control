import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NumberInput } from './number-input';

@Component({
  imports: [NumberInput],
  template: `<input
    appNumberInput
    [value]="value()"
    [max]="max()"
    [decimal]="decimal()"
    (valueChange)="value.set($event)"
  />`,
})
class Host {
  readonly value = signal<number | null>(null);
  readonly max = signal(Infinity);
  readonly decimal = signal(false);
}

describe('NumberInput', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      return [fixture.componentInstance.value(), input.value];
    };
    return { host: fixture.componentInstance, fixture, input, type };
  }

  it('reads whole numbers and drops everything else', async () => {
    const { input, type } = await render();
    expect(input.inputMode ?? input.getAttribute('inputmode')).toBe('numeric');
    expect(await type('12')).toEqual([12, '12']);
    expect(await type('12a')).toEqual([12, '12']);
    expect(await type('-3')).toEqual([3, '3']);
    expect(await type('')).toEqual([null, '']);
    expect(await type('x')).toEqual([null, '']);
  });

  it('reads decimals with a point or a comma, and leaves a half-typed one alone', async () => {
    const { host, fixture, type } = await render();
    host.decimal.set(true);
    await fixture.whenStable();
    expect(await type('1.')).toEqual([1, '1.']);
    expect(await type('1,5')).toEqual([1.5, '1.5']);
    expect(await type('1.')).toEqual([1, '1.']);
    expect(await type('.')).toEqual([null, '.']);
  });

  it('stops at the maximum', async () => {
    const { host, fixture, type } = await render();
    host.max.set(59);
    await fixture.whenStable();
    expect(await type('75')).toEqual([59, '59']);
  });

  it('shows a value set from outside', async () => {
    const { host, fixture, input } = await render();
    host.value.set(4);
    await fixture.whenStable();
    expect(input.value).toBe('4');
  });
});

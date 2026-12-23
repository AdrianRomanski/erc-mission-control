import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Field } from './field';

@Component({
  imports: [Field],
  template: `
    <div appField #field="appField" name="team" [help]="help()" [error]="error()">
      <label for="team-input">Team</label>
      <input id="team-input" [attr.aria-describedby]="field.describedBy()" />
    </div>
  `,
})
class Host {
  readonly help = signal<string | null>(null);
  readonly error = signal<string | null>(null);
}

describe('Field', () => {
  async function render(help: string | null, error: string | null) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.help.set(help);
    fixture.componentInstance.error.set(error);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const ids = el.querySelector('input')!.getAttribute('aria-describedby');
    return { el, ids, described: ids?.split(' ').map((id) => el.querySelector(`#${id}`)) };
  }

  it('describes the control with nothing when there is no help or error', async () => {
    const { el, ids } = await render(null, null);
    expect(ids).toBeNull();
    expect(el.querySelector('small')).toBeNull();
  });

  it('describes the control with the error first, then the help', async () => {
    const { described } = await render('Shown to judges.', 'Team name is empty');
    expect(described?.map((d) => d?.textContent?.trim())).toEqual([
      'Team name is empty',
      'Shown to judges.',
    ]);
  });
});

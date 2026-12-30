import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  InviteJudge,
  InvitedJudge,
  JudgeAccount,
  JudgePassword,
  ResetJudgeAccess,
  UpdateJudge,
  UpdatedJudge,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import type { PasswordLinkResult } from '../auth/password-link';
import { CONFIRM } from '../ui/confirm';
import { JudgesGateway, type JudgesOverview } from './judges-gateway';
import { JudgesPage } from './judges-page';

function account(uid: string, fields: Partial<JudgeAccount> = {}): JudgeAccount {
  return {
    uid,
    email: `${uid}@example.test`,
    name: uid,
    role: 'judge',
    tasks: [],
    lastSignInAt: null,
    ...fields,
  };
}

const HANNA = account('hanna', { role: 'headJudge' });
const JO = account('jo', { tasks: ['probing', 'old-task'] });
const NORA = account('nora', { role: null });

describe('JudgesPage', () => {
  const gateway = {
    load: vi.fn<() => Promise<JudgesOverview>>(),
    invite: vi.fn<(request: InviteJudge) => Promise<InvitedJudge>>(),
    update: vi.fn<(request: UpdateJudge) => Promise<UpdatedJudge>>(),
    reset: vi.fn<(request: ResetJudgeAccess) => Promise<JudgePassword>>(),
    sendPasswordLink: vi.fn<(email: string) => Promise<PasswordLinkResult>>(),
  };
  const confirm = vi.fn<(message: string) => boolean>();
  const user = signal({ uid: 'hanna' });

  async function render() {
    const fixture = TestBed.createComponent(JudgesPage);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const get = <T extends HTMLElement = HTMLElement>(id: string) =>
      el.querySelector<T>(`[data-testid="${id}"]`);
    const click = async (target: HTMLElement | null | undefined) => {
      target!.click();
      await fixture.whenStable();
    };
    const fill = (id: string, value: string) => {
      const input = get<HTMLInputElement>(id)!;
      input.value = value;
      input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
    };
    const button = (judge: string, text: string) =>
      [...get(`judge-${judge}@example.test`)!.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === text,
      );
    return { fixture, el, get, click, fill, button };
  }

  async function renderInvite(fields: { password?: boolean } = {}) {
    const page = await render();
    await page.click(page.get('judges-invite'));
    page.fill('judge-email', ' New@Example.test ');
    page.fill('judge-name', 'New Judge');
    page.fill('judge-role', 'judge');
    await page.fixture.whenStable();
    if (fields.password) {
      await page.click(page.get('judge-access-password'));
    }
    return page;
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    confirm.mockReturnValue(true);
    gateway.load.mockResolvedValue({
      judges: [JO, NORA, HANNA],
      tasks: [
        { id: 'probing', name: 'Probing' },
        { id: 'traverse', name: 'Traverse' },
      ],
    });
    TestBed.configureTestingModule({
      imports: [JudgesPage],
      providers: [
        provideRouter([]),
        { provide: JudgesGateway, useValue: gateway },
        { provide: AuthSession, useValue: { user } },
        { provide: CONFIRM, useValue: confirm },
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('lists judges with role and tasks, and those without access apart', async () => {
    const { get } = await render();

    const jo = get('judge-jo@example.test')!.textContent!;
    expect(jo).toContain('Judge: Probing, old-task');
    expect(jo).toContain('Never signed in');
    expect(get('judges-inactive')!.textContent).toContain('nora@example.test');
    expect(get('judges-inactive')!.textContent).not.toContain('jo@example.test');
  });

  it('invites by email: creates the account, then sends the link', async () => {
    gateway.invite.mockResolvedValue({ judge: account('new'), password: null });
    gateway.sendPasswordLink.mockResolvedValue('sent');
    const { get, click, el } = await renderInvite();
    await click(el.querySelector<HTMLInputElement>('[data-testid="judge-tasks"] input'));
    await click(get('judge-save'));

    expect(gateway.invite).toHaveBeenCalledExactlyOnceWith({
      email: 'new@example.test',
      name: 'New Judge',
      role: 'judge',
      tasks: ['probing'],
      access: 'link',
    });
    expect(gateway.sendPasswordLink).toHaveBeenCalledExactlyOnceWith('new@example.test');
    expect(get('judges-notice')!.textContent).toContain('on its way to new@example.test');
    expect(document.activeElement).toBe(get('judges-notice'));
    expect(get('judge-new@example.test')).not.toBeNull();
  });

  it('says that the judge has access when only the email failed', async () => {
    gateway.invite.mockResolvedValue({ judge: account('new'), password: null });
    gateway.sendPasswordLink.mockResolvedValue('tooManyAttempts');
    const { get, click } = await renderInvite();
    await click(get('judge-save'));

    expect(get('judges-notice')!.getAttribute('role')).toBe('alert');
    expect(get('judges-notice')!.textContent).toContain("has access, but the email wasn't sent");
  });

  it('shows a password without sending an email, until it is dismissed', async () => {
    gateway.invite.mockResolvedValue({ judge: account('new'), password: 'aaaa-bbbb-cccc' });
    const { get, click } = await renderInvite({ password: true });
    await click(get('judge-save'));

    expect(gateway.sendPasswordLink).not.toHaveBeenCalled();
    expect(get('judges-password-value')!.textContent).toBe('aaaa-bbbb-cccc');
    expect(document.activeElement?.id).toBe('judges-password');

    await click(get('judges-password-done'));
    expect(get('judges-password')).toBeNull();
    expect(document.activeElement).toBe(get('judges-invite'));
  });

  it('checks the form before asking the server', async () => {
    const { get, click, el } = await render();
    await click(get('judges-invite'));
    await click(get('judge-save'));

    expect(gateway.invite).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Enter a valid email.');
    expect(el.textContent).toContain('Enter a name.');
    expect(el.textContent).toContain('Choose a role.');
  });

  it('keeps the form and what was typed when the email already has access', async () => {
    gateway.invite.mockRejectedValue(
      Object.assign(new Error(), { code: 'functions/already-exists' }),
    );
    const { get, click } = await renderInvite();
    await click(get('judge-save'));

    expect(get<HTMLInputElement>('judge-name')!.value).toBe('New Judge');
    expect(get('judge-form')!.textContent).toContain('already in the list');
    expect(document.activeElement).toBe(get('judge-email'));
    expect(gateway.load).toHaveBeenCalledTimes(2);
  });

  it('keeps what was changed in the form when the token of the head judge is refreshed', async () => {
    const { fixture, get, click, fill, button } = await render();
    await click(button('jo', 'Change'));
    fill('judge-role', 'none');
    user.set({ uid: 'hanna' });
    await fixture.whenStable();

    expect(get<HTMLSelectElement>('judge-role')!.value).toBe('none');
  });

  it('lists an account without a name by its email, and does not store that as the name', async () => {
    gateway.load.mockResolvedValue({ judges: [{ ...JO, name: '' }], tasks: [] });
    const { get, click, button } = await render();
    expect(get('judge-jo@example.test')!.querySelector('h2')!.textContent).toBe('jo@example.test');

    await click(button('jo', 'Change'));
    expect(get<HTMLInputElement>('judge-name')!.value).toBe('');
  });

  it('allows nothing else while a password is shown', async () => {
    gateway.reset.mockResolvedValue({ password: 'aaaa-bbbb-cccc' });
    const { get, click, button } = await render();
    await click(button('jo', 'Reset access'));

    expect(button('jo', 'Email a link')!.disabled).toBe(true);
    expect(get<HTMLButtonElement>('judges-invite')!.disabled).toBe(true);
    await click(get('judges-password-done'));
    expect(button('jo', 'Email a link')!.disabled).toBe(false);
  });

  it.each(['functions/internal', 'functions/deadline-exceeded', 'functions/unavailable'])(
    'does not guess the result after %s, and loads the list again',
    async (code) => {
      gateway.reset.mockRejectedValue(Object.assign(new Error(), { code }));
      const { get, click, button } = await render();
      await click(button('jo', 'Reset access'));

      expect(get('judges-notice')!.textContent).toContain("isn't known whether that worked");
      expect(gateway.load).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps a task that the current competition does not have', async () => {
    gateway.update.mockResolvedValue({ judge: JO });
    const { get, click, button } = await render();
    await click(button('jo', 'Change'));
    await click(get('judge-save'));

    expect(gateway.update).toHaveBeenCalledExactlyOnceWith({
      uid: 'jo',
      name: 'jo',
      role: 'judge',
      tasks: ['probing', 'old-task'],
    });
  });

  it('takes access away only after a confirmation', async () => {
    gateway.update.mockResolvedValue({ judge: { ...JO, role: null, tasks: [] } });
    const { fixture, get, click, fill, button } = await render();
    await click(button('jo', 'Change'));
    fill('judge-role', 'none');
    await fixture.whenStable();

    confirm.mockReturnValueOnce(false);
    await click(get('judge-save'));
    expect(gateway.update).not.toHaveBeenCalled();

    await click(get('judge-save'));
    expect(gateway.update.mock.calls[0][0].role).toBeNull();
    expect(get('judges-inactive')!.textContent).toContain('jo@example.test');
  });

  it('resets access only after a confirmation, and shows the new password', async () => {
    gateway.reset.mockResolvedValue({ password: 'aaaa-bbbb-cccc' });
    const { get, click, button } = await render();

    confirm.mockReturnValueOnce(false);
    await click(button('jo', 'Reset access'));
    expect(gateway.reset).not.toHaveBeenCalled();

    await click(button('jo', 'Reset access'));
    expect(gateway.reset).toHaveBeenCalledExactlyOnceWith({ uid: 'jo' });
    expect(get('judges-password')!.textContent).toContain('aaaa-bbbb-cccc');
  });

  it("offers no reset and no role change on the head judge's own account", async () => {
    const { get, click, button } = await render();

    expect(button('hanna', 'Reset access')).toBeUndefined();
    await click(button('hanna', 'Change'));
    expect(get<HTMLSelectElement>('judge-role')!.disabled).toBe(true);
  });

  it('invites a judge without access again, with the same email', async () => {
    gateway.invite.mockResolvedValue({
      judge: { ...NORA, role: 'judge' },
      password: 'aaaa-bbbb-cccc',
    });
    const { fixture, get, click, fill, button } = await render();
    await click(button('nora', 'Invite again'));
    expect(get<HTMLInputElement>('judge-email')!.readOnly).toBe(true);
    fill('judge-role', 'judge');
    await fixture.whenStable();
    await click(get('judge-save'));

    expect(gateway.invite.mock.calls[0][0].email).toBe('nora@example.test');
    expect(get('judges-inactive')).toBeNull();
  });

  it('gives the focus back when the form is cancelled', async () => {
    const { get, click, button } = await render();
    await click(button('jo', 'Change'));
    expect(document.activeElement).toBe(get('judge-name'));
    await click(get('judge-cancel'));

    expect(document.activeElement).toBe(button('jo', 'Change'));
  });

  it('says when the list cannot be loaded, and tries again', async () => {
    gateway.load.mockRejectedValueOnce(new Error('offline'));
    const { get, click } = await render();
    expect(get('judges-error')).not.toBeNull();

    await click(get('judges-error')!.querySelector('button'));
    expect(get('judges-error')).toBeNull();
    expect(get('judge-jo@example.test')).not.toBeNull();
  });
});

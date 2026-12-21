import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthSession, SignInResult } from '../auth/auth-session';
import { Login } from './login';

describe('Login', () => {
  const signIn = vi.fn<(email: string, password: string) => Promise<SignInResult>>();
  const signInWithGoogle = vi.fn<() => Promise<SignInResult>>();
  let navigate: ReturnType<typeof vi.spyOn>;

  async function render() {
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  function fill(el: HTMLElement, testId: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(async () => {
    signIn.mockReset();
    signInWithGoogle.mockReset();
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        { provide: AuthSession, useValue: { signIn, signInWithGoogle } },
      ],
    }).compileComponents();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  it('does not submit an empty form', async () => {
    const { el } = await render();

    el.querySelector<HTMLButtonElement>('[data-testid="login-submit"]')!.click();

    expect(signIn).not.toHaveBeenCalled();
  });

  it('signs in and navigates home on success', async () => {
    signIn.mockResolvedValue('ok');
    const { fixture, el } = await render();
    fill(el, 'login-email', ' judge@example.com ');
    fill(el, 'login-password', 'secret');

    el.querySelector<HTMLButtonElement>('[data-testid="login-submit"]')!.click();
    await fixture.whenStable();

    expect(signIn).toHaveBeenCalledWith('judge@example.com', 'secret');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('disables the submit button while signing in', async () => {
    let finish!: (result: SignInResult) => void;
    signIn.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { fixture, el } = await render();
    fill(el, 'login-email', 'judge@example.com');
    fill(el, 'login-password', 'secret');
    const submit = el.querySelector<HTMLButtonElement>('[data-testid="login-submit"]')!;

    submit.click();
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);

    finish('ok');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(submit.disabled).toBe(false);
    });
  });

  describe('Sign in with Google', () => {
    function googleButton(el: HTMLElement): HTMLButtonElement {
      return el.querySelector<HTMLButtonElement>('[data-testid="login-google"]')!;
    }

    it('signs in with Google and navigates home on success', async () => {
      signInWithGoogle.mockResolvedValue('ok');
      const { fixture, el } = await render();

      expect(googleButton(el).textContent?.trim()).toBe('Sign in with Google');
      googleButton(el).click();
      await fixture.whenStable();

      expect(signInWithGoogle).toHaveBeenCalled();
      expect(signIn).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith('/');
    });

    it('disables both buttons while a Google sign-in is pending', async () => {
      let finish!: (result: SignInResult) => void;
      signInWithGoogle.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const { fixture, el } = await render();
      const submit = el.querySelector<HTMLButtonElement>('[data-testid="login-submit"]')!;

      googleButton(el).click();
      fixture.detectChanges();
      expect(googleButton(el).disabled).toBe(true);
      expect(submit.disabled).toBe(true);

      finish('cancelled');
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(googleButton(el).disabled).toBe(false);
      });
      expect(submit.disabled).toBe(false);
    });

    it('disables the Google button while an email sign-in is pending', async () => {
      signIn.mockReturnValue(new Promise(() => undefined));
      const { fixture, el } = await render();
      fill(el, 'login-email', 'judge@example.com');
      fill(el, 'login-password', 'secret');

      el.querySelector<HTMLButtonElement>('[data-testid="login-submit"]')!.click();
      fixture.detectChanges();

      expect(googleButton(el).disabled).toBe(true);
    });

    it.each([
      ['notInvited', "This Google account isn't invited. Ask the head judge to add your email."],
      ['popupBlocked', 'Allow pop-ups for this site and try again.'],
      ['offline', 'You are offline. Connect to the internet to sign in.'],
      ['tooManyAttempts', 'Too many attempts. Wait a moment and try again.'],
      ['unknown', 'Sign-in failed. Try again.'],
    ] as const)('shows the %s error', async (result, message) => {
      signInWithGoogle.mockResolvedValue(result);
      const { fixture, el } = await render();

      googleButton(el).click();
      await fixture.whenStable();

      expect(el.querySelector('[data-testid="login-error"]')?.textContent?.trim()).toBe(message);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('shows no message when the popup is cancelled, and clears an earlier one', async () => {
      signInWithGoogle.mockResolvedValueOnce('popupBlocked').mockResolvedValueOnce('cancelled');
      const { fixture, el } = await render();

      googleButton(el).click();
      await fixture.whenStable();
      expect(el.querySelector('[data-testid="login-error"]')).not.toBeNull();

      googleButton(el).click();
      await fixture.whenStable();

      expect(el.querySelector('[data-testid="login-error"]')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['invalidCredentials', 'Incorrect email or password.'],
    ['offline', 'You are offline. Connect to the internet to sign in.'],
    ['tooManyAttempts', 'Too many attempts. Wait a moment and try again.'],
    ['unknown', 'Sign-in failed. Try again.'],
  ] as const)('shows the %s error', async (result, message) => {
    signIn.mockResolvedValue(result);
    const { fixture, el } = await render();
    fill(el, 'login-email', 'judge@example.com');
    fill(el, 'login-password', 'wrong');

    el.querySelector<HTMLButtonElement>('[data-testid="login-submit"]')!.click();
    await fixture.whenStable();

    expect(el.querySelector('[data-testid="login-error"]')?.textContent?.trim()).toBe(message);
    expect(navigate).not.toHaveBeenCalled();
  });
});

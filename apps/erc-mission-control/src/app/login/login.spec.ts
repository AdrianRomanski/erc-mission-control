import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthSession, SignInResult } from '../auth/auth-session';
import { Login } from './login';

describe('Login', () => {
  const signIn = vi.fn<(email: string, password: string) => Promise<SignInResult>>();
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
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), { provide: AuthSession, useValue: { signIn } }],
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

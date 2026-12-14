import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthSession } from './auth-session';
import { CONFIRM, SIGN_OUT_CONFIRMATION, injectSignOut } from './sign-out';

describe('injectSignOut', () => {
  const confirm = vi.fn<(message: string) => boolean>();
  const signOut = vi.fn<() => Promise<void>>(async () => undefined);
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    confirm.mockReset();
    signOut.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CONFIRM, useValue: confirm },
        { provide: AuthSession, useValue: { signOut } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  it('asks a question that holds for password and Google judges', () => {
    expect(SIGN_OUT_CONFIRMATION).toBe("Sign out of this device? You'll need to sign in again.");
  });

  it('does nothing when the confirm dialog is cancelled', async () => {
    confirm.mockReturnValue(false);
    const action = TestBed.runInInjectionContext(() => injectSignOut());

    await action();

    expect(confirm).toHaveBeenCalledWith(SIGN_OUT_CONFIRMATION);
    expect(signOut).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('signs out and goes to /login once confirmed', async () => {
    confirm.mockReturnValue(true);
    const action = TestBed.runInInjectionContext(() => injectSignOut());

    await action();

    expect(signOut).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('uses the native confirm dialog by default', () => {
    TestBed.resetTestingModule();
    const nativeConfirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    expect(TestBed.inject(CONFIRM)('Sure?')).toBe(true);
    expect(nativeConfirm).toHaveBeenCalledWith('Sure?');
    nativeConfirm.mockRestore();
  });
});

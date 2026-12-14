import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthSession, AuthStatus, SessionUser } from '../auth/auth-session';
import { CONFIRM } from '../auth/sign-out';
import { NoAccess } from './no-access';

describe('NoAccess', () => {
  const status = signal<AuthStatus>('signedIn');
  const user = signal<SessionUser | null>(null);
  let navigate: ReturnType<typeof vi.spyOn>;

  async function render() {
    const fixture = TestBed.createComponent(NoAccess);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(async () => {
    status.set('signedIn');
    user.set({ uid: 'u1', email: 'nobody@example.com', displayName: null, role: null });
    await TestBed.configureTestingModule({
      imports: [NoAccess],
      providers: [
        provideRouter([]),
        { provide: AuthSession, useValue: { status, user, signOut: vi.fn<() => Promise<void>>() } },
        { provide: CONFIRM, useValue: () => false },
      ],
    }).compileComponents();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  it('tells a role-less user to contact the head judge', async () => {
    const { el } = await render();

    expect(el.querySelector('[data-testid="no-access"]')?.textContent).toContain(
      'No role assigned — contact the head judge',
    );
    expect(el.querySelector('[data-testid="sign-out"]')).not.toBeNull();
  });

  it('asks to connect once when the role needs a connection, then returns home', async () => {
    status.set('needsConnection');
    const { fixture, el } = await render();

    expect(el.querySelector('[data-testid="no-access"]')?.textContent).toContain(
      'Connect to the internet once to finish signing in',
    );
    expect(navigate).not.toHaveBeenCalled();

    user.set({ uid: 'u1', email: 'nobody@example.com', displayName: null, role: 'judge' });
    status.set('signedIn');
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith('/');
  });
});

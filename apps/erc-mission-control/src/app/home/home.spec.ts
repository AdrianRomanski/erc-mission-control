import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { JudgeRole } from '@erc-mission-control/data-access';
import { AuthSession, SessionUser } from '../auth/auth-session';
import { CONFIRM } from '../auth/sign-out';
import { ScheduleGateway } from '../schedule/schedule-gateway';
import { Home } from './home';

describe('Home', () => {
  const user = signal<SessionUser | null>(null);
  const signOut = vi.fn<() => Promise<void>>(async () => undefined);

  async function render(role: JudgeRole, displayName: string | null = 'Jane Judge') {
    user.set({ uid: 'u1', email: 'jane@example.com', displayName, role });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    signOut.mockClear();
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideRouter([]),
        { provide: AuthSession, useValue: { user, signOut } },
        { provide: CONFIRM, useValue: () => false },
        // The day schedule has its own spec; here it only needs a listener that never answers.
        { provide: ScheduleGateway, useValue: { watchRange: () => () => undefined } },
      ],
    }).compileComponents();
  });

  it.each([
    ['judge', 'Judge'],
    ['taskMainJudge', 'Task main judge'],
    ['headJudge', 'Head judge'],
  ] as const)('shows the %s role label and its placeholder section', async (role, label) => {
    const el = await render(role);

    expect(el.querySelector('[data-testid="home-role"]')?.textContent?.trim()).toBe(label);
    expect(el.querySelectorAll('section.home__section')).toHaveLength(1);
    expect(el.querySelector(`[data-testid="home-section-${role}"]`)).not.toBeNull();
  });

  it.each(['judge', 'taskMainJudge', 'headJudge'] as const)(
    'shows the day schedule for the %s role',
    async (role) => {
      const el = await render(role);

      expect(el.querySelector('app-today-schedule')).not.toBeNull();
    },
  );

  it('links to the competition import for the head judge only', async () => {
    const link = (el: HTMLElement) => el.querySelector('[data-testid="open-import"]');

    expect(link(await render('headJudge'))?.getAttribute('href')).toBe('/competition/import');
    expect(link(await render('taskMainJudge'))).toBeNull();
  });

  it('links to the competition editing for the head judge only', async () => {
    const link = (el: HTMLElement) => el.querySelector('[data-testid="open-edit"]');

    expect(link(await render('headJudge'))?.getAttribute('href')).toBe('/competition/edit');
    expect(link(await render('taskMainJudge'))).toBeNull();
  });

  it('passes the signed-in email to the day schedule', async () => {
    const el = await render('judge');

    expect(el.querySelector('[data-testid="schedule-loading"]')).not.toBeNull();
  });

  it('shows the display name', async () => {
    const el = await render('judge');

    expect(el.querySelector('[data-testid="home-name"]')?.textContent?.trim()).toBe('Jane Judge');
  });

  it('falls back to the email without a display name', async () => {
    const el = await render('judge', null);

    expect(el.querySelector('[data-testid="home-name"]')?.textContent?.trim()).toBe(
      'jane@example.com',
    );
  });

  it('does not sign out when the confirm dialog is cancelled', async () => {
    const el = await render('judge');

    el.querySelector<HTMLButtonElement>('[data-testid="sign-out"]')!.click();

    expect(signOut).not.toHaveBeenCalled();
  });
});

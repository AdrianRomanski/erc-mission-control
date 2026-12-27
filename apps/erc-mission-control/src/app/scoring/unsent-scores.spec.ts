import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { type LocalScore, LocalScores } from './local-scores';
import { ScoreGateway } from './score-gateway';
import { UnsentScores } from './unsent-scores';

const DRAFT: LocalScore = {
  uid: 'u1',
  editionId: 'e1',
  run: {
    id: 'r1',
    taskId: 'probing',
    taskName: 'Probing',
    teamId: 'T01',
    teamName: 'Rover Team Alpha',
    startsAt: '2026-06-15T09:00:00.000Z',
  },
  judgeName: 'Jo Judge',
  rules: { version: 1, timeDeductions: [], items: [] },
  entries: { seconds: null, items: [] },
  changed: true,
  basedOn: null,
  submission: null,
};

describe('UnsentScores', () => {
  async function render() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthSession,
          useValue: { user: signal({ uid: 'u1', email: 'jo@example.test', role: 'judge' }) },
        },
        { provide: ScoreGateway, useValue: { watchScore: () => () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(UnsentScores);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('shows nothing when the jury has everything', async () => {
    const { el } = await render();
    expect(el.textContent?.trim()).toBe('');
  });

  it("lists this judge's scores that the jury does not have", async () => {
    const { fixture, el } = await render();
    TestBed.inject(LocalScores).save(DRAFT);
    TestBed.inject(LocalScores).save({ ...DRAFT, uid: 'u2' });
    await fixture.whenStable();
    expect(el.querySelectorAll('li')).toHaveLength(1);
    expect(el.textContent).toContain('Rover Team Alpha');
    expect(el.querySelector('[data-testid="unsent-storage"]')).toBeNull();
  });

  it('warns when the device could not store them', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const { fixture, el } = await render();
    TestBed.inject(LocalScores).save(DRAFT);
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="unsent-storage"]')).not.toBeNull();
  });
});

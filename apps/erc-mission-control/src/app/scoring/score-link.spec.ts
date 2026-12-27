import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { type RemoteScore, ScoreGateway } from './score-gateway';
import { ScoreLink } from './score-link';

describe('ScoreLink', () => {
  async function render(stored: Partial<RemoteScore>) {
    localStorage.clear();
    const watchScore = (_: unknown, next: (score: RemoteScore) => void) => {
      next({ score: null, pending: false, fromCache: false, ...stored });
      return () => undefined;
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthSession, useValue: { user: signal({ uid: 'u1' }) } },
        { provide: ScoreGateway, useValue: { watchScore } },
      ],
    });
    const fixture = TestBed.createComponent(ScoreLink);
    const inputs = { editionId: 'e1', runId: 'day~probing~T01', team: 'Alpha' };
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { link: el.querySelector('a')!, status: el.querySelector('span')?.textContent };
  }

  it('offers to score a run without a score', async () => {
    const { link, status } = await render({});
    expect(link.getAttribute('href')).toBe('/score/e1/day~probing~T01');
    expect(link.textContent).toBe('Score this run');
    expect(link.getAttribute('aria-label')).toBe('Score this run: Alpha');
    expect(status).toBeUndefined();
  });

  it('says where a given score is', async () => {
    const score = { submissionId: 's' } as RemoteScore['score'];
    expect(await render({ score })).toMatchObject({ status: 'Sent to the jury' });
    TestBed.resetTestingModule();
    const waiting = await render({ score, pending: true });
    expect(waiting.status).toBe('Waiting to sync');
    expect(waiting.link.textContent).toBe('Open score');
  });
});

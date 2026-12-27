import type { Mock } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type { ScheduleSlot } from '@erc-mission-control/data-access';
import { Clock } from './clock';
import { provideRouter } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { ScoreGateway } from '../scoring/score-gateway';
import { ScheduleGateway, type ScheduleSnapshot } from './schedule-gateway';
import { OFFLINE_NOTE_DELAY_MS, TodaySchedule } from './today-schedule';

const JO = { email: 'jo.judge@example.test', name: 'Jo Judge' };
const TOM = { email: 'tom.taskmain@example.test', name: 'Tom Taskmain' };
const ANA = { email: 'ana.other@example.test', name: 'Ana Other' };

function at(time: string, day = 10): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(2027, 8, day, hours, minutes);
}

function slot(id: string, start: string, end: string, judges = [JO, TOM]): ScheduleSlot {
  return {
    id,
    startsAt: at(start),
    endsAt: at(end),
    taskName: 'Probing',
    teamName: `Team ${id}`,
    teamOrigin: `Origin ${id}`,
    judges,
  };
}

/** Fake listener: records each subscription and lets the test push snapshots or errors. */
class FakeGateway {
  readonly calls: {
    start: Date;
    end: Date;
    next: (snapshot: ScheduleSnapshot) => void;
    error: (code: string) => void;
    unsubscribe: Mock<() => void>;
  }[] = [];

  watchRange(
    start: Date,
    end: Date,
    next: (snapshot: ScheduleSnapshot) => void,
    error: (code: string) => void,
  ): () => void {
    const unsubscribe = vi.fn<() => void>();
    this.calls.push({ start, end, next, error, unsubscribe });
    return unsubscribe;
  }

  get last() {
    return this.calls[this.calls.length - 1];
  }
}

describe('TodaySchedule', () => {
  let gateway: FakeGateway;
  const now = signal(at('08:48'));
  // The test drives `now` itself; refresh only records that the view asked for fresh time.
  const refresh = vi.fn<() => void>();
  let fixture: ComponentFixture<TodaySchedule>;
  let el: HTMLElement;

  const text = (testId: string) =>
    el.querySelector(`[data-testid="${testId}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

  async function render(email = JO.email) {
    fixture = TestBed.createComponent(TodaySchedule);
    fixture.componentRef.setInput('email', email);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  async function push(slots: ScheduleSlot[], fromCache = false) {
    gateway.last.next({ slots, editionId: null, fromCache });
    await fixture.whenStable();
  }

  beforeEach(async () => {
    gateway = new FakeGateway();
    now.set(at('08:48'));
    refresh.mockClear();
    await TestBed.configureTestingModule({
      imports: [TodaySchedule],
      providers: [
        provideRouter([]),
        { provide: AuthSession, useValue: { user: () => null } },
        { provide: ScoreGateway, useValue: {} },
        { provide: ScheduleGateway, useValue: gateway },
        { provide: Clock, useValue: { now, refresh } },
      ],
    }).compileComponents();
  });

  it('listens to the local day and shows loading until the first snapshot', async () => {
    await render();

    expect(gateway.calls).toHaveLength(1);
    expect(gateway.last.start).toEqual(new Date(2027, 8, 10));
    expect(gateway.last.end).toEqual(new Date(2027, 8, 11));
    expect(text('schedule-loading')).toBe("Loading today's schedule…");
  });

  it('shows the next team with name, origin, countdown, task and the other judge', async () => {
    await render();
    await push([slot('a', '09:00', '09:30'), slot('b', '10:00', '10:30')]);

    expect(text('next-team-countdown')).toBe('Starts in 12 min');
    expect(text('next-team-name')).toBe('Team a');
    expect(text('next-team-origin')).toBe('Origin a');
    expect(text('next-team-task')).toBe('Probing');
    expect(text('next-team-other-judge')).toBe('Tom Taskmain');
  });

  it('counts down as the clock moves, and shows a run in progress until it ends', async () => {
    await render();
    await push([slot('a', '09:00', '09:30'), slot('b', '10:00', '10:30')]);

    now.set(at('08:59'));
    await fixture.whenStable();
    expect(text('next-team-countdown')).toBe('Starts in 1 min');

    now.set(at('09:10'));
    await fixture.whenStable();
    expect(text('next-team-countdown')).toBe('In progress, until 09:30');

    now.set(at('09:30'));
    await fixture.whenStable();
    expect(text('next-team-name')).toBe('Team b');
    expect(text('next-team-countdown')).toBe('Starts in 30 min');
  });

  it('follows a slipped slot from a new snapshot without resubscribing', async () => {
    await render();
    await push([slot('a', '09:00', '09:30')]);

    await push([slot('a', '09:20', '09:50')]);

    expect(text('next-team-countdown')).toBe('Starts in 32 min');
    expect(gateway.calls).toHaveLength(1);
  });

  it('lists every run of the day with its judges, marking the judge own runs', async () => {
    await render();
    await push([
      slot('a', '09:00', '09:30'),
      slot('x', '09:30', '10:00', [ANA, TOM]),
      slot('solo', '10:00', '10:30', [JO]),
    ]);

    const rows = [...el.querySelectorAll('[data-testid="schedule-slot"]')];
    expect(rows).toHaveLength(3);
    expect(
      rows.map((r) => r.querySelector('[data-testid="schedule-slot-judges"]')?.textContent),
    ).toEqual(['You and Tom Taskmain', 'Ana Other and Tom Taskmain', 'You']);
    expect(rows.map((r) => r.classList.contains('today__slot--mine'))).toEqual([true, false, true]);
    expect(rows[0].textContent).toContain('09:00–09:30');
  });

  it('says in words which runs are finished or in progress', async () => {
    now.set(at('10:10'));
    await render();
    await push([
      slot('a', '09:00', '09:30'),
      slot('b', '10:00', '10:30', [ANA, TOM]),
      slot('c', '11:00', '11:30'),
    ]);

    const rows = [...el.querySelectorAll('[data-testid="schedule-slot"]')];
    expect(
      rows.map((r) => r.querySelector('[data-testid="schedule-slot-status"]')?.textContent?.trim()),
    ).toEqual(['Finished', 'In progress', undefined]);
  });

  it('marks ended runs', async () => {
    now.set(at('09:45'));
    await render();
    await push([slot('a', '09:00', '09:30'), slot('b', '10:00', '10:30')]);

    const rows = [...el.querySelectorAll('[data-testid="schedule-slot"]')];
    expect(rows.map((r) => r.classList.contains('today__slot--ended'))).toEqual([true, false]);
  });

  it('says when the judge has no runs today, and when their runs are over', async () => {
    await render(ANA.email);
    await push([slot('a', '09:00', '09:30')]);
    expect(text('next-team-none')).toBe('You have no runs today.');

    now.set(at('09:30'));
    await render();
    await push([slot('a', '09:00', '09:30')]);
    expect(text('next-team-none')).toBe('You have no more runs today.');
  });

  it('shows an empty day', async () => {
    await render();
    await push([]);

    expect(text('day-schedule-empty')).toBe('No runs are scheduled today.');
    expect(text('next-team-none')).toBe('You have no runs today.');
  });

  describe('offline note', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Pushes a snapshot and renders synchronously, so fake time controls the delay. */
    function pushNow(slots: ScheduleSlot[], fromCache: boolean) {
      gateway.last.next({ slots, editionId: null, fromCache });
      fixture.detectChanges();
    }

    function after(ms: number) {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    }

    it('shows a cached schedule without a note until it stays unconfirmed for the delay', async () => {
      await render();

      pushNow([slot('a', '09:00', '09:30')], true);
      expect(text('next-team-name')).toBe('Team a');
      expect(el.querySelector('[data-testid="schedule-offline"]')).toBeNull();

      after(OFFLINE_NOTE_DELAY_MS - 1);
      expect(el.querySelector('[data-testid="schedule-offline"]')).toBeNull();

      after(1);
      expect(text('schedule-offline')).toBe('Offline: showing the schedule saved on this device.');
    });

    it('never shows the note when the server confirms within the delay', async () => {
      await render();

      pushNow([slot('a', '09:00', '09:30')], true);
      after(OFFLINE_NOTE_DELAY_MS / 2);
      pushNow([slot('a', '09:00', '09:30')], false);
      after(OFFLINE_NOTE_DELAY_MS * 2);

      expect(el.querySelector('[data-testid="schedule-offline"]')).toBeNull();
    });

    it('hides the note as soon as the server confirms', async () => {
      await render();
      pushNow([slot('a', '09:00', '09:30')], true);
      after(OFFLINE_NOTE_DELAY_MS);
      expect(el.querySelector('[data-testid="schedule-offline"]')).not.toBeNull();

      pushNow([slot('a', '09:00', '09:30')], false);

      expect(el.querySelector('[data-testid="schedule-offline"]')).toBeNull();
    });

    it('treats an empty cache as loading, then as waiting for a connection after the delay', async () => {
      await render();

      pushNow([], true);
      expect(text('schedule-loading')).toBe("Loading today's schedule…");

      after(OFFLINE_NOTE_DELAY_MS);
      expect(text('schedule-loading')).toBe("Waiting for a connection to load today's schedule…");
    });
  });

  it('refreshes the clock on every snapshot', async () => {
    await render();

    await push([slot('a', '09:00', '09:30')]);
    await push([slot('a', '09:20', '09:50')]);

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('shows an error and resubscribes on retry', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render();

    gateway.last.error('permission-denied');
    await fixture.whenStable();
    expect(text('schedule-error')).toContain("Today's schedule couldn't be loaded.");

    el.querySelector<HTMLButtonElement>('[data-testid="schedule-retry"]')!.click();
    await fixture.whenStable();

    expect(gateway.calls).toHaveLength(2);
    expect(gateway.calls[0].unsubscribe).toHaveBeenCalled();
    expect(text('schedule-loading')).toBe("Loading today's schedule…");
    log.mockRestore();
  });

  it('moves to the next day at midnight, and only then', async () => {
    now.set(at('23:58'));
    await render();
    now.set(at('23:59'));
    await fixture.whenStable();
    expect(gateway.calls).toHaveLength(1);

    now.set(at('00:01', 11));
    await fixture.whenStable();

    expect(gateway.calls).toHaveLength(2);
    expect(gateway.calls[0].unsubscribe).toHaveBeenCalled();
    expect(gateway.last.start).toEqual(new Date(2027, 8, 11));
  });

  it('keeps a server-confirmed empty day when the connection drops', async () => {
    await render();
    await push([]);

    await push([], true);

    expect(text('day-schedule-empty')).toBe('No runs are scheduled today.');
  });

  it("doesn't call a newly imported edition empty before the server has sent its runs", async () => {
    await render();
    gateway.last.next({ slots: [slot('a', '09:00', '09:30')], editionId: 'old', fromCache: false });
    gateway.last.next({ slots: [], editionId: 'new', fromCache: true });
    await fixture.whenStable();

    expect(text('day-schedule-empty')).toBeUndefined();
    expect(text('schedule-loading')).toBeDefined();

    gateway.last.next({ slots: [], editionId: 'new', fromCache: false });
    await fixture.whenStable();
    expect(text('day-schedule-empty')).toBe('No runs are scheduled today.');
  });

  it('keeps the loaded schedule at midnight until the new day answers', async () => {
    now.set(at('23:59'));
    await render();
    await push([slot('a', '23:00', '23:30')]);

    now.set(at('00:01', 11));
    await fixture.whenStable();

    expect(gateway.calls).toHaveLength(2);
    expect(el.querySelector('[data-testid="schedule-loading"]')).toBeNull();
    await push([
      { ...slot('b', '09:00', '09:30'), startsAt: at('09:00', 11), endsAt: at('09:30', 11) },
    ]);
    expect(text('next-team-name')).toBe('Team b');
  });

  it('stops listening when destroyed', async () => {
    await render();
    fixture.destroy();

    expect(gateway.last.unsubscribe).toHaveBeenCalled();
  });

  it('opens the score of the next team and of every own run, not of others', async () => {
    await render();
    gateway.last.next({
      slots: [
        slot('done', '08:00', '08:30'),
        slot('next', '09:00', '09:30'),
        slot('theirs', '10:00', '10:30', [TOM, ANA]),
      ],
      editionId: 'e1',
      fromCache: false,
    });
    await fixture.whenStable();

    const links = [...el.querySelectorAll('[data-testid="score-link"]')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/score/e1/next',
      '/score/e1/done',
      '/score/e1/next',
    ]);
    expect(links[0].getAttribute('aria-label')).toBe('Score this run: Team next');
  });
});

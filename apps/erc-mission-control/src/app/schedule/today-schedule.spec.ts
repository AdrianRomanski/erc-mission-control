import type { Mock } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type { ScheduleSlot } from '@erc-mission-control/data-access';
import { Clock } from './clock';
import { ScheduleGateway, type ScheduleSnapshot } from './schedule-gateway';
import { TodaySchedule } from './today-schedule';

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
    gateway.last.next({ slots, fromCache });
    await fixture.whenStable();
  }

  beforeEach(async () => {
    gateway = new FakeGateway();
    now.set(at('08:48'));
    await TestBed.configureTestingModule({
      imports: [TodaySchedule],
      providers: [
        { provide: ScheduleGateway, useValue: gateway },
        { provide: Clock, useValue: { now } },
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

  it('marks a cached schedule as offline, and waits instead of showing an empty cached day', async () => {
    await render();

    await push([], true);
    expect(text('schedule-loading')).toBe("Waiting for a connection to load today's schedule…");

    await push([slot('a', '09:00', '09:30')], true);
    expect(text('schedule-offline')).toBe('Offline: showing the schedule saved on this device.');

    await push([slot('a', '09:00', '09:30')], false);
    expect(el.querySelector('[data-testid="schedule-offline"]')).toBeNull();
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

  it('stops listening when destroyed', async () => {
    await render();
    fixture.destroy();

    expect(gateway.last.unsubscribe).toHaveBeenCalled();
  });
});

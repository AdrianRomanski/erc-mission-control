import {
  formatCountdown,
  isAssigned,
  localDayKey,
  localDayRange,
  minutesUntil,
  nextSlotFor,
  otherJudges,
  type ScheduleSlot,
} from './schedule';

const JO = { email: 'jo.judge@example.test', name: 'Jo Judge' };
const TOM = { email: 'tom.taskmain@example.test', name: 'Tom Taskmain' };
const ANA = { email: 'ana.other@example.test', name: 'Ana Other' };

function at(time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(2027, 8, 10, hours, minutes);
}

function slot(id: string, start: string, end: string, judges = [JO, TOM]): ScheduleSlot {
  return {
    id,
    startsAt: at(start),
    endsAt: at(end),
    taskName: 'Probing',
    teamName: `Team ${id}`,
    teamOrigin: 'Poland',
    judges,
  };
}

describe('isAssigned', () => {
  it('matches the email case-insensitively', () => {
    expect(isAssigned(slot('a', '09:00', '09:30'), ' Jo.Judge@Example.test ')).toBe(true);
  });

  it('rejects an unassigned or empty email', () => {
    expect(isAssigned(slot('a', '09:00', '09:30'), ANA.email)).toBe(false);
    expect(isAssigned(slot('a', '09:00', '09:30'), '')).toBe(false);
  });
});

describe('otherJudges', () => {
  it('leaves out the signed-in judge', () => {
    expect(otherJudges(slot('a', '09:00', '09:30'), 'JO.judge@example.test')).toEqual([TOM]);
  });

  it('returns every judge for someone not assigned', () => {
    expect(otherJudges(slot('a', '09:00', '09:30'), ANA.email)).toEqual([JO, TOM]);
  });
});

describe('nextSlotFor', () => {
  const slots = [
    slot('late', '11:00', '11:30'),
    slot('early', '09:00', '09:30'),
    slot('not-mine', '08:00', '12:00', [ANA, TOM]),
    slot('mid', '10:00', '10:30'),
  ];

  it('returns the earliest assigned slot that has not ended, in any input order', () => {
    expect(nextSlotFor(slots, JO.email, at('08:00'))?.id).toBe('early');
  });

  it('keeps a run in progress as next until it ends', () => {
    expect(nextSlotFor(slots, JO.email, at('09:29'))?.id).toBe('early');
    expect(nextSlotFor(slots, JO.email, at('09:30'))?.id).toBe('mid');
  });

  it('returns null once every assigned run has ended', () => {
    expect(nextSlotFor(slots, JO.email, at('11:30'))).toBeNull();
  });

  it('returns null for a judge with no slots', () => {
    expect(nextSlotFor(slots, 'nobody@example.test', at('08:00'))).toBeNull();
  });
});

describe('minutesUntil', () => {
  it('rounds up partial minutes', () => {
    expect(minutesUntil(at('09:00'), new Date(at('08:48').getTime() + 1_000))).toBe(12);
    expect(minutesUntil(at('09:00'), at('08:48'))).toBe(12);
  });

  it('is 0 at and after the start', () => {
    expect(minutesUntil(at('09:00'), at('09:00'))).toBe(0);
    expect(minutesUntil(at('09:00'), at('09:10'))).toBe(0);
  });
});

describe('formatCountdown', () => {
  it.each([
    [0, 'now'],
    [1, 'in 1 min'],
    [59, 'in 59 min'],
    [60, 'in 1 h'],
    [65, 'in 1 h 05 min'],
    [130, 'in 2 h 10 min'],
  ])('formats %i minutes as %s', (minutes, text) => {
    expect(formatCountdown(minutes)).toBe(text);
  });
});

describe('localDayRange / localDayKey', () => {
  it('covers the local calendar day', () => {
    const { start, end } = localDayRange(at('13:45'));
    expect(start).toEqual(new Date(2027, 8, 10));
    expect(end).toEqual(new Date(2027, 8, 11));
  });

  it('formats the day key with zero padding', () => {
    expect(localDayKey(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });
});

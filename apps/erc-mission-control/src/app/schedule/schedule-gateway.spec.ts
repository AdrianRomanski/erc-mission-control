import { Timestamp } from 'firebase/firestore';
import { toSlot } from './schedule-gateway';

const START = new Date(2027, 8, 10, 9, 0);
const END = new Date(2027, 8, 10, 9, 30);

function stored(overrides: Record<string, unknown> = {}) {
  return {
    startsAt: Timestamp.fromDate(START),
    endsAt: Timestamp.fromDate(END),
    taskName: 'Probing',
    teamName: 'Rover Team',
    teamOrigin: 'Poland',
    judges: [{ email: 'jo.judge@example.test', name: 'Jo Judge', extra: 'dropped' }],
    ...overrides,
  };
}

describe('toSlot', () => {
  it('converts a stored slot, timestamps to dates and judges to email and name only', () => {
    expect(toSlot('s1', stored())).toEqual({
      id: 's1',
      startsAt: START,
      endsAt: END,
      taskName: 'Probing',
      teamName: 'Rover Team',
      teamOrigin: 'Poland',
      judges: [{ email: 'jo.judge@example.test', name: 'Jo Judge' }],
    });
  });

  it.each([
    ['startsAt is not a timestamp', { startsAt: '09:00' }],
    ['endsAt is missing', { endsAt: undefined }],
    ['teamName is missing', { teamName: undefined }],
    ['judges is not an array', { judges: 'Jo Judge' }],
    ['a judge has no email', { judges: [{ name: 'Jo Judge' }] }],
  ])('skips a slot whose %s', (_reason, overrides) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(toSlot('bad', stored(overrides))).toBeNull();
    expect(log).toHaveBeenCalledWith('schedule/bad is malformed and was skipped');
    log.mockRestore();
  });
});

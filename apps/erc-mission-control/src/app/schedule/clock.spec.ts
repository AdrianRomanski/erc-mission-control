import { TestBed } from '@angular/core/testing';
import { CLOCK_TICK_MS, Clock } from './clock';

describe('Clock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 8, 10, 9, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at the current time and advances every tick', () => {
    const clock = TestBed.inject(Clock);
    expect(clock.now()).toEqual(new Date(2027, 8, 10, 9, 0));

    vi.advanceTimersByTime(CLOCK_TICK_MS);

    expect(clock.now()).toEqual(new Date(2027, 8, 10, 9, 0, 15));
  });

  it('re-reads the time when the page becomes visible', () => {
    const clock = TestBed.inject(Clock);
    vi.setSystemTime(new Date(2027, 8, 10, 9, 0, 5));

    document.dispatchEvent(new Event('visibilitychange'));

    expect(clock.now()).toEqual(new Date(2027, 8, 10, 9, 0, 5));
  });

  it('re-reads the time on refresh', () => {
    const clock = TestBed.inject(Clock);
    vi.setSystemTime(new Date(2027, 8, 10, 9, 0, 7));

    clock.refresh();

    expect(clock.now()).toEqual(new Date(2027, 8, 10, 9, 0, 7));
  });

  it('stops ticking once destroyed', () => {
    const clock = TestBed.inject(Clock);
    TestBed.resetTestingModule();

    vi.advanceTimersByTime(CLOCK_TICK_MS * 2);

    expect(clock.now()).toEqual(new Date(2027, 8, 10, 9, 0));
  });
});

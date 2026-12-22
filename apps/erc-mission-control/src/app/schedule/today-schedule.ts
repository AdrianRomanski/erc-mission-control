import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import {
  type ScheduleSlot,
  formatCountdown,
  isAssigned,
  localDayKey,
  localDayRange,
  minutesUntil,
  nextSlotFor,
  otherJudges,
} from '@erc-mission-control/data-access';
import { Button } from '../ui/button';
import { Clock } from './clock';
import { ScheduleGateway } from './schedule-gateway';

type LoadState =
  | { kind: 'loading'; offline: boolean }
  | { kind: 'error'; code: string }
  | { kind: 'ready'; slots: ScheduleSlot[]; fromCache: boolean };

interface SlotRow {
  slot: ScheduleSlot;
  mine: boolean;
  ended: boolean;
  /** "You and Tom Taskmain" on the judge's own runs, both names on everyone else's. */
  judges: string;
}

/**
 * The signed-in judge's day (FR-005, FR-006): their next team with a live countdown, and every
 * run of the local day with its judges. Reads the schedule through a live listener and the time
 * through `Clock`, so a slipped slot or a passing minute shows without a reload.
 */
@Component({
  selector: 'app-today-schedule',
  imports: [Button, DatePipe],
  templateUrl: './today-schedule.html',
  styleUrl: './today-schedule.scss',
})
export class TodaySchedule {
  private readonly gateway = inject(ScheduleGateway);
  private readonly now = inject(Clock).now;

  /** The signed-in judge's email; slots are assigned by email. */
  readonly email = input.required<string>();

  protected readonly state = signal<LoadState>({ kind: 'loading', offline: false });
  /** Bumped by "Try again" to open a fresh listener. */
  private readonly attempt = signal(0);
  /** Re-subscribes only when the local day changes, not on every clock tick. */
  private readonly dayKey = computed(() => localDayKey(this.now()));

  protected readonly slots = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.slots : [];
  });

  protected readonly waitingForConnection = computed(() => {
    const state = this.state();
    return state.kind === 'loading' && state.offline;
  });

  protected readonly fromCache = computed(() => {
    const state = this.state();
    return state.kind === 'ready' && state.fromCache;
  });

  protected readonly next = computed(() => {
    const slot = nextSlotFor(this.slots(), this.email(), this.now());
    if (!slot) {
      return null;
    }
    const minutes = minutesUntil(slot.startsAt, this.now());
    return {
      slot,
      inProgress: minutes === 0,
      countdown: formatCountdown(minutes),
      with: otherJudges(slot, this.email())
        .map((judge) => judge.name)
        .join(', '),
    };
  });

  protected readonly hasOwnRuns = computed(() =>
    this.slots().some((slot) => isAssigned(slot, this.email())),
  );

  protected readonly rows = computed<SlotRow[]>(() => {
    const now = this.now().getTime();
    return this.slots().map((slot) => {
      const mine = isAssigned(slot, this.email());
      const others = otherJudges(slot, this.email()).map((judge) => judge.name);
      return {
        slot,
        mine,
        ended: slot.endsAt.getTime() <= now,
        judges: mine ? ['You', ...others].join(' and ') : others.join(' and '),
      };
    });
  });

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const { start, end } = localDayRange(new Date(`${this.dayKey()}T00:00`));
      this.state.set({ kind: 'loading', offline: false });
      const unsubscribe = this.gateway.watchRange(
        start,
        end,
        ({ slots, fromCache }) =>
          // An empty first snapshot from an empty offline cache means "not loaded yet", not
          // "no runs today".
          this.state.set(
            fromCache && slots.length === 0
              ? { kind: 'loading', offline: true }
              : { kind: 'ready', slots, fromCache },
          ),
        (code) => {
          console.error('schedule listener failed', code);
          this.state.set({ kind: 'error', code });
        },
      );
      onCleanup(unsubscribe);
    });
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }
}

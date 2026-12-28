import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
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
import { ScoreLink } from '../scoring/score-link';
import { Button } from '../ui/button';
import { Clock } from './clock';
import { ScheduleGateway } from './schedule-gateway';

type LoadState =
  | { kind: 'loading'; offline: boolean }
  | { kind: 'error'; code: string }
  | { kind: 'ready'; slots: ScheduleSlot[]; editionId: string | null; fromCache: boolean };

/**
 * How long data may stay unconfirmed by the server before the view says so. Firestore's
 * persistent cache answers first from the device on every open; without this delay an online
 * judge would see "Offline" flash on each start.
 */
export const OFFLINE_NOTE_DELAY_MS = 3_000;

interface SlotRow {
  slot: ScheduleSlot;
  mine: boolean;
  ended: boolean;
  /** Said in words, not by colour alone. */
  status: 'Finished' | 'In progress' | null;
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
  imports: [Button, DatePipe, ScoreLink],
  templateUrl: './today-schedule.html',
  styleUrl: './today-schedule.scss',
})
export class TodaySchedule {
  private readonly gateway = inject(ScheduleGateway);
  private readonly clock = inject(Clock);
  private readonly now = this.clock.now;

  /** The signed-in judge's email; slots are assigned by email. */
  readonly email = input.required<string>();

  protected readonly state = signal<LoadState>({ kind: 'loading', offline: false });
  /** Bumped by "Try again" to open a fresh listener. */
  private readonly attempt = signal(0);
  /** Re-subscribes only when the local day changes, not on every clock tick. */
  private readonly dayKey = computed(() => localDayKey(this.now()));

  protected readonly slots = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.slots.filter((slot) => !slot.qualification) : [];
  });

  /** Needed to open a run's score. */
  protected readonly editionId = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.editionId : null;
  });

  /** Data so far comes only from this device's cache (or an empty cache), not the server. */
  private readonly unconfirmed = computed(() => {
    const state = this.state();
    return (
      (state.kind === 'loading' && state.offline) || (state.kind === 'ready' && state.fromCache)
    );
  });
  /** True once `unconfirmed` has held for `OFFLINE_NOTE_DELAY_MS`. */
  private readonly offlineNoteDue = signal(false);

  protected readonly waitingForConnection = computed(() => {
    const state = this.state();
    return state.kind === 'loading' && state.offline && this.offlineNoteDue();
  });

  protected readonly fromCache = computed(() => {
    const state = this.state();
    return state.kind === 'ready' && state.fromCache && this.offlineNoteDue();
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
      const ended = slot.endsAt.getTime() <= now;
      const started = slot.startsAt.getTime() <= now;
      return {
        slot,
        mine,
        ended,
        status: ended ? 'Finished' : started ? 'In progress' : null,
        judges: mine ? ['You', ...others].join(' and ') : others.join(' and '),
      };
    });
  });

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const { start, end } = localDayRange(new Date(`${this.dayKey()}T00:00`));
      // A new day keeps showing the loaded schedule until its own listener answers, so a judge
      // offline at midnight isn't sent back to "Loading". Only a first load or a retry resets.
      if (untracked(this.state).kind !== 'ready') {
        this.state.set({ kind: 'loading', offline: false });
      }
      /** Whether the server has answered for this day and edition yet. */
      let serverAnswered = false;
      let shownEdition: string | null | undefined;
      const unsubscribe = this.gateway.watchRange(
        start,
        end,
        ({ slots, fromCache, editionId }) => {
          // A slipped slot must show exact minutes now, not at the next tick.
          this.clock.refresh();
          if (editionId !== shownEdition) {
            shownEdition = editionId;
            serverAnswered = false;
          }
          serverAnswered ||= !fromCache;
          // Before any server answer, an empty cache means "not loaded yet", not "no runs
          // today". After one, an empty cached snapshot is the confirmed day, now offline.
          this.state.set(
            fromCache && slots.length === 0 && !serverAnswered
              ? { kind: 'loading', offline: true }
              : { kind: 'ready', slots, editionId, fromCache },
          );
        },
        (code) => {
          console.error('schedule listener failed', code);
          this.state.set({ kind: 'error', code });
        },
      );
      onCleanup(unsubscribe);
    });

    // Restarts on every switch into the unconfirmed state; a server snapshot cancels it.
    effect((onCleanup) => {
      if (!this.unconfirmed()) {
        return;
      }
      const timer = setTimeout(() => this.offlineNoteDue.set(true), OFFLINE_NOTE_DELAY_MS);
      onCleanup(() => {
        clearTimeout(timer);
        this.offlineNoteDue.set(false);
      });
    });
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }
}

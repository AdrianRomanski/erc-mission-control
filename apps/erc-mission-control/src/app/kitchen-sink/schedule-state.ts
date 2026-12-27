import { Component, Injectable, inject, input, signal } from '@angular/core';
import type { ScheduleSlot } from '@erc-mission-control/data-access';
import { Clock } from '../schedule/clock';
import { ScheduleGateway, type ScheduleSnapshot } from '../schedule/schedule-gateway';
import { TodaySchedule } from '../schedule/today-schedule';
import { ScoreGateway } from '../scoring/score-gateway';

export type ScheduleStateName =
  | 'loading'
  | 'waiting'
  | 'error'
  | 'empty'
  | 'no-runs'
  | 'offline'
  | 'in-progress';

const JO = { email: 'jo.judge@example.test', name: 'Jo Judge' };
const GINA = { email: 'gina.google@example.test', name: 'Gina Google' };
const HANNA = { email: 'hanna.head@example.test', name: 'Hanna Head' };

/** Fixed local time, so the kitchen-sink screenshot never changes. */
const KS_NOW = new Date(2026, 5, 15, 10, 48);

function at(time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(2026, 5, 15, hours, minutes);
}

function slot(
  id: string,
  start: string,
  end: string,
  team: string,
  judges = [JO, GINA],
): ScheduleSlot {
  return {
    id,
    startsAt: at(start),
    endsAt: at(end),
    taskName: 'Probing',
    teamName: team,
    teamOrigin: 'Poland, Wrocław',
    judges,
  };
}

const DAY = [
  slot('done', '08:00', '08:30', 'Dust Devils'),
  slot('now', '10:30', '11:10', 'Rover Team Alpha'),
  slot('others', '11:30', '12:15', 'Red Planet Robotics', [HANNA, GINA]),
];

/** What the fake listener answers for each state; `null` never answers (loading). */
const ANSWERS: Record<ScheduleStateName, ScheduleSnapshot | 'error' | null> = {
  loading: null,
  waiting: { slots: [], editionId: null, fromCache: true },
  error: 'error',
  empty: { slots: [], editionId: null, fromCache: false },
  'no-runs': { slots: [DAY[2]], editionId: 'ks', fromCache: false },
  offline: { slots: DAY, editionId: 'ks', fromCache: true },
  'in-progress': { slots: DAY, editionId: 'ks', fromCache: false },
};

/** Fake listener for one kitchen-sink row; reads its state when the view subscribes. */
@Injectable()
class StaticScheduleGateway {
  state: () => ScheduleStateName = () => 'loading';

  watchRange(
    _start: Date,
    _end: Date,
    next: (snapshot: ScheduleSnapshot) => void,
    error: (code: string) => void,
  ): () => void {
    const answer = ANSWERS[this.state()];
    if (answer === 'error') {
      error('unavailable');
    } else if (answer) {
      next(answer);
    }
    return () => undefined;
  }
}

/**
 * Kitchen-sink only (dev and emulator builds): the real `TodaySchedule` view in one state, fed by
 * a fake listener and a fixed clock, so every state can be reviewed and screenshotted at once.
 */
@Component({
  selector: 'app-ks-schedule-state',
  imports: [TodaySchedule],
  providers: [
    StaticScheduleGateway,
    { provide: ScheduleGateway, useExisting: StaticScheduleGateway },
    // Links only: the row's status needs a signed-in judge.
    { provide: ScoreGateway, useValue: { watchScore: () => () => undefined } },
    { provide: Clock, useValue: { now: signal(KS_NOW).asReadonly(), refresh: () => undefined } },
  ],
  template: `<app-today-schedule [email]="'jo.judge@example.test'" />`,
})
export class KsScheduleState {
  readonly state = input.required<ScheduleStateName>();

  constructor() {
    // Read lazily: the view subscribes in an effect, after this input is set.
    inject(StaticScheduleGateway).state = () => this.state();
  }
}

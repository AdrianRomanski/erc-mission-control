// Schedule contract shared by the client, Firestore rules tests and the seed script.
// Erasable TypeScript only (no enum, namespace or parameter properties):
// tools/seed-schedule loads this file through Node's built-in type stripping.
//
// One document per run in the `schedule` collection, denormalised so a judge's screen needs a
// single query: the team, the task and both judges travel on the slot. Until competition import
// (S-08) lands, slots come from tools/seed-schedule.

export const SCHEDULE_COLLECTION = 'schedule';

export interface ScheduleJudge {
  /** Lowercase; matched against the signed-in judge's email. */
  email: string;
  name: string;
}

export interface ScheduleSlot {
  id: string;
  startsAt: Date;
  endsAt: Date;
  taskName: string;
  teamName: string;
  /** Where the team comes from, e.g. "Poland, Wrocław University of Science and Technology". */
  teamOrigin: string;
  judges: ScheduleJudge[];
}

const MINUTE_MS = 60_000;

/** Whether the judge with this email is assigned to the slot (case-insensitive). */
export function isAssigned(slot: ScheduleSlot, email: string): boolean {
  const wanted = email.trim().toLowerCase();
  return wanted !== '' && slot.judges.some((judge) => judge.email.toLowerCase() === wanted);
}

/** The slot's judges other than the one with this email. */
export function otherJudges(slot: ScheduleSlot, email: string): ScheduleJudge[] {
  const self = email.trim().toLowerCase();
  return slot.judges.filter((judge) => judge.email.toLowerCase() !== self);
}

/**
 * The judge's current or next run: the earliest of their slots that has not ended yet. A run in
 * progress stays "next" until its end, so the judge doesn't lose the team they are scoring.
 */
export function nextSlotFor(
  slots: readonly ScheduleSlot[],
  email: string,
  now: Date,
): ScheduleSlot | null {
  let next: ScheduleSlot | null = null;
  for (const slot of slots) {
    if (slot.endsAt.getTime() <= now.getTime() || !isAssigned(slot, email)) {
      continue;
    }
    if (!next || slot.startsAt.getTime() < next.startsAt.getTime()) {
      next = slot;
    }
  }
  return next;
}

/**
 * Whole minutes until `startsAt`, rounded up so "starts in 1 min" shows until the start itself;
 * 0 once it has started.
 */
export function minutesUntil(startsAt: Date, now: Date): number {
  return Math.max(0, Math.ceil((startsAt.getTime() - now.getTime()) / MINUTE_MS));
}

/** "in 5 min", "in 1 h 05 min", "in 2 h"; "now" for 0. */
export function formatCountdown(minutes: number): string {
  if (minutes <= 0) {
    return 'now';
  }
  if (minutes < 60) {
    return `in ${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${String(rest).padStart(2, '0')} min`;
}

/** Start (inclusive) and end (exclusive) of the local calendar day that contains `date`. */
export function localDayRange(date: Date): { start: Date; end: Date } {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return { start, end };
}

/** Local calendar day as `YYYY-MM-DD`. */
export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

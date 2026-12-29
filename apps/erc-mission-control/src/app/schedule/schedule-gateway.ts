import { Injectable, inject } from '@angular/core';
import {
  CURRENT_EDITION_PATH,
  EDITIONS_COLLECTION,
  SCHEDULE_SUBCOLLECTION,
  type ScheduleJudge,
  type ScheduleSlot,
} from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import {
  type DocumentData,
  Timestamp,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';

export interface ScheduleSnapshot {
  slots: ScheduleSlot[];
  /** The edition the slots belong to; null when nothing is imported yet. */
  editionId: string | null;
  /** True while the slots come from this device's offline cache, not yet confirmed by the server. */
  fromCache: boolean;
}

/**
 * Thin seam over the Firestore listener the schedule view uses, so the view can be unit-tested
 * against a fake. Injecting it creates the app's Firestore instance, so only inject it when a
 * Firebase client config is provided.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleGateway {
  private readonly firestore = inject(FIRESTORE);

  /**
   * Listens to every slot of the current edition that starts in `[start, end)`, ordered by start,
   * and follows a newly imported edition without a reload. A range on one field needs no composite
   * index. Returns the unsubscribe function.
   */
  watchRange(
    start: Date,
    end: Date,
    next: (snapshot: ScheduleSnapshot) => void,
    error: (code: string) => void,
  ): () => void {
    let editionId: string | null = null;
    let stopSlots: () => void = () => undefined;
    const stopEdition = onSnapshot(
      doc(this.firestore, CURRENT_EDITION_PATH),
      { includeMetadataChanges: true },
      (snapshot) => {
        const current: unknown = snapshot.data()?.['editionId'];
        if (typeof current !== 'string') {
          stopSlots();
          editionId = null;
          // Nothing imported yet, or (from an empty cache) not known yet.
          next({ slots: [], editionId: null, fromCache: snapshot.metadata.fromCache });
          return;
        }
        if (current !== editionId) {
          stopSlots();
          editionId = current;
          stopSlots = this.watchSlots(current, start, end, next, error);
        }
      },
      (err) => {
        stopSlots();
        error(err.code);
      },
    );
    return () => {
      stopEdition();
      stopSlots();
    };
  }

  private watchSlots(
    editionId: string,
    start: Date,
    end: Date,
    next: (snapshot: ScheduleSnapshot) => void,
    error: (code: string) => void,
  ): () => void {
    const slots = query(
      collection(this.firestore, EDITIONS_COLLECTION, editionId, SCHEDULE_SUBCOLLECTION),
      where('startsAt', '>=', Timestamp.fromDate(start)),
      where('startsAt', '<', Timestamp.fromDate(end)),
      orderBy('startsAt'),
    );
    return onSnapshot(
      slots,
      { includeMetadataChanges: true },
      (snapshot) =>
        next({
          slots: snapshot.docs.flatMap((d) => toSlot(d.id, d.data()) ?? []),
          editionId,
          fromCache: snapshot.metadata.fromCache,
        }),
      (err) => error(err.code),
    );
  }
}

/** Converts a stored slot; a malformed document is skipped (and logged) rather than breaking the day. */
export function toSlot(id: string, data: DocumentData): ScheduleSlot | null {
  const { startsAt, endsAt, taskName, teamName, teamOrigin, judges } = data;
  const valid =
    startsAt instanceof Timestamp &&
    endsAt instanceof Timestamp &&
    typeof taskName === 'string' &&
    typeof teamName === 'string' &&
    typeof teamOrigin === 'string' &&
    Array.isArray(judges) &&
    judges.every(isScheduleJudge);
  if (!valid) {
    console.error(`schedule/${id} is malformed and was skipped`);
    return null;
  }
  return {
    id,
    startsAt: startsAt.toDate(),
    endsAt: endsAt.toDate(),
    taskName,
    teamName,
    teamOrigin,
    judges: judges.map(({ email, name }: ScheduleJudge) => ({ email, name })),
    ...(data['qualification'] ? { qualification: true } : {}),
  };
}

function isScheduleJudge(value: unknown): value is ScheduleJudge {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { email, name } = value as Record<string, unknown>;
  return typeof email === 'string' && typeof name === 'string';
}

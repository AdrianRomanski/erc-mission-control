import { Injectable, inject } from '@angular/core';
import {
  CURRENT_EDITION_PATH,
  EDITIONS_COLLECTION,
  SCHEDULE_SUBCOLLECTION,
  TASKS_SUBCOLLECTION,
  TEAMS_SUBCOLLECTION,
  toStoredSlot,
} from '@erc-mission-control/data-access';
import type { Competition } from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import {
  Timestamp,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';

export interface EditionImport {
  /** From `newEditionId()`; importing the same id again is safe and changes nothing. */
  editionId: string;
  name: string;
  /** The signed-in head judge's uid. */
  createdBy: string;
  competition: Competition;
}

/**
 * Thin seam over the Firestore calls of the competition import, so the view can be unit-tested
 * against a fake. Injecting it creates the app's Firestore instance.
 */
@Injectable({ providedIn: 'root' })
export class CompetitionGateway {
  private readonly firestore = inject(FIRESTORE);

  newEditionId(): string {
    return doc(collection(this.firestore, EDITIONS_COLLECTION)).id;
  }

  /** The name of the edition judges see now, from the server; null when there is none. */
  async currentEditionName(): Promise<string | null> {
    const snapshot = await getDocFromServer(doc(this.firestore, CURRENT_EDITION_PATH));
    const name: unknown = snapshot.data()?.['name'];
    return typeof name === 'string' ? name : null;
  }

  /** Whether judges have scored in the current edition, which an import would leave behind. */
  async currentEditionHasScores(): Promise<boolean> {
    const pointer = await getDocFromServer(doc(this.firestore, CURRENT_EDITION_PATH));
    const editionId: unknown = pointer.data()?.['editionId'];
    if (typeof editionId !== 'string') {
      return false;
    }
    const runs = collection(this.firestore, EDITIONS_COLLECTION, editionId, SCHEDULE_SUBCOLLECTION);
    const scored = await getDocsFromServer(query(runs, where('hasScores', '==', true), limit(1)));
    return !scored.empty;
  }

  /**
   * Creates the edition with its teams, tasks and runs and makes it the current one, all or
   * nothing. A transaction, not a batch: it fails without a connection instead of queueing an
   * import that would replace the live schedule at some later moment. If a first attempt went
   * through but its answer was lost, a retry finds the edition and stops there. Returns the name the
   * edition is stored under, which is the first attempt's if the name was changed before a retry.
   */
  async importEdition({ editionId, name, createdBy, competition }: EditionImport): Promise<string> {
    const edition = doc(this.firestore, EDITIONS_COLLECTION, editionId);
    return runTransaction(this.firestore, async (transaction) => {
      const stored = await transaction.get(edition);
      if (stored.exists()) {
        return String(stored.data()['name']);
      }
      transaction.set(edition, { name, createdAt: serverTimestamp(), createdBy });
      for (const { id, ...team } of competition.teams) {
        transaction.set(doc(edition, TEAMS_SUBCOLLECTION, id), team);
      }
      competition.tasks.forEach(({ id, ...task }, order) => {
        transaction.set(doc(edition, TASKS_SUBCOLLECTION, id), { ...task, order });
      });
      for (const run of competition.runs) {
        const slot = toStoredSlot(run, (date) => Timestamp.fromDate(date));
        transaction.set(doc(edition, SCHEDULE_SUBCOLLECTION, run.id), slot);
      }
      transaction.set(doc(this.firestore, CURRENT_EDITION_PATH), { editionId, name });
      return name;
    });
  }
}

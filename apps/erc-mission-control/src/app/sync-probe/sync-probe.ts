import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';

export interface ProbeRow {
  id: string;
  state: 'pending' | 'synced';
}

const PROBE_COLLECTION = 'syncProbe';

/**
 * Test-only page (emulator build) that writes probe docs through the offline cache
 * and shows each doc's sync state from snapshot metadata, for the offline e2e.
 */
@Component({
  selector: 'app-sync-probe',
  templateUrl: './sync-probe.html',
})
export class SyncProbe {
  private readonly firestore = inject(FIRESTORE);

  protected readonly rows = signal<ProbeRow[]>([]);

  constructor() {
    const unsubscribe = onSnapshot(
      collection(this.firestore, PROBE_COLLECTION),
      { includeMetadataChanges: true },
      (snapshot) => {
        this.rows.set(
          snapshot.docs.map((docSnap) => ({
            id: docSnap.id,
            state: docSnap.metadata.hasPendingWrites ? 'pending' : 'synced',
          })),
        );
      },
      (error) => console.error('syncProbe listener failed', error),
    );
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  protected write(id: string): void {
    const trimmed = id.trim();
    if (!trimmed) {
      return;
    }
    // Not awaited: the promise only resolves on server acknowledgement, which never
    // comes while offline. The snapshot listener reports the pending write instead.
    setDoc(doc(this.firestore, PROBE_COLLECTION, trimmed), { writtenAt: new Date() }).catch(
      (error: unknown) => console.error('syncProbe write failed', error),
    );
  }
}

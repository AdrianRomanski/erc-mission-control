import { Injectable, inject } from '@angular/core';
import {
  CURRENT_EDITION_PATH,
  type CompetitionJudge,
  type CompetitionRun,
  type CompetitionTask,
  EDITIONS_COLLECTION,
  RULE_CHANGES_SUBCOLLECTION,
  type RuleChange,
  SCHEDULE_SUBCOLLECTION,
  SCORES_SUBCOLLECTION,
  type StoredScore,
  TASKS_SUBCOLLECTION,
  toRun,
  toTask,
} from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import {
  type DocumentData,
  type DocumentSnapshot,
  type FirestoreError,
  collection,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';

export interface QualificationOverview {
  editionId: string | null;
  tasks: CompetitionTask[];
  runs: CompetitionRun[];
  ruleChanges: Record<string, RuleChange[]>;
  scores: StoredScore[];
}

type Stop = () => void;

/**
 * Firestore seam for `/qualification` (S-06): streams qualification tasks, their runs, rule changes,
 * and qualification scores (`where('qualification', '==', true)`), and assigns a 3rd checker.
 */
@Injectable({ providedIn: 'root' })
export class QualificationGateway {
  private readonly firestore = inject(FIRESTORE);

  watchQualification(
    next: (overview: QualificationOverview) => void,
    error: (code: string) => void,
  ): Stop {
    let editionId: string | null = null;
    let stops: Stop[] = [];
    let changeStops = new Map<string, Stop>();
    let tasks: CompetitionTask[] = [];
    let runs: CompetitionRun[] = [];
    let scores: StoredScore[] = [];
    let ruleChanges: Record<string, RuleChange[]> = {};
    let tasksReady = false;
    let runsReady = false;
    let scoresReady = false;

    const emit = () => {
      if (editionId === null) {
        next({ editionId: null, tasks: [], runs: [], ruleChanges: {}, scores: [] });
        return;
      }
      if (!tasksReady || !runsReady || !scoresReady) {
        return;
      }
      const qualIds = new Set(tasks.map((t) => t.id));
      next({
        editionId,
        tasks,
        runs: runs.filter((r) => qualIds.has(r.task.id)),
        ruleChanges: { ...ruleChanges },
        scores: scores.filter((s) => qualIds.has(s.taskId)),
      });
    };

    const fail = (err: FirestoreError) => error(err.code);
    const stopAllInner = () => {
      stops.forEach((s) => s());
      stops = [];
      changeStops.forEach((s) => s());
      changeStops = new Map();
    };

    const stopPointer = onSnapshot(
      doc(this.firestore, CURRENT_EDITION_PATH),
      (snapshot) => {
        const current: unknown = snapshot.data()?.['editionId'];
        if (typeof current !== 'string') {
          stopAllInner();
          editionId = null;
          tasks = [];
          runs = [];
          scores = [];
          ruleChanges = {};
          emit();
          return;
        }
        if (current === editionId) {
          return;
        }
        stopAllInner();
        editionId = current;
        tasksReady = false;
        runsReady = false;
        scoresReady = false;
        tasks = [];
        runs = [];
        scores = [];
        ruleChanges = {};

        const edition = doc(this.firestore, EDITIONS_COLLECTION, current);
        stops = [
          onSnapshot(
            collection(edition, TASKS_SUBCOLLECTION),
            (snap) => {
              const parsed = snap.docs
                .map((d) => ({ order: Number(d.data()['order'] ?? 0), task: read('task', d, toTask) }))
                .filter((entry): entry is { order: number; task: CompetitionTask } =>
                  Boolean(entry.task?.qualification),
                )
                .sort((a, b) => a.order - b.order)
                .map((entry) => entry.task);
              tasks = parsed;
              tasksReady = true;

              const activeIds = new Set(tasks.map((t) => t.id));
              for (const [id, stop] of changeStops) {
                if (!activeIds.has(id)) {
                  stop();
                  changeStops.delete(id);
                  delete ruleChanges[id];
                }
              }
              for (const task of tasks) {
                if (!changeStops.has(task.id)) {
                  const taskRef = doc(edition, TASKS_SUBCOLLECTION, task.id);
                  changeStops.set(
                    task.id,
                    onSnapshot(
                      collection(taskRef, RULE_CHANGES_SUBCOLLECTION),
                      (changesSnap) => {
                        ruleChanges[task.id] = changesSnap.docs.map((d) =>
                          toRuleChange(d.id, d.data()),
                        );
                        emit();
                      },
                      fail,
                    ),
                  );
                }
              }
              emit();
            },
            fail,
          ),
          onSnapshot(
            collection(edition, SCHEDULE_SUBCOLLECTION),
            (snap) => {
              runs = snap.docs
                .map((d) => read('run', d, toRun))
                .filter((r): r is CompetitionRun => r !== null)
                .sort(
                  (a, b) =>
                    a.task.name.localeCompare(b.task.name) || a.team.name.localeCompare(b.team.name),
                );
              runsReady = true;
              emit();
            },
            fail,
          ),
          onSnapshot(
            query(
              collection(edition, SCORES_SUBCOLLECTION),
              where('qualification', '==', true),
            ),
            (snap) => {
              scores = snap.docs.map((d) => d.data() as StoredScore);
              scoresReady = true;
              emit();
            },
            fail,
          ),
        ];
      },
      fail,
    );

    return () => {
      stopPointer();
      stopAllInner();
    };
  }

  assignThirdChecker(
    editionId: string,
    runId: string,
    existingJudges: readonly CompetitionJudge[],
    checker: CompetitionJudge,
  ): Promise<void> {
    const normalized: CompetitionJudge = {
      email: checker.email.trim().toLowerCase(),
      name: checker.name.trim(),
    };
    const judges = [...existingJudges, normalized];
    const judgeEmails = judges.map((j) => j.email.toLowerCase());
    const runRef = doc(
      this.firestore,
      EDITIONS_COLLECTION,
      editionId,
      SCHEDULE_SUBCOLLECTION,
      runId,
    );
    return updateDoc(runRef, { judges, judgeEmails });
  }
}

function read<T>(
  kind: string,
  snapshot: DocumentSnapshot,
  convert: (stored: { id: string; data: DocumentData }) => T,
): T | null {
  const data = snapshot.data();
  if (!data) {
    return null;
  }
  try {
    return convert({ id: snapshot.id, data });
  } catch (error) {
    console.error(`${kind}/${snapshot.id} is malformed`, error);
    return null;
  }
}

function toRuleChange(id: string, data: DocumentData): RuleChange {
  return {
    version: Number(id),
    timeDeductions: data['timeDeductions'] ?? [],
    items: data['items'] ?? [],
    decision: data['decision'] ?? 'keep',
  };
}

import { Injectable, inject } from '@angular/core';
import {
  CURRENT_EDITION_PATH,
  EDITIONS_COLLECTION,
  type InviteJudge,
  type InvitedJudge,
  type JudgeAccount,
  type JudgeList,
  type JudgePassword,
  type ResetJudgeAccess,
  TASKS_SUBCOLLECTION,
  type UpdateJudge,
  type UpdatedJudge,
} from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import { FUNCTIONS } from '@erc-mission-control/data-access/functions';
import { collection, doc, getDocFromServer, getDocsFromServer } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { PasswordLink, type PasswordLinkResult } from '../auth/password-link';

export interface JudgeTask {
  id: string;
  name: string;
}

export interface JudgesOverview {
  judges: JudgeAccount[];
  /** Of the current competition, in its order; empty before the first import. */
  tasks: JudgeTask[];
}

/** Long enough for a function that starts cold, on venue Wi-Fi. */
const TIMEOUT_MS = 30_000;

/** The Cloud Functions that manage judge accounts (S-10). Nothing here works offline or is queued. */
@Injectable({ providedIn: 'root' })
export class JudgesGateway {
  private readonly functions = inject(FUNCTIONS);
  private readonly firestore = inject(FIRESTORE);
  private readonly link = inject(PasswordLink);

  async load(): Promise<JudgesOverview> {
    const [{ judges }, tasks] = await Promise.all([
      this.call<object, JudgeList>('listJudges', {}),
      this.loadTasks(),
    ]);
    return { judges, tasks };
  }

  invite(request: InviteJudge): Promise<InvitedJudge> {
    return this.call('inviteJudge', request);
  }

  update(request: UpdateJudge): Promise<UpdatedJudge> {
    return this.call('updateJudge', request);
  }

  reset(request: ResetJudgeAccess): Promise<JudgePassword> {
    return this.call('resetJudgeAccess', request);
  }

  sendPasswordLink(email: string): Promise<PasswordLinkResult> {
    return this.link.send(email);
  }

  private async call<Request, Answer>(name: string, request: Request): Promise<Answer> {
    const callable = httpsCallable<Request, Answer>(this.functions, name, { timeout: TIMEOUT_MS });
    return (await callable(request)).data;
  }

  private async loadTasks(): Promise<JudgeTask[]> {
    const current = await getDocFromServer(doc(this.firestore, CURRENT_EDITION_PATH));
    const editionId: unknown = current.data()?.['editionId'];
    if (typeof editionId !== 'string') {
      return [];
    }
    const tasks = await getDocsFromServer(
      collection(this.firestore, EDITIONS_COLLECTION, editionId, TASKS_SUBCOLLECTION),
    );
    return tasks.docs
      .map((task) => ({
        id: task.id,
        name: String(task.data()['name'] ?? task.id),
        order: Number(task.data()['order'] ?? 0),
      }))
      .sort((a, b) => a.order - b.order)
      .map(({ id, name }) => ({ id, name }));
  }
}

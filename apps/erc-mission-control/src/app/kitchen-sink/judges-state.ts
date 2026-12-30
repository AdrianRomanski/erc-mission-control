import { Component, Injectable, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { JudgeAccount } from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { JudgeForm } from '../judges/judge-form';
import { JudgesGateway, type JudgesOverview } from '../judges/judges-gateway';
import { JudgesPage, UNKNOWN_RESULT } from '../judges/judges-page';
import { Button } from '../ui/button';
import { Page } from '../ui/page';

export type JudgesStateName =
  | 'list'
  | 'invite'
  | 'change'
  | 'password'
  | 'refused'
  | 'unknown'
  | 'loading'
  | 'error';

export const KS_JUDGES: { name: JudgesStateName; label: string }[] = [
  { name: 'list', label: 'List' },
  { name: 'invite', label: 'Invite, no competition yet' },
  { name: 'change', label: 'Change a judge' },
  { name: 'password', label: 'Password shown once' },
  { name: 'refused', label: 'Email that already has access' },
  { name: 'unknown', label: 'Answer lost' },
  { name: 'loading', label: 'Loading' },
  { name: 'error', label: 'Error' },
];

const HANNA = judge('hanna', 'Hanna Head', { role: 'headJudge' });
const JO = judge('jo', 'Jo Judge', { tasks: ['probing', 'rescue'] });
const TOM = judge('tom', 'Tom Taskmain', { role: 'taskMainJudge', lastSignInAt: null });
const NORA = judge('nora', 'Nora Norole', { role: null });

function judge(uid: string, name: string, fields: Partial<JudgeAccount>): JudgeAccount {
  const email = `${uid}@example.test`;
  const lastSignInAt = '2026-09-10T10:00:00.000Z';
  return { uid, email, name, role: 'judge', tasks: [], lastSignInAt, ...fields };
}

@Injectable()
class StaticJudgesGateway {
  state: JudgesStateName = 'loading';

  load(): Promise<JudgesOverview> {
    switch (this.state) {
      case 'loading':
        return new Promise(() => undefined);
      case 'error':
        return Promise.reject(new Error('kitchen sink'));
      case 'list':
        return Promise.resolve({ judges: [HANNA, JO, TOM, NORA], tasks: TASKS });
      case 'invite':
        return Promise.resolve({ judges: [], tasks: [] });
      default:
        return Promise.resolve({ judges: [JO], tasks: TASKS });
    }
  }
}

const TASKS = [
  { id: 'probing', name: 'Probing' },
  { id: 'traverse', name: 'Traverse' },
];

/** The page with a fixed answer; what a click would lead to is set directly. */
@Component({
  selector: 'app-ks-judges-state',
  imports: [Button, JudgeForm, Page, RouterLink],
  templateUrl: '../judges/judges-page.html',
  styleUrl: '../judges/judges-page.scss',
  providers: [
    StaticJudgesGateway,
    { provide: JudgesGateway, useExisting: StaticJudgesGateway },
    { provide: AuthSession, useValue: { user: signal({ uid: 'hanna' }) } },
  ],
})
export class KsJudgesState extends JudgesPage {
  readonly state = input.required<JudgesStateName>();

  constructor(gateway: StaticJudgesGateway) {
    super();
    queueMicrotask(() => {
      const state = this.state();
      gateway.state = state;
      void this.load();
      if (state === 'invite' || state === 'refused') {
        this.editing.set('new');
      }
      if (state === 'refused') {
        this.refused.set({ email: 'This email already has access. Close this and use the list.' });
      }
      if (state === 'change') {
        this.editing.set(JO.uid);
      }
      if (state === 'password') {
        this.credentials.set({ name: JO.name, email: JO.email, password: 'k7mp-x2wd-9hqa' });
      }
      if (state === 'unknown') {
        this.notice.set({ text: UNKNOWN_RESULT, failed: true });
      }
    });
  }
}

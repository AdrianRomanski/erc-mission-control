import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import {
  type InviteAccess,
  type InviteJudge,
  JUDGE_ROLES,
  type JudgeAccount,
  type JudgeProblems,
  type JudgeRole,
  ROLE_LABELS,
  type UpdateJudge,
  hasTasks,
  isJudgeRole,
  parseInvite,
  parseUpdate,
} from '@erc-mission-control/data-access';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import type { JudgeTask } from './judges-gateway';

let nextInstanceId = 0;

/** Invites a judge, or changes one who has access. Checks with the parser the server uses too. */
@Component({
  selector: 'app-judge-form',
  imports: [Button, Field],
  templateUrl: './judge-form.html',
  styleUrl: './judge-form.scss',
})
export class JudgeForm {
  /** Null for a new judge. One without access is invited again. */
  readonly judge = input<JudgeAccount | null>(null);
  readonly tasks = input.required<JudgeTask[]>();
  /** The signed-in head judge, who can't take their own role away. */
  readonly self = input(false);
  readonly saving = input(false);
  /** What the server refused. */
  readonly refused = input<JudgeProblems>({});

  readonly invite = output<InviteJudge>();
  readonly update = output<UpdateJudge>();
  readonly dismiss = output<void>();

  protected readonly id = `judge-form-${++nextInstanceId}`;
  protected readonly roles = JUDGE_ROLES;
  protected readonly roleLabels = ROLE_LABELS;

  protected readonly email = signal('');
  protected readonly name = signal('');
  /** '' until a role is chosen, 'none' for no access. */
  protected readonly role = signal<JudgeRole | '' | 'none'>('');
  protected readonly chosen = signal<readonly string[]>([]);
  protected readonly access = signal<InviteAccess>('link');
  private readonly found = signal<JudgeProblems>({});

  protected readonly inviting = computed(() => !this.judge()?.role);
  protected readonly problems = computed<JudgeProblems>(() => ({
    ...this.refused(),
    ...this.found(),
  }));
  protected readonly showsTasks = computed(() => {
    const role = this.role();
    return isJudgeRole(role) && hasTasks(role);
  });
  /** Also tasks of an earlier competition, so that saving doesn't drop them unseen. */
  protected readonly options = computed<JudgeTask[]>(() => {
    const known = new Set(this.tasks().map(({ id }) => id));
    const others = (this.judge()?.tasks ?? []).filter((id) => !known.has(id));
    return [
      ...this.tasks(),
      ...others.map((id) => ({ id, name: `${id} (not in this competition)` })),
    ];
  });

  constructor() {
    // Only for another judge: the same one loaded again must not undo what was changed here.
    const uid = computed(() => this.judge()?.uid);
    effect(() => {
      uid();
      const judge = untracked(this.judge);
      this.email.set(judge?.email ?? '');
      this.name.set(judge?.name ?? '');
      this.role.set(judge?.role ?? '');
      this.chosen.set(judge?.tasks ?? []);
      this.found.set({});
    });
  }

  protected toggle(taskId: string, on: boolean): void {
    this.chosen.update((ids) => (on ? [...ids, taskId] : ids.filter((id) => id !== taskId)));
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    const role = this.role();
    const shared = { name: this.name(), tasks: [...this.chosen()] };
    const judge = this.judge();
    if (judge && !this.inviting()) {
      const parsed = parseUpdate({
        ...shared,
        uid: judge.uid,
        role: role === 'none' ? null : role,
      });
      this.found.set(parsed.ok ? {} : parsed.problems);
      if (parsed.ok) {
        this.update.emit(parsed.value);
      }
      return;
    }
    const parsed = parseInvite({ ...shared, email: this.email(), role, access: this.access() });
    this.found.set(parsed.ok ? {} : parsed.problems);
    if (parsed.ok) {
      this.invite.emit(parsed.value);
    }
  }
}

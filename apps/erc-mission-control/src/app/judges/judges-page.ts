import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type InviteJudge,
  type JudgeAccount,
  type JudgeProblems,
  ROLE_LABELS,
  type UpdateJudge,
  errorCode,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { Button } from '../ui/button';
import { CONFIRM } from '../ui/confirm';
import { Page } from '../ui/page';
import { JudgeForm } from './judge-form';
import { JudgesGateway, type JudgesOverview } from './judges-gateway';

interface JudgeRow extends JudgeAccount {
  /** The email for an account without a name. */
  label: string;
  roleLabel: string;
  taskNames: string;
  signedIn: string;
  self: boolean;
}

interface Notice {
  text: string;
  failed: boolean;
}

interface Credentials {
  name: string;
  email: string;
  password: string;
}

export const UNKNOWN_RESULT =
  "The server didn't answer, so it isn't known whether that worked. Check the list below. If the " +
  'judge is there without a password that works, use "Reset access"; under "Without access", ' +
  'invite them again.';

export const ALREADY_LISTED = 'This email is already in the list. Close this and use the list.';

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Who may use the app (S-10, FR-003): invite, change, and let a judge in on site without email. */
@Component({
  selector: 'app-judges-page',
  imports: [Button, JudgeForm, Page, RouterLink],
  templateUrl: './judges-page.html',
  styleUrl: './judges-page.scss',
})
export class JudgesPage {
  private readonly gateway = inject(JudgesGateway);
  private readonly session = inject(AuthSession);
  private readonly confirm = inject(CONFIRM);
  private readonly injector = inject(Injector);
  private readonly element: HTMLElement = inject(ElementRef).nativeElement;

  protected readonly overview = signal<JudgesOverview | null>(null);
  protected readonly failed = signal(false);
  /** Uid of the judge in the form, 'new' for an invite, null while it is closed. */
  protected readonly editing = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly refused = signal<JudgeProblems>({});
  protected readonly notice = signal<Notice | null>(null);
  protected readonly credentials = signal<Credentials | null>(null);
  /** Also while a password is shown: anything else would replace it before it was passed on. */
  protected readonly locked = computed(() => this.busy() || this.credentials() !== null);

  /** Not the user, who is a new object each time the token is refreshed. */
  private readonly ownUid = computed(() => this.session.user()?.uid);
  private readonly rows = computed<JudgeRow[]>(() => {
    const { judges, tasks } = this.overview() ?? { judges: [], tasks: [] };
    const names = new Map(tasks.map(({ id, name }) => [id, name]));
    const own = this.ownUid();
    return judges
      .map((judge) => ({
        ...judge,
        label: judge.name || judge.email,
        roleLabel: judge.role ? ROLE_LABELS[judge.role] : 'No access',
        taskNames: judge.tasks.map((id) => names.get(id) ?? id).join(', '),
        signedIn: judge.lastSignInAt
          ? `Last signed in ${DATE.format(new Date(judge.lastSignInAt))}`
          : 'Never signed in',
        self: judge.uid === own,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });
  protected readonly active = computed(() => this.rows().filter(({ role }) => role));
  protected readonly inactive = computed(() => this.rows().filter(({ role }) => !role));

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.overview.set(await this.gateway.load());
    } catch (error) {
      console.error('loading judges failed', errorCode(error));
      // An old list would look like an answer to "did it work?".
      this.overview.set(null);
      this.failed.set(true);
    }
  }

  protected open(target: string): void {
    this.refused.set({});
    this.notice.set(null);
    this.editing.set(target);
    this.focus('app-judge-form input:not([readonly]), app-judge-form select');
  }

  protected close(): void {
    const target = this.editing();
    this.editing.set(null);
    this.focus(target === 'new' ? '[data-focus="new"]' : `[data-focus="${target}"]`);
  }

  protected async invite(request: InviteJudge): Promise<void> {
    await this.run(async () => {
      const { judge, password } = await this.gateway.invite(request);
      this.put(judge);
      if (password !== null) {
        this.show({ name: judge.name, email: judge.email, password });
        return;
      }
      const sent = (await this.gateway.sendPasswordLink(judge.email)) === 'sent';
      this.say(
        sent
          ? `${judge.name} has access. An email with a link is on its way to ${judge.email}.`
          : `${judge.name} has access, but the email wasn't sent. Use "Email a link" to try again.`,
        !sent,
      );
    });
  }

  protected async update(request: UpdateJudge): Promise<void> {
    if (
      request.role === null &&
      !this.confirm(
        `Take away the access of ${this.nameOf(request.uid)}? They are signed out within an hour. ` +
          'Their scores stay.',
      )
    ) {
      return;
    }
    await this.run(async () => {
      const { judge } = await this.gateway.update(request);
      this.put(judge);
      this.say(
        judge.role
          ? `Saved. If ${judge.name} is signed in, a new role applies after signing in again, or ` +
              'within an hour.'
          : `${judge.name} no longer has access.`,
      );
    });
  }

  protected async reset(judge: JudgeRow): Promise<void> {
    if (
      !this.confirm(
        `Reset the access of ${judge.label}? The current password stops working and they are signed ` +
          'out on every device within an hour. Scores on a device are kept, and sent when they ' +
          'sign in there again.',
      )
    ) {
      return;
    }
    await this.run(async () => {
      const { password } = await this.gateway.reset({ uid: judge.uid });
      this.show({ name: judge.label, email: judge.email, password });
    });
  }

  protected async sendLink(judge: JudgeRow): Promise<void> {
    await this.run(async () => {
      const result = await this.gateway.sendPasswordLink(judge.email);
      this.say(
        result === 'sent'
          ? `An email with a link to set a password is on its way to ${judge.email}.`
          : result === 'tooManyAttempts'
            ? 'Too many emails were sent. Wait a moment and try again.'
            : "The email couldn't be sent. Check the connection and try again.",
        result !== 'sent',
      );
    });
  }

  protected dismissPassword(): void {
    this.credentials.set(null);
    this.focus('[data-focus="new"]');
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refused.set({});
    this.notice.set(null);
    try {
      await action();
    } catch (error) {
      await this.explain(error);
    } finally {
      this.busy.set(false);
    }
  }

  private async explain(error: unknown): Promise<void> {
    const code = errorCode(error);
    console.error('changing access failed', code);
    switch (code) {
      case 'functions/already-exists':
        if (this.editing() !== 'new') {
          this.say('This judge was already invited again.', true);
          break;
        }
        this.refused.set({ email: ALREADY_LISTED });
        this.focus('[data-testid="judge-email"]');
        // Someone else may have added the judge just now. The form stays.
        await this.gateway.load().then(
          (overview) => this.overview.set(overview),
          () => undefined,
        );
        return;
      case 'functions/invalid-argument':
        this.refused.set((error as { details?: JudgeProblems }).details ?? {});
        return;
      case 'functions/failed-precondition':
      case 'functions/not-found':
        this.say((error as Error).message, true);
        break;
      case 'functions/unauthenticated':
      case 'functions/permission-denied':
        this.say('Only the head judge can do this. Sign out and in again.', true);
        return;
      default:
        // Also a lost connection: the SDK reports it as `internal`.
        this.say(UNKNOWN_RESULT, true);
    }
    await this.load();
  }

  private put(judge: JudgeAccount): void {
    this.overview.update(
      (all) => all && { ...all, judges: [...all.judges.filter((j) => j.uid !== judge.uid), judge] },
    );
  }

  private say(text: string, failed = false): void {
    this.editing.set(null);
    this.notice.set({ text, failed });
    this.focus('[data-focus="notice"]');
  }

  private show(credentials: Credentials): void {
    this.editing.set(null);
    this.credentials.set(credentials);
    this.focus('[data-focus="password"]');
  }

  private nameOf(uid: string): string {
    return this.rows().find((judge) => judge.uid === uid)?.label ?? 'this judge';
  }

  /** What was used is gone after a change, so the focus goes to what replaced it. */
  private focus(selector: string): void {
    afterNextRender(() => this.element.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  type CompetitionTask,
  type RuleChange,
  type StoredScore,
  scoringRules,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { CONFIRM } from '../ui/confirm';
import { LocalScores, type ScoreKey } from './local-scores';
import { type RemoteScore, type RunSheet, ScoreGateway } from './score-gateway';
import { ScorePage } from './score-page';

const JO = 'jo.judge@example.test';
const FIND = 'O/PRB-010';
const FINISH = 'O/PRB-050';
const CONTACT = 'O/PRB-110';
const KEY: ScoreKey = { uid: 'u1', editionId: 'e1', runId: 'r1' };

const TASK: CompetitionTask = {
  id: 'probing',
  name: 'Probing',
  timeDeductions: [{ afterSeconds: 450, percent: 10 }],
  items: [
    {
      ruleId: FIND,
      title: 'Find',
      description: 'Rule text',
      type: 'perUnit',
      points: 40,
      maxCount: 3,
      requires: null,
    },
    {
      ruleId: FINISH,
      title: 'Finish',
      description: 'd',
      type: 'yesNo',
      points: 20,
      requires: FIND,
    },
    {
      ruleId: CONTACT,
      title: 'Contact',
      description: 'd',
      type: 'penalty',
      points: -20,
      maxCount: null,
      warnAt: 3,
    },
  ],
};
const SHEET: RunSheet = {
  run: {
    id: 'r1',
    date: '2027-09-10',
    startsAt: new Date('2027-09-10T07:00:00Z'),
    endsAt: new Date('2027-09-10T07:30:00Z'),
    task: { id: 'probing', name: 'Probing' },
    team: { id: 'T01', name: 'Alpha', origin: 'Poland' },
    judges: [{ email: JO, name: 'Jo Judge' }],
  },
  task: TASK,
  rulesVersion: 1,
  changes: [],
  current: true,
  fromCache: false,
};
const NONE: RemoteScore = { score: null, pending: false, fromCache: false };

describe('ScorePage', () => {
  let sheet: (sheet: RunSheet) => void;
  let remote: (score: RemoteScore) => void;
  let refuse: (error: unknown) => void;
  let endListener: (code: string) => void;
  const confirm = vi.fn<() => boolean>();
  let ids: number;
  const user = signal<{ uid: string; email: string; role: string } | null>(null);
  const submit = vi.fn<(key: ScoreKey, score: StoredScore) => Promise<void>>();

  async function render(first: Partial<RunSheet> | null = {}, stored: RemoteScore = NONE) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CONFIRM, useValue: confirm },
        {
          provide: AuthSession,
          useValue: { user },
        },
        {
          provide: ScoreGateway,
          useValue: {
            newSubmissionId: () => `s${++ids}`,
            watchScore: (_: ScoreKey, next: typeof remote, error: typeof endListener) => {
              remote = next;
              endListener = error;
              next(stored);
              return () => undefined;
            },
            watchSheet: (_e: string, _r: string, next: typeof sheet) => {
              sheet = next;
              if (first) {
                next({ ...SHEET, ...first });
              }
              return () => undefined;
            },
            submit,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ScorePage);
    fixture.componentRef.setInput('editionId', 'e1');
    fixture.componentRef.setInput('runId', 'r1');
    document.body.replaceChildren(fixture.nativeElement);
    const settle = () => fixture.whenStable();
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const get = <T extends HTMLElement = HTMLInputElement>(id: string) =>
      el.querySelector<T>(`[data-testid="${id}"]`);
    const text = (id: string) => get(id)?.textContent?.replace(/\s+/g, ' ').trim();
    const item = (rule: string, selector: string) =>
      el.querySelector<HTMLInputElement>(`[data-rule="${rule}"] ${selector}`)!;
    const type = async (input: HTMLInputElement | null, value: string) => {
      input!.value = value;
      input!.dispatchEvent(new Event('input'));
      await settle();
    };
    const click = async (target: HTMLElement | null) => {
      target!.click();
      await settle();
    };
    const fill = async () => {
      await type(get('score-minutes'), '5');
      await type(item(FIND, 'input'), '3');
      await click(item(FINISH, '[data-testid="item-yes"]'));
    };
    const answer = async (score: RemoteScore) => {
      remote(score);
      await settle();
    };
    return { settle, get, text, item, type, click, fill, answer };
  }

  const last = () => submit.mock.calls[submit.mock.calls.length - 1][1];
  const held = (score: StoredScore, pending = false): RemoteScore => ({
    score,
    pending,
    fromCache: pending,
  });

  beforeEach(() => {
    localStorage.clear();
    confirm.mockReset().mockReturnValue(true);
    ids = 0;
    user.set({ uid: 'u1', email: 'Jo.Judge@example.test', role: 'judge' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    submit.mockReset().mockImplementation(() => new Promise((_, reject) => (refuse = reject)));
  });

  it('shows each rule, and counts the points while the judge enters them', async () => {
    const { get, text, item, type, click } = await render();
    expect(text('score-team')).toBe('Alpha');
    expect(item(FIND, 'h3').textContent).toContain(FIND);
    expect(item(FIND, '.item__worth').textContent).toBe('40 pts each, up to 3');
    expect(item(FIND, 'details').textContent).toContain('Rule text');

    await click(item(FIND, '[data-step="more"]'));
    expect(text('score-total')).toBe('Total: 40 pts');
    await type(item(FIND, 'input'), '3');
    await click(item(FINISH, '[data-testid="item-yes"]'));
    await click(item(CONTACT, '[data-step="more"]'));
    expect(text('score-total')).toBe('Total: 120 pts');
    // Exactly 7:30 is still in time.
    await type(get('score-minutes'), '7');
    await type(get('score-seconds'), '30');
    expect(text('score-total')).toBe('Total: 120 pts');
    await type(get('score-seconds'), '31');
    expect(text('score-total')).toBe('Total: 108 pts');
    expect(text('score-cut')).toBe('120 − 10% for time');
  });

  it('does not submit without feedback for lost points, and goes to the first problem', async () => {
    const { get, text, item, fill, click, type } = await render();
    await fill();
    await type(item(FIND, 'input'), '2');
    await click(get('score-submit'));

    expect(submit).not.toHaveBeenCalled();
    expect(text('score-problems')).toBe('2 things are missing.');
    expect(document.activeElement).toBe(item(FIND, 'textarea'));
    await type(item(FIND, 'textarea'), 'One was missed');
    await type(item(FINISH, 'textarea'), 'Needs all probes');
    await click(get('score-submit'));
    expect(last()).toMatchObject({ submissionId: 's1', replaces: null, result: { total: 80 } });
  });

  it('submits the whole score, waits for the server, and then says that it is sent', async () => {
    const { get, text, fill, click, answer } = await render();
    await fill();
    expect(text('score-status')).toBe('Not submitted yet');
    await click(get('score-submit'));
    expect(text('score-status')).toBe('Waiting to sync');
    expect(get('score-submit')).toBeNull();
    expect(submit).toHaveBeenCalledWith(KEY, {
      runId: 'r1',
      taskId: 'probing',
      teamId: 'T01',
      judgeUid: 'u1',
      judgeEmail: JO,
      judgeName: 'Jo Judge',
      rulesVersion: 1,
      rules: { timeDeductions: TASK.timeDeductions, items: scoringRules(TASK, 1).items },
      entries: {
        seconds: 300,
        items: [
          { ruleId: FIND, value: 3, override: null, feedback: '' },
          { ruleId: FINISH, value: 1, override: null, feedback: '' },
          { ruleId: CONTACT, value: null, override: null, feedback: '' },
        ],
      },
      result: expect.objectContaining({ net: 140, timePercent: 0, total: 140 }),
      status: 'submitted',
      submissionId: 's1',
      replaces: null,
    });

    await answer(held(last(), true));
    expect(text('score-status')).toBe('Waiting to sync');
    await answer(held(last()));
    expect(text('score-status')).toBe('Sent to the jury');
    expect(TestBed.inject(LocalScores).unsent('u1')).toEqual([]);
  });

  it('keeps a refused score, says so, and sends it again as a new submission', async () => {
    const { get, text, fill, click, answer, settle } = await render();
    await fill();
    await click(get('score-submit'));
    await answer(held(last(), true));
    refuse({ code: 'permission-denied' });
    await answer(NONE);
    await settle();

    expect(text('score-status')).toBe('Not accepted');
    expect(text('score-refused')).toContain("The jury doesn't have this score");
    expect(text('score-total')).toBe('Total: 140 pts');
    await click(get('score-submit'));
    expect(last()).toMatchObject({ submissionId: 's2', replaces: null });
  });

  it('says that nothing is on its way when the device could not queue the score', async () => {
    const { get, text, fill, click, settle } = await render({}, { ...NONE, fromCache: true });
    await fill();
    await click(get('score-submit'));
    refuse({ code: 'unavailable' });
    await vi.waitFor(async () => {
      await settle();
      expect(get('score-not-queued')).not.toBeNull();
    });
    expect(text('score-status')).toBe('Not submitted yet');
    await click(get('score-submit'));
    expect(text('score-status')).toBe('Waiting to sync');
    expect(last()).toMatchObject({ submissionId: 's2', replaces: null });
  });

  it('says that a score is refused when the judge may not even read it any more', async () => {
    const { get, text, fill, click, answer, settle } = await render();
    await fill();
    await click(get('score-submit'));
    await answer(held(last(), true));
    endListener('permission-denied');
    refuse({ code: 'permission-denied' });
    await vi.waitFor(async () => {
      await settle();
      expect(text('score-status')).toBe('Not accepted');
    });
  });

  it('hands the focus to the status when the Submit button goes away', async () => {
    const { get, fill, click } = await render();
    await fill();
    await click(get('score-submit'));
    expect(get('score-submit')).toBeNull();
    expect(document.activeElement).toBe(get('score-status'));
  });

  it('discards an accidental change to a sent score, after asking', async () => {
    const { get, text, item, fill, click, answer } = await render();
    await fill();
    await click(get('score-submit'));
    await answer(held(last()));
    expect(get('score-discard')).toBeNull();
    await click(item(CONTACT, '[data-step="more"]'));
    confirm.mockReturnValueOnce(false);
    await click(get('score-discard'));
    expect(text('score-total')).toBe('Total: 120 pts');
    await click(get('score-discard'));
    expect(text('score-total')).toBe('Total: 140 pts');
    expect(text('score-status')).toBe('Sent to the jury');
    expect(TestBed.inject(LocalScores).unsent('u1')).toEqual([]);
  });

  it('keeps a submission on its way when a later change is discarded', async () => {
    const { get, text, item, fill, click, answer } = await render();
    await fill();
    await click(get('score-submit'));
    await answer(held(last(), true));
    await click(item(CONTACT, '[data-step="more"]'));
    await click(get('score-discard'));
    expect(text('score-status')).toBe('Waiting to sync');
    refuse({ code: 'permission-denied' });
    await answer(NONE);
    expect(text('score-status')).toBe('Not accepted');
    expect(text('score-total')).toBe('Total: 140 pts');
  });

  it('does not read an emptied time as a run of no time', async () => {
    const { get, text, fill, type, click } = await render();
    await fill();
    await type(get('score-minutes'), '');
    await click(get('score-submit'));
    expect(submit).not.toHaveBeenCalled();
    expect(text('score-problems')).toBe('1 thing is missing.');
  });

  it('takes a time in seconds alone, and refuses one next to minutes', async () => {
    const { get, text, fill, type } = await render();
    await fill();
    await type(get('score-minutes'), '');
    await type(get('score-seconds'), '495');
    expect(get('score-seconds')!.value).toBe('495');
    expect(text('score-total')).toBe('Total: 126 pts');
    await type(get('score-minutes'), '8');
    expect(text('score-total')).toBe('Total: 140 pts');
    expect(TestBed.inject(LocalScores).get(KEY)?.entries.seconds).toBeNull();
  });

  it('says that a refusal arrived even when Firestore never showed the write', async () => {
    const { get, text, fill, click, settle } = await render();
    await fill();
    await click(get('score-submit'));
    refuse({ code: 'permission-denied' });
    await settle();
    await vi.waitFor(async () => {
      await settle();
      expect(text('score-status')).toBe('Not accepted');
    });
  });

  it('replaces its own score, also one still waiting', async () => {
    const { get, item, text, fill, click, type, answer } = await render();
    await fill();
    await click(get('score-submit'));
    await answer(held(last(), true));
    await type(get('score-minutes'), '6');
    expect(text('score-status')).toBe('Changes not submitted');
    expect(get('score-conflict')).toBeNull();
    await click(get('score-submit'));
    expect(last()).toMatchObject({ submissionId: 's2', replaces: 's1' });
    expect(item(FIND, 'input').value).toBe('3');
  });

  it('lets the judge choose when another device submitted meanwhile', async () => {
    const { get, text, fill, click, answer } = await render();
    await fill();
    await click(get('score-submit'));
    const mine = last();
    const theirs = {
      ...mine,
      submissionId: 'other',
      entries: { ...mine.entries, seconds: 600 },
      result: { ...mine.result, total: 126 },
    };
    refuse({ code: 'permission-denied' });
    await answer(held(theirs));
    expect(text('score-conflict')).toContain('126 pts. This device has 140 pts.');
    expect(get('score-submit')).toBeNull();

    await click(get('score-keep-mine'));
    await click(get('score-submit'));
    expect(last()).toMatchObject({ replaces: 'other', result: { total: 140 } });
  });

  it('drops its own copy when the judge takes the submitted one', async () => {
    const { get, text, fill, click, answer } = await render();
    await fill();
    await click(get('score-submit'));
    const theirs = {
      ...last(),
      submissionId: 'other',
      entries: { ...last().entries, seconds: 600 },
    };
    refuse({ code: 'permission-denied' });
    await answer(held(theirs));
    await click(get('score-use-stored'));
    expect(get('score-minutes')!.value).toBe('10');
    expect(text('score-status')).toBe('Sent to the jury');
  });

  it('has the entries back after a reload, before anything loads', async () => {
    const { fill } = await render();
    await fill();
    TestBed.resetTestingModule();
    const { get, text } = await render(null, { ...NONE, fromCache: true });
    expect(text('score-total')).toBe('Total: 140 pts');
    expect(get('score-submit')).not.toBeNull();
  });

  it('takes points off without a minus, and lets the judge set the points', async () => {
    const { text, item, type, click } = await render();
    await click(item(CONTACT, '[data-testid="item-change-points"]'));
    await type(item(CONTACT, '[data-testid="item-override"]'), '5');
    expect(text('score-total')).toBe('Total: −5 pts');
    await click(item(CONTACT, '[data-testid="item-calculated"]'));
    expect(text('score-total')).toBe('Total: 0 pts');
    expect(item(CONTACT, '[data-testid="item-override"]')).toBeNull();
  });

  it('says when the task main judge has to decide', async () => {
    const { item, type } = await render();
    await type(item(CONTACT, 'input'), '2');
    expect(item(CONTACT, '[data-testid="item-warning"]')).toBeNull();
    await type(item(CONTACT, 'input'), '3');
    expect(item(CONTACT, '[data-testid="item-warning"]').textContent).toContain('task main judge');
  });

  describe('after a rule change', () => {
    const cheaper: CompetitionTask = {
      ...TASK,
      items: TASK.items.map((item) => (item.ruleId === FIND ? { ...item, points: 30 } : item)),
    } as CompetitionTask;
    const changed = (decision: RuleChange['decision']) => ({
      ...SHEET,
      task: cheaper,
      rulesVersion: 2,
      changes: [{ ...scoringRules(cheaper, 2), decision }],
    });

    it.each([
      ['keep', 'Total: 140 pts', 1],
      ['recalculate', 'Total: 110 pts', 2],
    ] as const)('a given score follows "%s", also when sent again', async (decision, total, v) => {
      const { get, text, fill, click, type, answer, settle } = await render();
      await fill();
      await click(get('score-submit'));
      await answer(held(last()));
      sheet(changed(decision));
      await settle();
      expect(text('score-total')).toBe(total);
      await type(get('score-minutes'), '6');
      await click(get('score-submit'));
      expect(last().rulesVersion).toBe(v);
    });

    it('a draft follows the task', async () => {
      const { text, fill, settle } = await render();
      await fill();
      sheet(changed('keep'));
      await settle();
      expect(text('score-total')).toBe('Total: 110 pts');
    });
  });

  it.each([
    ['another competition', { current: false }, 'Another competition was imported'],
    ['a deleted run', { run: null, task: null }, 'This run was deleted'],
    ['another judge', { run: { ...SHEET.run!, judges: [] } }, "You're no longer a judge"],
  ])('keeps the entries and says why they cannot be sent: %s', async (_case, change, reason) => {
    const { get, text, item, fill, settle } = await render();
    await fill();
    sheet({ ...SHEET, ...change });
    await settle();
    expect(text('score-blocked')).toContain(reason);
    expect(text('score-blocked')).toContain('It stays on this device');
    expect(text('score-total')).toBe('Total: 140 pts');
    expect(item(FIND, 'input').disabled).toBe(true);
    expect(get('score-submit')).toBeNull();
  });

  describe('with another judge on the run', () => {
    const GINA = { email: 'gina.google@example.test', name: 'Gina Google' };
    const judges = [{ email: JO, name: 'Jo Judge' }, GINA];

    it('names them, and says that the scores are separate', async () => {
      const { text } = await render({ run: { ...SHEET.run!, judges } });
      expect(text('score-other-judge')).toBe(
        "Gina Google scores this run too. You don't see each other's scores.",
      );
    });

    it('leaves them nothing when they sign in while the page is open in another tab', async () => {
      const { get, text, settle, type, click } = await render({ run: { ...SHEET.run!, judges } });
      // Not a time yet, so only this page has it.
      await type(get('score-seconds'), '45');
      await click(get('score-submit'));
      expect(get('score-problems')).not.toBeNull();

      user.set({ uid: 'u2', email: GINA.email, role: 'judge' });
      await settle();
      sheet({ ...SHEET, run: { ...SHEET.run!, judges } });
      await settle();
      expect(text('score-other-judge')).toContain('Jo Judge scores this run too.');
      expect(get('score-seconds')!.value).toBe('');
      expect(get('score-problems')).toBeNull();

      await type(get('score-minutes'), '8');
      const { entries } = TestBed.inject(LocalScores).get({ ...KEY, uid: 'u2' })!;
      expect(entries.seconds).toBe(480);
    });

    it('does not tell them about a score of the first that could not be sent', async () => {
      const { get, settle, fill, click } = await render({ run: { ...SHEET.run!, judges } });
      await fill();
      await click(get('score-submit'));
      user.set({ uid: 'u2', email: GINA.email, role: 'judge' });
      await settle();
      sheet({ ...SHEET, run: { ...SHEET.run!, judges } });
      refuse(new Error('the queue is full'));
      await settle();
      expect(get('score-team')).not.toBeNull();
      expect(get('score-not-queued')).toBeNull();
      // Jo finds it, not submitted.
      expect(TestBed.inject(LocalScores).get(KEY)?.changed).toBe(true);
    });

    it('says nothing on a run with one judge', async () => {
      const { get } = await render();
      expect(get('score-team')).not.toBeNull();
      expect(get('score-other-judge')).toBeNull();
    });

    it('says nothing any more once the judge is taken off the run', async () => {
      const { get, type, settle } = await render({ run: { ...SHEET.run!, judges } });
      await type(get('score-minutes'), '5');
      sheet({ ...SHEET, run: { ...SHEET.run!, judges: [GINA] } });
      await settle();
      expect(get('score-blocked')).not.toBeNull();
      expect(get('score-other-judge')).toBeNull();
    });
  });

  it('does not offer a form to someone who is not a judge of the run', async () => {
    const { get } = await render({ run: { ...SHEET.run!, judges: [] } });
    expect(get('score-not-assigned')).not.toBeNull();
    expect(get('score-submit')).toBeNull();
  });
});

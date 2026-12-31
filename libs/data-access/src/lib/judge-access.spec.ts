import {
  MAX_JUDGE_TASKS,
  parseInvite,
  parseReset,
  parseUpdate,
  tasksOfClaim,
} from './judge-access';

const INVITE = {
  email: ' New.Judge@Example.test ',
  name: ' New Judge ',
  role: 'judge',
  tasks: ['probing', 'probing', 'traverse'],
  access: 'link',
};

describe('parseInvite', () => {
  it('cleans the request: a lowercase email, no spaces around, each task once', () => {
    expect(parseInvite(INVITE)).toEqual({
      ok: true,
      value: {
        email: 'new.judge@example.test',
        name: 'New Judge',
        role: 'judge',
        tasks: ['probing', 'traverse'],
        access: 'link',
      },
    });
  });

  it('names every field that is wrong', () => {
    const result = parseInvite({ email: 'nobody', name: ' ', role: 'admin', access: 'fax' });

    expect(result.ok === false && Object.keys(result.problems).sort()).toEqual([
      'access',
      'email',
      'name',
      'role',
    ]);
  });

  it.each([null, undefined, 'text', 7, []])('refuses %s as a request', (input) => {
    expect(parseInvite(input).ok).toBe(false);
  });

  it('drops the tasks of a head judge, who is responsible for all', () => {
    const result = parseInvite({ ...INVITE, role: 'headJudge' });

    expect(result.ok && result.value.tasks).toEqual([]);
  });

  it.each([
    ['an ID that is not a task ID', ['a b']],
    ['something else than a list', 'probing'],
    ['more than fit in the claims', Array.from({ length: MAX_JUDGE_TASKS + 1 }, (_, i) => `t${i}`)],
  ])('refuses tasks: %s', (_, tasks) => {
    const result = parseInvite({ ...INVITE, tasks });

    expect(result.ok === false && Object.keys(result.problems)).toEqual(['tasks']);
  });

  it('keeps the most tasks with the longest IDs within the 1000 bytes of claims', () => {
    const tasks = Array.from({ length: MAX_JUDGE_TASKS }, (_, i) => `${i}`.padEnd(40, 'x'));
    const result = parseInvite({ ...INVITE, role: 'taskMainJudge', tasks });

    expect(result.ok && result.value.tasks).toHaveLength(MAX_JUDGE_TASKS);
    expect(JSON.stringify({ role: 'taskMainJudge', tasks }).length).toBeLessThan(1000);
  });
});

describe('parseUpdate', () => {
  it('accepts no role, which takes the access and the tasks away', () => {
    expect(parseUpdate({ uid: 'u1', name: 'Jo', role: null, tasks: ['probing'] })).toEqual({
      ok: true,
      value: { uid: 'u1', name: 'Jo', role: null, tasks: [] },
    });
  });

  it('refuses a missing role, so that a faulty request takes nothing away', () => {
    expect(parseUpdate({ uid: 'u1', name: 'Jo', tasks: [] }).ok).toBe(false);
  });
});

describe('parseReset', () => {
  it('needs an account', () => {
    expect(parseReset({ uid: 'u1' })).toEqual({ ok: true, value: { uid: 'u1' } });
    expect(parseReset({}).ok).toBe(false);
  });
});

describe('tasksOfClaim', () => {
  it('reads a claim, and anything unreadable as no tasks', () => {
    expect(tasksOfClaim(['probing', 7])).toEqual(['probing']);
    expect(tasksOfClaim('probing')).toEqual([]);
    expect(tasksOfClaim(undefined)).toEqual([]);
  });
});

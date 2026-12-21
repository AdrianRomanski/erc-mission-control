import { isJudgeRole, JUDGE_ROLES, ROLE_LABELS } from './roles';

describe('isJudgeRole', () => {
  it.each(JUDGE_ROLES)('accepts %s', (role) => {
    expect(isJudgeRole(role)).toBe(true);
  });

  it.each([null, undefined, '', 'admin', 'Judge', 'headjudge', 1, {}, ['judge']])(
    'rejects %j',
    (value) => {
      expect(isJudgeRole(value)).toBe(false);
    },
  );
});

describe('ROLE_LABELS', () => {
  it('has a label for every role', () => {
    expect(ROLE_LABELS).toEqual({
      judge: 'Judge',
      taskMainJudge: 'Task main judge',
      headJudge: 'Head judge',
    });
  });
});

// Role contract shared by the client, Firestore rules and the seed script.
// Erasable TypeScript only (no enum, namespace or parameter properties):
// tools/seed-judges loads this file through Node's built-in type stripping.
// The role travels as the `role` custom claim on the Firebase ID token.

export const JUDGE_ROLES = ['judge', 'taskMainJudge', 'headJudge'] as const;

export type JudgeRole = (typeof JUDGE_ROLES)[number];

export const ROLE_LABELS: Record<JudgeRole, string> = {
  judge: 'Judge',
  taskMainJudge: 'Task main judge',
  headJudge: 'Head judge',
};

export function isJudgeRole(value: unknown): value is JudgeRole {
  return typeof value === 'string' && (JUDGE_ROLES as readonly string[]).includes(value);
}

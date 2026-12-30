import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { UserRecord } from 'firebase-admin/auth';
import { describe, expect, it } from 'vitest';

import { toJudge } from './judges';

function user(fields: object): UserRecord {
  return { uid: 'u1', email: 'jo@example.test', metadata: {}, ...fields } as unknown as UserRecord;
}

describe('toJudge', () => {
  it('says when a judge has never signed in', () => {
    expect(toJudge(user({ displayName: 'Jo', customClaims: { role: 'judge' } }))).toEqual({
      uid: 'u1',
      email: 'jo@example.test',
      name: 'Jo',
      role: 'judge',
      tasks: [],
      lastSignInAt: null,
    });
  });

  it('gives the last sign-in as an ISO time', () => {
    const metadata = { lastSignInTime: 'Wed, 30 Dec 2026 10:00:00 GMT' };

    expect(toJudge(user({ metadata })).lastSignInAt).toBe('2026-12-30T10:00:00.000Z');
  });

  it('reads an unknown role as no access', () => {
    expect(toJudge(user({ customClaims: { role: 'admin' } })).role).toBeNull();
  });
});

describe('the shared contract', () => {
  it('imports nothing but its own two files, which are the inputs in project.json', () => {
    const lib = resolve(import.meta.dirname, '../../../libs/data-access/src/lib');
    const imports = ['judge-access.ts', 'roles.ts'].flatMap((file) =>
      [...readFileSync(resolve(lib, file), 'utf8').matchAll(/from '([^']+)'/g)].map((m) => m[1]),
    );

    expect(imports).toEqual(['./roles']);
  });
});

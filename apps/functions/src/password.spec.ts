import { describe, expect, it } from 'vitest';

import { createPassword } from './password';

describe('createPassword', () => {
  it('gives three groups of four characters that are hard to mistake', () => {
    for (let i = 0; i < 200; i++) {
      expect(createPassword()).toMatch(/^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){2}$/);
    }
  });

  it('does not repeat itself', () => {
    expect(new Set(Array.from({ length: 200 }, createPassword)).size).toBe(200);
  });
});

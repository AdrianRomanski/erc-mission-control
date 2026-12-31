import { randomInt } from 'node:crypto';

/** Without characters that are mistaken for each other when read out or copied: 0 o, 1 i l. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const GROUPS = 3;
const GROUP_LENGTH = 4;

/** A password to read out on site, e.g. `k7mp-x2wd-9hqa`: 12 random characters, about 59 bits. */
export function createPassword(): string {
  return Array.from({ length: GROUPS }, () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
  ).join('-');
}

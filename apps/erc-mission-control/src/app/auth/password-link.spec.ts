import { passwordLinkError } from './password-link';

// The email itself, with its way back to the app, is covered by judges.spec.ts in the offline e2e.
describe('passwordLinkError', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    // The same answer as for an account.
    ['auth/user-not-found', 'sent'],
    ['auth/network-request-failed', 'offline'],
    ['auth/too-many-requests', 'tooManyAttempts'],
    ['auth/unauthorized-continue-uri', 'unknown'],
    [undefined, 'unknown'],
  ] as const)('%s gives %s', (code, result) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(passwordLinkError(code)).toBe(result);
  });
});

import { errorCode } from './error-code';

describe('errorCode', () => {
  it('reads the code of a Firebase error', () => {
    expect(errorCode({ code: 'permission-denied' })).toBe('permission-denied');
  });

  it.each([null, undefined, 'unavailable', new Error('x'), { code: 7 }])(
    'has none for %s',
    (error) => expect(errorCode(error)).toBeUndefined(),
  );
});

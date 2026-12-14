import { describe, expect, it } from 'vitest';

import { version } from '../package.json';
import { healthHandler, type HealthResponse } from './health';

function fakeResponse() {
  const recorded: { statusCode?: number; body?: unknown; headers: Record<string, string> } = {
    headers: {},
  };
  const res: HealthResponse = {
    set(field, value) {
      recorded.headers[field] = value;
      return res;
    },
    status(code) {
      recorded.statusCode = code;
      return res;
    },
    json(body) {
      recorded.body = body;
      return res;
    },
  };
  return { res, recorded };
}

describe('healthHandler', () => {
  it('answers GET with 200 and the status/version body', () => {
    const { res, recorded } = fakeResponse();

    healthHandler({ method: 'GET' }, res);

    expect(recorded.statusCode).toBe(200);
    expect(recorded.body).toEqual({ status: 'ok', version });
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('rejects POST with 405 and an Allow: GET header', () => {
    const { res, recorded } = fakeResponse();

    healthHandler({ method: 'POST' }, res);

    expect(recorded.statusCode).toBe(405);
    expect(recorded.headers['Allow']).toBe('GET');
  });
});

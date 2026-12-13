import { describe, expect, it } from 'vitest';

// Served by the Functions emulator from the built bundle in dist/apps/functions
// (firebase.functions-test.json, demo project, port 5101).
const HEALTH_URL = 'http://127.0.0.1:5101/demo-erc-mission-control/europe-central2/health';

describe('health function (emulator)', () => {
  it('answers GET with 200 and status ok', async () => {
    const response = await fetch(HEALTH_URL);

    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; version: string };
    expect(body.status).toBe('ok');
    expect(typeof body.version).toBe('string');
  });

  it('rejects POST with 405 and an Allow: GET header', async () => {
    const response = await fetch(HEALTH_URL, { method: 'POST' });

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
  });
});

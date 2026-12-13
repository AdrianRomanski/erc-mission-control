import { onRequest } from 'firebase-functions/https';

import { version } from '../package.json';

/** The parts of the HTTP request the handler reads; the real `https.Request` satisfies it. */
export interface HealthRequest {
  method: string;
}

/** The parts of the HTTP response the handler writes; the real Express response satisfies it. */
export interface HealthResponse {
  set(field: string, value: string): unknown;
  status(code: number): HealthResponse;
  json(body: unknown): unknown;
}

export interface HealthBody {
  status: 'ok';
  version: string;
}

/**
 * Liveness probe for the Functions runtime. Public and harmless by design:
 * no data access, no secrets, only the bundled version string.
 */
export function healthHandler(req: HealthRequest, res: HealthResponse): void {
  if (req.method !== 'GET') {
    res.set('Allow', 'GET');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }
  const body: HealthBody = { status: 'ok', version };
  res.status(200).json(body);
}

export const health = onRequest(healthHandler);

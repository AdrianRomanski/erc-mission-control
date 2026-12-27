import { workspaceRoot } from '@nx/devkit';
import { type Page, expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { E2E_EDITION, VISUAL_TIMEZONE, seedCompetition, withFirestore } from './schedule-fixture';
import { RUN_1, fillScore, freezeDay, signInAsJo, storedScores } from './score-steps';

/**
 * The app opens and scores a run with no network at all. It has its own app server, which the test
 * really stops: only then is it certain that the page came from the device.
 */

const APP = join(workspaceRoot, 'dist/apps/erc-mission-control-emulator/browser');
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

test.use({ serviceWorkers: 'allow', timezoneId: VISUAL_TIMEZONE });

let server: Server;
let origin: string;

function stopServer(): Promise<unknown> {
  server.closeAllConnections();
  return new Promise((done) => server.close(done));
}

test.beforeEach(async () => {
  await withFirestore(seedCompetition);
  server = createServer(async ({ url }, response) => {
    const path = normalize(new URL(url ?? '/', 'http://localhost').pathname);
    const file = extname(path) ? path : '/index.html';
    try {
      const body = await readFile(join(APP, file));
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, 'localhost', done));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

test.afterEach(async () => {
  if (server.listening) {
    await stopServer();
  }
});

/** Signs in online and leaves every file and what scoring needs on the device. */
async function prepareDevice(page: Page): Promise<void> {
  await freezeDay(page);
  await signInAsJo(page, origin);
  // Every file is on the device once the worker controls a page and its cache is filled.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByTestId('next-team-name')).toHaveText('Rover Team Alpha');
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('the app opens the next morning, with an expired token and no network', async ({
  page,
  context,
}) => {
  await prepareDevice(page);
  await stopServer();
  await context.setOffline(true);
  await page.close();

  const reopened = await context.newPage();
  // ID tokens last an hour of real time.
  await reopened.clock.setFixedTime(new Date(Date.now() + 12 * 60 * 60_000));
  await reopened.goto(`${origin}/score/${E2E_EDITION.id}/${RUN_1}`);
  await fillScore(reopened);
  await reopened.getByTestId('score-submit').click();
  await expect(reopened.getByTestId('score-status')).toHaveText('Waiting to sync');
});

test('the app opens without a network, and a run never opened before is scored', async ({
  page,
  context,
}) => {
  await prepareDevice(page);

  await stopServer();
  await context.setOffline(true);
  await page.close();
  const reopened = await context.newPage();
  await freezeDay(reopened);
  await reopened.goto(origin);
  await reopened.getByTestId('next-team').getByTestId('score-link').click();
  await fillScore(reopened);
  await reopened.getByTestId('score-submit').click();
  await expect(reopened.getByTestId('score-status')).toHaveText('Waiting to sync');
  expect(await storedScores()).toHaveLength(0);

  await context.setOffline(false);
  await expect(reopened.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 60_000,
  });
  expect(await storedScores()).toHaveLength(1);
});

import { TestBed } from '@angular/core/testing';
import { FIREBASE_APP, provideFirebaseClient } from '@erc-mission-control/data-access';
import { deleteApp } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';
import { FUNCTIONS } from './index';

describe('FUNCTIONS', () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await deleteApp(TestBed.inject(FIREBASE_APP));
  });

  it('calls the Warsaw region of the emulator', async () => {
    const fetched = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({ result: 'pong' }),
    );
    vi.stubGlobal('fetch', fetched);
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseClient({
          firebase: { projectId: 'demo-functions-spec', apiKey: 'demo-key', appId: 'demo-app' },
          emulators: { functions: { host: '127.0.0.1', port: 5190 } },
        }),
      ],
    });

    const { data } = await httpsCallable(TestBed.inject(FUNCTIONS), 'ping')();

    expect(data).toBe('pong');
    expect(fetched.mock.calls[0][0]).toBe(
      'http://127.0.0.1:5190/demo-functions-spec/europe-central2/ping',
    );
  });
});

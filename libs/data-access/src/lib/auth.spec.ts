import { TestBed } from '@angular/core/testing';
import { deleteApp } from 'firebase/app';
import { Auth } from 'firebase/auth';
import { AUTH } from './auth';
import { FIREBASE_APP, provideFirebaseClient } from './firebase-app';

describe('AUTH', () => {
  let auth: Auth | undefined;

  afterEach(async () => {
    if (auth) {
      await deleteApp(auth.app);
      auth = undefined;
    }
  });

  it('creates Auth on the shared app and connects it to the emulator', () => {
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseClient({
          firebase: { projectId: 'demo-data-access-spec', apiKey: 'demo-key', appId: 'demo-app' },
          emulators: { auth: { host: '127.0.0.1', port: 9190 } },
        }),
      ],
    });

    auth = TestBed.inject(AUTH);

    expect(auth.app).toBe(TestBed.inject(FIREBASE_APP));
    expect(auth.app.options.projectId).toBe('demo-data-access-spec');
    expect(auth.emulatorConfig).toMatchObject({
      protocol: 'http',
      host: '127.0.0.1',
      port: 9190,
    });
  });

  it('leaves Auth on the real backend when no emulator is configured', () => {
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseClient({
          firebase: { projectId: 'demo-data-access-spec', apiKey: 'demo-key', appId: 'demo-app' },
        }),
      ],
    });

    auth = TestBed.inject(AUTH);

    expect(auth.emulatorConfig).toBeNull();
  });

  it('returns the same instance on repeated injection', () => {
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseClient({
          firebase: { projectId: 'demo-data-access-spec', apiKey: 'demo-key', appId: 'demo-app' },
        }),
      ],
    });

    auth = TestBed.inject(AUTH);

    expect(TestBed.inject(AUTH)).toBe(auth);
  });
});

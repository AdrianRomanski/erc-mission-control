import { TestBed } from '@angular/core/testing';
import { FIREBASE_APP, provideFirebaseClient } from '@erc-mission-control/data-access';
import { deleteApp } from 'firebase/app';
import { Firestore } from 'firebase/firestore';
import { FIRESTORE } from './index';

describe('FIRESTORE', () => {
  let firestore: Firestore | undefined;

  afterEach(async () => {
    if (firestore) {
      await deleteApp(firestore.app);
      firestore = undefined;
    }
  });

  it('creates Firestore on the shared app and connects it to the emulator', () => {
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseClient({
          firebase: { projectId: 'demo-data-access-spec', apiKey: 'demo-key', appId: 'demo-app' },
          emulators: { firestore: { host: '127.0.0.1', port: 8180 } },
        }),
      ],
    });

    firestore = TestBed.inject(FIRESTORE);

    expect(firestore).toBeInstanceOf(Firestore);
    expect(firestore.app).toBe(TestBed.inject(FIREBASE_APP));
    expect(firestore.app.options.projectId).toBe('demo-data-access-spec');
    expect(firestore.toJSON()).toMatchObject({
      settings: { host: '127.0.0.1:8180', ssl: false },
    });
  });

  it('returns the same instance on repeated injection', () => {
    TestBed.configureTestingModule({
      providers: [provideFirebaseClient({ firebase: { projectId: 'demo-data-access-spec' } })],
    });

    firestore = TestBed.inject(FIRESTORE);

    expect(TestBed.inject(FIRESTORE)).toBe(firestore);
  });
});

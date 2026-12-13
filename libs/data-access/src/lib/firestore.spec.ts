import { TestBed } from '@angular/core/testing';
import { deleteApp } from 'firebase/app';
import { Firestore } from 'firebase/firestore';
import { FIRESTORE, provideFirestoreClient } from './firestore';

describe('provideFirestoreClient', () => {
  let firestore: Firestore | undefined;

  afterEach(async () => {
    if (firestore) {
      await deleteApp(firestore.app);
      firestore = undefined;
    }
  });

  it('creates Firestore for the configured project and connects it to the emulator', () => {
    TestBed.configureTestingModule({
      providers: [
        provideFirestoreClient({
          firebase: { projectId: 'demo-data-access-spec', apiKey: 'demo-key', appId: 'demo-app' },
          emulator: { host: '127.0.0.1', port: 8180 },
        }),
      ],
    });

    firestore = TestBed.inject(FIRESTORE);

    expect(firestore).toBeInstanceOf(Firestore);
    expect(firestore.app.options.projectId).toBe('demo-data-access-spec');
    expect(firestore.toJSON()).toMatchObject({
      settings: { host: '127.0.0.1:8180', ssl: false },
    });
  });

  it('returns the same instance on repeated injection', () => {
    TestBed.configureTestingModule({
      providers: [provideFirestoreClient({ firebase: { projectId: 'demo-data-access-spec' } })],
    });

    firestore = TestBed.inject(FIRESTORE);

    expect(TestBed.inject(FIRESTORE)).toBe(firestore);
  });
});

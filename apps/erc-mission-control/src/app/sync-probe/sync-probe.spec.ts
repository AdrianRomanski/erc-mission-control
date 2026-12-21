import { TestBed } from '@angular/core/testing';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  Firestore,
  disableNetwork,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import { SyncProbe } from './sync-probe';

describe('SyncProbe', () => {
  let firestore: Firestore;

  beforeEach(async () => {
    // Stand-in for the app's FIRESTORE: an in-memory, network-disabled instance, so the
    // spec needs no emulator and every write stays pending in the local cache.
    const app = initializeApp(
      { projectId: 'demo-sync-probe-spec' },
      `sync-probe-spec-${Math.random()}`,
    );
    firestore = initializeFirestore(app, { localCache: memoryLocalCache() });
    await disableNetwork(firestore);

    await TestBed.configureTestingModule({
      imports: [SyncProbe],
      providers: [{ provide: FIRESTORE, useValue: firestore }],
    }).compileComponents();
  });

  afterEach(async () => {
    TestBed.resetTestingModule();
    await deleteApp(firestore.app);
  });

  it('renders the probe controls', async () => {
    const fixture = TestBed.createComponent(SyncProbe);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[data-testid="probe-id"]')).not.toBeNull();
    expect(compiled.querySelector('[data-testid="probe-write"]')).not.toBeNull();
  });

  it('shows a written probe as pending while the write is unacknowledged', async () => {
    const fixture = TestBed.createComponent(SyncProbe);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    compiled.querySelector<HTMLInputElement>('[data-testid="probe-id"]')!.value = 'p1';
    compiled.querySelector<HTMLButtonElement>('[data-testid="probe-write"]')!.click();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        compiled.querySelector('[data-testid="probe-row-p1"]')?.getAttribute('data-state'),
      ).toBe('pending');
    });
  });
});

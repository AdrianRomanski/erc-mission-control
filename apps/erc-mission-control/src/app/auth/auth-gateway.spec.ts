import { TestBed } from '@angular/core/testing';
import { AUTH, provideFirebaseClient } from '@erc-mission-control/data-access';
import { deleteApp } from 'firebase/app';
import type { User } from 'firebase/auth';
import { AuthGateway } from './auth-gateway';

describe('AuthGateway', () => {
  afterEach(async () => {
    await deleteApp(TestBed.inject(AUTH).app);
  });

  it('wraps the app Auth instance and reports a signed-out start', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseClient({
          firebase: { projectId: 'demo-auth-gateway-spec', apiKey: 'demo-key', appId: 'demo-app' },
        }),
      ],
    });
    const gateway = TestBed.inject(AuthGateway);

    await gateway.authStateReady();
    const first = await new Promise<User | null>((resolve) => {
      const unsubscribe = gateway.onIdTokenChanged((user) => {
        unsubscribe();
        resolve(user);
      });
    });

    expect(first).toBeNull();
    expect(TestBed.inject(AUTH).currentUser).toBeNull();
  });
});

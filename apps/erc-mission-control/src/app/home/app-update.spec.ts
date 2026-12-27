import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { UpdateNotice } from './app-update';

describe('UpdateNotice', () => {
  const versionUpdates = new Subject<{ type: string }>();
  const checkForUpdate = vi.fn<() => Promise<boolean>>();

  async function render(isEnabled = true) {
    TestBed.configureTestingModule({
      providers: [{ provide: SwUpdate, useValue: { isEnabled, versionUpdates, checkForUpdate } }],
    });
    const fixture = TestBed.createComponent(UpdateNotice);
    await fixture.whenStable();
    const notice = () => fixture.nativeElement.querySelector('[data-testid="update-ready"]');
    return { fixture, notice };
  }

  beforeEach(() => {
    checkForUpdate.mockReset().mockResolvedValue(false);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  });
  afterEach(() => vi.restoreAllMocks());

  it('offers a new version once it is on the device', async () => {
    const { fixture, notice } = await render();
    versionUpdates.next({ type: 'VERSION_DETECTED' });
    await fixture.whenStable();
    expect(notice()).toBeNull();
    versionUpdates.next({ type: 'VERSION_READY' });
    await fixture.whenStable();
    expect(notice()).not.toBeNull();
  });

  it('asks again when the judge returns to the app, and says nothing offline', async () => {
    checkForUpdate.mockRejectedValue(new Error('offline'));
    const { fixture, notice } = await render();
    document.dispatchEvent(new Event('visibilitychange'));
    await fixture.whenStable();
    expect(checkForUpdate).toHaveBeenCalledTimes(2);
    expect(notice()).toBeNull();
  });

  it('does nothing in a build without a service worker', async () => {
    await render(false);
    expect(checkForUpdate).not.toHaveBeenCalled();
  });
});

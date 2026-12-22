import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TestBed } from '@angular/core/testing';
import { Loader } from './loader';

/**
 * The test runner (Nx / Angular unit-test builder) runs from the workspace root, so the path is
 * workspace-relative: the spec is bundled, so its own location can't be used.
 */
const INDEX_HTML = resolve('apps/erc-mission-control/src/index.html');

function readIndexHtml(): string {
  if (!existsSync(INDEX_HTML)) {
    throw new Error(
      `index.html not found at ${INDEX_HTML}: run the tests from the workspace root ` +
        '(npx nx test erc-mission-control).',
    );
  }
  return readFileSync(INDEX_HTML, 'utf8');
}

describe('Loader', () => {
  async function render() {
    await TestBed.configureTestingModule({ imports: [Loader] }).compileComponents();
    const fixture = TestBed.createComponent(Loader);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('is a polite status with the app name and a loading text', async () => {
    const el = await render();

    expect(el.getAttribute('role')).toBe('status');
    expect(el.getAttribute('aria-live')).toBe('polite');
    expect(el.textContent).toContain('ERC Mission Control');
    expect(el.textContent).toContain('Loading…');
  });

  it('hides the spinner from assistive technology', async () => {
    const el = await render();

    expect(el.querySelector('.app-loader__spinner')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('matches the static pre-boot loader in index.html, so the handoff is seamless', async () => {
    const el = await render();
    const indexHtml = readIndexHtml();
    const boot = new DOMParser()
      .parseFromString(indexHtml, 'text/html')
      .querySelector('app-root > .app-loader');
    // Compare structure only: tag, class and text of each child, plus the host's ARIA.
    const shape = (root: Element) =>
      [...root.children].map((c) => `${c.tagName}.${c.className}:${c.textContent?.trim()}`);

    expect(boot).not.toBeNull();
    expect(boot!.getAttribute('role')).toBe(el.getAttribute('role'));
    expect(boot!.getAttribute('aria-live')).toBe(el.getAttribute('aria-live'));
    expect(shape(boot!)).toEqual(shape(el));
  });
});

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Page, PageWidth } from './page';

@Component({
  imports: [Page],
  template: `<main appPage [width]="width()"><p>Content</p></main>`,
})
class Host {
  readonly width = signal<PageWidth>('narrow');
}

describe('Page', () => {
  async function render(width: PageWidth) {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.width.set(width);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it.each<[PageWidth, PageWidth]>([
    ['narrow', 'wide'],
    ['wide', 'narrow'],
  ])('sets the %s max-width class', async (width, other) => {
    const el = await render(width);

    const main = el.querySelector('main')!;
    expect(main.classList).toContain('app-page');
    expect(main.classList).toContain(`app-page--${width}`);
    expect(main.classList).not.toContain(`app-page--${other}`);
  });

  it('projects its content without adding a section', async () => {
    const el = await render('narrow');

    expect(el.querySelector('main p')?.textContent).toBe('Content');
    expect(el.querySelector('section')).toBeNull();
  });
});

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SectionLink } from './section-link';

@Component({
  imports: [SectionLink],
  template: `<nav><a appSectionLink href="/teams" aria-current="page">Teams</a></nav>`,
})
class Host {}

describe('SectionLink', () => {
  it('stays a link and keeps the current marker', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;

    expect(link.classList).toContain('app-section-link');
    expect(link.getAttribute('href')).toBe('/teams');
    expect(link.getAttribute('aria-current')).toBe('page');
  });
});

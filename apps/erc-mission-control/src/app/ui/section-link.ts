import { Component } from '@angular/core';

/**
 * A link to one section of a page, inside a `<nav>`. The consumer sets `aria-current="page"` on the
 * current one (`routerLinkActive` with `ariaCurrentWhenActive`), which also styles it.
 */
@Component({
  selector: 'a[appSectionLink]',
  template: '<ng-content />',
  styleUrl: './section-link.scss',
  host: { class: 'app-section-link' },
})
export class SectionLink {}

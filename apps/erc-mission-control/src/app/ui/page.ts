import { Component, input } from '@angular/core';

export type PageWidth = 'narrow' | 'wide';

/** The page container for every view: a centred, padded `<main>` of a fixed max width. */
@Component({
  selector: 'main[appPage]',
  template: '<ng-content />',
  styleUrl: './page.scss',
  host: {
    class: 'app-page',
    '[class.app-page--narrow]': "width() === 'narrow'",
    '[class.app-page--wide]': "width() === 'wide'",
  },
})
export class Page {
  readonly width = input<PageWidth>('narrow');
}

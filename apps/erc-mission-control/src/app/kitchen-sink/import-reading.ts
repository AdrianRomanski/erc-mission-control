import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { CompetitionGateway } from '../competition/competition-gateway';
import { CompetitionImport } from '../competition/competition-import';
import { ImportPreview } from '../competition/import-preview';
import { ImportProblems } from '../competition/import-problems';
import { Button } from '../ui/button';
import { Page } from '../ui/page';

/** The import view held in its loading state, which normally lasts a moment. */
@Component({
  selector: 'app-ks-import-reading',
  imports: [Button, ImportPreview, ImportProblems, Page, RouterLink],
  templateUrl: '../competition/competition-import.html',
  styleUrl: '../competition/competition-import.scss',
  providers: [
    { provide: AuthSession, useValue: { user: signal(null) } },
    { provide: CompetitionGateway, useValue: { currentEditionName: async () => null } },
  ],
})
export class KsImportReading extends CompetitionImport {
  constructor() {
    super();
    this.state.set({ kind: 'reading' });
  }
}

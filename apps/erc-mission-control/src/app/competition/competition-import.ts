import { Component, type ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type Competition,
  type ImportProblem,
  parseCompetition,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { CONFIRM } from '../auth/sign-out';
import { Button } from '../ui/button';
import { Page } from '../ui/page';
import { CompetitionGateway } from './competition-gateway';
import { ImportPreview } from './import-preview';
import { ImportProblems } from './import-problems';
import { TEMPLATE_FILE_NAME, XLSX_MIME, buildTemplate } from './template';
import { XlsxError, readXlsx } from './xlsx';

export const MAX_FILE_BYTES = 5_000_000;
export const SCORES_CONFIRMATION =
  'Judges have already scored in the current competition. Those scores stay with it, and scores ' +
  "still waiting on a judge's phone won't be accepted any more. Import anyway?";

type ImportState =
  | { kind: 'choose' }
  | { kind: 'reading' }
  | { kind: 'rejected'; fileName: string; message: string | null; problems: ImportProblem[] }
  | {
      kind: 'preview';
      fileName: string;
      competition: Competition;
      /** Kept across retries, so trying again can never import the file twice. */
      editionId: string;
      importing: boolean;
      error: string | null;
    }
  | { kind: 'done'; name: string };

/**
 * Competition import for the head judge (FR-001): template download, file check, preview, and the
 * import itself as a new edition.
 */
@Component({
  selector: 'app-competition-import',
  imports: [Button, ImportPreview, ImportProblems, Page, RouterLink],
  templateUrl: './competition-import.html',
  styleUrl: './competition-import.scss',
})
export class CompetitionImport {
  private readonly gateway = inject(CompetitionGateway);
  private readonly session = inject(AuthSession);
  private readonly confirm = inject(CONFIRM);

  protected readonly state = signal<ImportState>({ kind: 'choose' });
  protected readonly currentEdition = signal<string | null | undefined>(undefined);
  private readonly doneHeading = viewChild<ElementRef<HTMLElement>>('doneHeading');
  /** Bumped on every chosen file, so a slow read never overwrites a newer one. */
  private generation = 0;
  /** An attempt that failed without a clear answer; it may still have gone through. */
  private unconfirmed: { editionId: string; content: string } | null = null;

  constructor() {
    // The form that had the focus is gone; move it to the result, which also reads it out.
    effect(() => this.doneHeading()?.nativeElement.focus());
    this.gateway.currentEditionName().then(
      (name) => this.currentEdition.set(name),
      // Only used to say what stays stored; the import itself reports connection problems.
      (error: unknown) => console.error('reading the current edition failed', error),
    );
  }

  protected downloadTemplate(): void {
    const url = URL.createObjectURL(new Blob([buildTemplate()], { type: XLSX_MIME }));
    const link = document.createElement('a');
    link.href = url;
    link.download = TEMPLATE_FILE_NAME;
    link.click();
    // Some browsers read the URL only after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  protected async choose(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const generation = ++this.generation;
    this.state.set({ kind: 'reading' });
    const next = await this.check(file);
    // Lets the same file be chosen again after it was corrected.
    input.value = '';
    if (generation === this.generation) {
      this.state.set(next);
    }
  }

  private async check(file: File): Promise<ImportState> {
    const reject = (message: string | null, problems: ImportProblem[] = []): ImportState => ({
      kind: 'rejected',
      fileName: file.name,
      message,
      problems,
    });
    if (file.size > MAX_FILE_BYTES) {
      return reject('This file is larger than 5 MB.');
    }
    try {
      const result = parseCompetition(readXlsx(new Uint8Array(await file.arrayBuffer())));
      return result.ok
        ? {
            kind: 'preview',
            fileName: file.name,
            competition: result.competition,
            editionId: this.editionIdFor(result.competition),
            importing: false,
            error: null,
          }
        : reject(null, result.problems);
    } catch (error) {
      if (error instanceof XlsxError) {
        return reject(error.message);
      }
      console.error('reading the import file failed', error);
      return reject("This file couldn't be read. Choose it again, or save a new copy first.");
    }
  }

  /** The same content chosen again after a failed attempt is a retry, not a second edition. */
  private editionIdFor(competition: Competition): string {
    return this.unconfirmed?.content === JSON.stringify(competition)
      ? this.unconfirmed.editionId
      : this.gateway.newEditionId();
  }

  protected async import(name: string): Promise<void> {
    const preview = this.state();
    const user = this.session.user();
    if (preview.kind !== 'preview' || preview.importing) {
      return;
    }
    if (!user) {
      this.state.set({ ...preview, error: 'You are signed out. Sign in again to import.' });
      return;
    }
    const { competition, editionId } = preview;
    this.state.set({ ...preview, importing: true, error: null });
    try {
      if ((await this.gateway.currentEditionHasScores()) && !this.confirm(SCORES_CONFIRMATION)) {
        this.state.set({ ...preview, importing: false, error: null });
        return;
      }
      const edition = { editionId, name, createdBy: user.uid, competition };
      const storedName = await this.gateway.importEdition(edition);
      this.state.set({ kind: 'done', name: storedName });
    } catch (error) {
      console.error('competition import failed', error);
      this.unconfirmed = { editionId, content: JSON.stringify(competition) };
      this.state.set({ ...preview, importing: false, error: importErrorMessage(error) });
    }
  }
}

function importErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  switch (code) {
    case 'permission-denied':
      return 'Your account is not allowed to import. Sign out, sign in again and retry.';
    case 'unavailable':
    case 'deadline-exceeded':
      return "The import couldn't be confirmed. Check your connection and try again; it won't be imported twice.";
    default:
      return "The import failed. Try again; it won't be imported twice.";
  }
}

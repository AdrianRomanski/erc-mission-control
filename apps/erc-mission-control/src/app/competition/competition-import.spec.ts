import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { sampleRows } from '../../../../../libs/data-access/src/lib/competition.sample';
import { AuthSession } from '../auth/auth-session';
import { CONFIRM } from '../auth/sign-out';
import { CompetitionGateway, type EditionImport } from './competition-gateway';
import { CompetitionImport, MAX_FILE_BYTES, SCORES_CONFIRMATION } from './competition-import';
import { buildTemplate } from './template';

const FILLED = () => new File([buildTemplate({ ...sampleRows() })], 'erc.xlsx');

describe('CompetitionImport', () => {
  const user = signal<{ uid: string } | null>(null);
  const importEdition = vi.fn<(edition: EditionImport) => Promise<string>>();
  const hasScores = vi.fn<() => Promise<boolean>>();
  const confirmation = vi.fn<(message: string) => boolean>();
  let ids = 0;

  async function render() {
    const fixture = TestBed.createComponent(CompetitionImport);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

    async function choose(file: File, result: string) {
      const input = get('import-file') as HTMLInputElement;
      // jsdom's File has no arrayBuffer().
      file.arrayBuffer ??= () =>
        new Promise((done) => {
          const reader = new FileReader();
          reader.onload = () => done(reader.result as ArrayBuffer);
          reader.readAsArrayBuffer(file);
        });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(get(result)).not.toBeNull();
      });
    }
    async function confirm(name: string) {
      const input = get('edition-name') as HTMLInputElement;
      input.value = name;
      input.dispatchEvent(new Event('input'));
      get('import-confirm')!.click();
      await fixture.whenStable();
    }
    return { fixture, get, choose, confirm };
  }

  beforeEach(() => {
    ids = 0;
    user.set({ uid: 'head-1' });
    hasScores.mockReset().mockResolvedValue(false);
    confirmation.mockReset().mockReturnValue(true);
    importEdition.mockReset().mockImplementation(async ({ name }) => name);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthSession, useValue: { user } },
        { provide: CONFIRM, useValue: confirmation },
        {
          provide: CompetitionGateway,
          useValue: {
            newEditionId: () => `edition-${++ids}`,
            currentEditionName: async () => 'ERC 2026',
            currentEditionHasScores: hasScores,
            importEdition,
          },
        },
      ],
    });
  });

  it('imports a checked file as a new edition', async () => {
    const { get, choose, confirm } = await render();

    await choose(FILLED(), 'import-preview');
    expect(get('preview-replaces')?.textContent).toContain('ERC 2026');
    expect(importEdition).not.toHaveBeenCalled();
    await confirm('ERC 2027');

    expect(importEdition).toHaveBeenCalledTimes(1);
    expect(importEdition.mock.calls[0][0]).toMatchObject({
      editionId: 'edition-1',
      name: 'ERC 2027',
      createdBy: 'head-1',
    });
    expect(get('import-done')?.textContent).toContain('"ERC 2027" is imported');
    expect(document.activeElement).toBe(get('import-done')?.querySelector('h2'));
  });

  it('asks before leaving scores behind, and only then', async () => {
    const { get, choose, confirm } = await render();
    await choose(FILLED(), 'import-preview');
    hasScores.mockResolvedValue(true);
    confirmation.mockReturnValueOnce(false);
    await confirm('ERC 2027');
    expect(confirmation).toHaveBeenCalledWith(SCORES_CONFIRMATION);
    expect(importEdition).not.toHaveBeenCalled();
    expect(get('import-preview')).not.toBeNull();

    await confirm('ERC 2027');
    expect(importEdition).toHaveBeenCalledTimes(1);
  });

  it('lists the problems of a rejected file, then accepts the corrected one', async () => {
    const { get, choose } = await render();

    await choose(new File([buildTemplate()], 'empty.xlsx'), 'import-problems');
    expect(get('import-problems')?.textContent).toContain('Add at least one team');

    await choose(FILLED(), 'import-preview');
    expect(get('import-problems')).toBeNull();
  });

  it.each([
    ['a file that is not a workbook', new File(['hello'], 'notes.xlsx'), 'not an Excel .xlsx file'],
    [
      'a file over the size limit',
      new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'big.xlsx'),
      'larger than 5 MB',
    ],
  ])('refuses %s', async (_case, file, message) => {
    const { get, choose } = await render();

    await choose(file, 'import-problems');

    expect(get('import-file-error')?.textContent).toContain(message);
  });

  it.each([
    ['unavailable', "couldn't be confirmed. Check your connection"],
    ['permission-denied', 'not allowed to import'],
    ['aborted', 'The import failed'],
  ])(
    'keeps the preview after a failure (%s) and retries the same edition',
    async (code, message) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      importEdition.mockRejectedValueOnce(Object.assign(new Error(code), { code }));
      const { get, choose, confirm } = await render();

      await choose(FILLED(), 'import-preview');
      await confirm('ERC 2027');
      expect(get('import-error')?.textContent).toContain(message);

      await confirm('ERC 2027');
      expect(get('import-done')).not.toBeNull();
      expect(importEdition.mock.calls.map(([edition]) => edition.editionId)).toEqual([
        'edition-1',
        'edition-1',
      ]);
      log.mockRestore();
    },
  );

  it('shows the stored name when an earlier attempt had already gone through', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    importEdition
      .mockRejectedValueOnce(Object.assign(new Error('lost'), { code: 'unavailable' }))
      .mockResolvedValueOnce('ERC 2072');
    const { get, choose, confirm } = await render();

    await choose(FILLED(), 'import-preview');
    await confirm('ERC 2072');
    await confirm('ERC 2027');

    expect(get('import-done')?.textContent).toContain('"ERC 2072" is imported');
    log.mockRestore();
  });

  it('keeps one status line for screen readers', async () => {
    const { get, choose } = await render();
    const status = get('import-status');
    expect(status?.textContent?.trim()).toBe('');

    await choose(FILLED(), 'import-preview');

    expect(get('import-status')).toBe(status);
    expect(status?.textContent).toContain('No problems found in the file.');
  });

  it('treats the same file chosen again after a failure as a retry, and another as new', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    importEdition.mockRejectedValue(new Error('lost'));
    const { choose, confirm } = await render();
    const other = sampleRows();
    other.teams[0][1] = 'Renamed';

    await choose(FILLED(), 'import-preview');
    await confirm('ERC 2027');
    await choose(FILLED(), 'import-preview');
    await confirm('ERC 2027');
    await choose(new File([buildTemplate({ ...other })], 'other.xlsx'), 'import-preview');
    await confirm('ERC 2027');

    const [first, again, changed] = importEdition.mock.calls.map(([edition]) => edition.editionId);
    expect(again).toBe(first);
    expect(changed).not.toBe(first);
    log.mockRestore();
  });

  it('says so when the session has ended', async () => {
    const { get, choose, confirm } = await render();
    await choose(FILLED(), 'import-preview');
    user.set(null);

    await confirm('ERC 2027');

    expect(get('import-error')?.textContent).toContain('You are signed out');
    expect(importEdition).not.toHaveBeenCalled();
  });
});

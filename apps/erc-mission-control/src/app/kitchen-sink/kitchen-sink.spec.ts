import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { KitchenSink } from './kitchen-sink';
import { KS_JUDGES } from './judges-state';
import { KS_SCORES } from './score-state';

describe('KitchenSink', () => {
  async function render() {
    await TestBed.configureTestingModule({
      imports: [KitchenSink],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(KitchenSink);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it.each([
    'ks-buttons',
    'ks-inputs',
    'ks-form-error',
    'ks-button-primary',
    'ks-loader',
    'ks-legend',
    'ks-input-default',
    'ks-input-invalid',
    'ks-button-link',
    'ks-file-input',
    'ks-import-reading',
    'ks-import-unreadable',
    'ks-import-problems',
    'ks-import-preview',
    'ks-import-importing',
    'ks-import-failed',
    'ks-select',
    'ks-field',
    'ks-section-link',
    'ks-stepper',
    'ks-number-input',
    ...KS_SCORES.map(({ name }) => `ks-score-${name}`),
    ...KS_JUDGES.map(({ name }) => `ks-judges-${name}`),
    ...['loading', 'error', 'none', 'teams', 'no-match', 'tasks', 'schedule', 'no-runs'].map(
      (state) => `ks-edit-${state}`,
    ),
    ...[
      'change',
      'add-item',
      'add-run',
      'question',
      'judge',
      'failed',
      'unconfirmed',
      'conflict',
      'deleted',
      'edition',
      'add-bands',
      'comparison',
      'add-formula',
    ].map((state) => `ks-edit-form-${state}`),
  ])('renders %s', async (testId) => {
    const el = await render();

    expect(el.querySelector(`[data-testid="${testId}"]`)).not.toBeNull();
  });

  it('shows every button variant, default and disabled, and the loading label', async () => {
    const el = await render();

    const buttons = Array.from(
      el.querySelectorAll<HTMLButtonElement>('[data-testid="ks-buttons"] button'),
    );
    for (const variant of ['primary', 'secondary', 'quiet']) {
      const ofVariant = buttons.filter((b) => b.classList.contains(`app-button--${variant}`));
      expect(ofVariant.some((b) => !b.disabled)).toBe(true);
      expect(ofVariant.some((b) => b.disabled)).toBe(true);
    }
    expect(buttons.some((b) => b.textContent?.trim() === 'Signing in…')).toBe(true);
  });

  it('wires the invalid input like login: own label, invalid, described by a hint outside the label', async () => {
    const el = await render();

    const field = el.querySelector('[data-testid="ks-input-invalid"]')!;
    const input = field.querySelector('input')!;
    const hint = field.querySelector(`#${input.getAttribute('aria-describedby')}`);
    expect(input.labels?.[0]?.textContent?.trim()).toBe('Email');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(hint?.tagName).toBe('SMALL');
    expect(hint?.textContent).toContain('Enter a valid email.');
    expect(hint?.closest('label')).toBeNull();
    expect(
      el.querySelector<HTMLInputElement>('[data-testid="ks-inputs"] input:disabled'),
    ).not.toBeNull();
  });

  it("shows the form error as an alert with login's real message", async () => {
    const el = await render();

    const error = el.querySelector('[data-testid="ks-form-error"] [role="alert"]');
    expect(error?.textContent?.trim()).toBe('Incorrect email or password.');
  });

  it('renders the startup loader markup as a status', async () => {
    const el = await render();

    const loader = el.querySelector('[data-testid="ks-loader"] app-loader');
    expect(loader?.getAttribute('role')).toBe('status');
    expect(loader?.textContent).toContain('Loading…');
  });

  it.each([
    ['in-progress', 'next-team-countdown', 'In progress, until 11:10'],
    ['no-runs', 'next-team-none', 'You have no runs today.'],
    ['empty', 'day-schedule-empty', 'No runs are scheduled today.'],
    ['loading', 'schedule-loading', "Loading today's schedule…"],
    ['error', 'schedule-error', "Today's schedule couldn't be loaded. Try again"],
  ])('shows the day schedule in the %s state', async (state, testId, text) => {
    const el = await render();

    const row = el.querySelector(`[data-testid="ks-schedule-${state}"]`);
    expect(
      row?.querySelector(`[data-testid="${testId}"]`)?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe(text);
  });

  it.each([
    ['error', 'edit-load-error', "The competition couldn't be loaded."],
    ['none', 'edit-none', 'There is no imported competition'],
    ['no-match', 'edit-empty', 'No team matches.'],
    ['no-runs', 'edit-empty', 'No runs yet.'],
    ['tasks', 'edit-list-items', 'O/PRB-050 Finish line'],
    ['schedule', 'edit-list-schedule', '09:00–09:30 Rover Team Alpha'],
  ])('shows the competition editing in the %s state', async (state, testId, text) => {
    const el = await render();

    // The fake load answers a moment after the page is stable.
    await vi.waitFor(() => {
      const part = el.querySelector(`[data-testid="ks-edit-${state}"] [data-testid="${testId}"]`);
      expect(part?.textContent?.replace(/\s+/g, ' ') ?? '').toContain(text);
    });
  });

  it.each([
    ['loading', 'score-loading', 'Loading the run…'],
    ['failed', 'score-failed', "This run couldn't be loaded."],
    ['missing', 'score-missing', "This run isn't in the schedule any more."],
    ['not-assigned', 'score-not-assigned', "You're not a judge of this run."],
    ['blank', 'score-total', 'Total: 0 pts'],
    ['two-judges', 'score-other-judge', 'Gina Google scores this run too.'],
    // 80 + 0 + 8 - 60 = 28, less 10% for the time.
    ['filled', 'score-total', 'Total: 25.2 pts'],
    ['problems', 'score-problems', '4 things are missing.'],
    ['sync', 'score-status', 'Waiting to sync'],
    ['sent', 'score-status', 'Sent to the jury'],
    ['refused', 'score-status', 'Not accepted'],
    ['conflict', 'score-conflict', '120 pts. This device has 80 pts.'],
    ['blocked', 'score-blocked', "You're no longer a judge of this run."],
    ['storage', 'score-storage', "This device can't store your entries."],
  ])('shows the scoring in the %s state', async (state, testId, text) => {
    const el = await render();

    const part = el.querySelector(`[data-testid="ks-score-${state}"] [data-testid="${testId}"]`);
    expect(part?.textContent?.replace(/\s+/g, ' ')).toContain(text);
  });

  it('gives every form field its own id, so each label belongs to one control', async () => {
    const el = await render();

    const ids = [...el.querySelectorAll('app-edit-form [id], app-ks-score-state [id]')].map(
      ({ id }) => id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('names the gate-driven hover and focus targets in the legend', async () => {
    const el = await render();

    const legend = el.querySelector('[data-testid="ks-legend"]')?.textContent ?? '';
    expect(legend).toContain('ks-button-primary');
    expect(legend).toContain('Hover');
    expect(legend).toContain('Focus-visible');
  });
});

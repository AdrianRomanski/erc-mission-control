import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Competition, applyEdit, parseCompetition } from '@erc-mission-control/data-access';
import { signal } from '@angular/core';
import { sampleRows } from '../../../../../libs/data-access/src/lib/competition.sample';
import { AuthSession } from '../auth/auth-session';
import { CONFIRM } from '../ui/confirm';
import { Clock } from '../schedule/clock';
import { CompetitionEdit } from './competition-edit';
import {
  CompetitionEditGateway,
  type LoadedEdition,
  SaveError,
  type SaveResult,
} from './competition-edit-gateway';
import { buildTemplate } from './template';
import { readXlsx } from './xlsx';

const RUN_1 = '2027-09-10-0900~probing~T01';
const RUN_2 = '2027-09-10-1000~probing~T02';

function sample(noRuns = false): Competition {
  const rows = sampleRows();
  const sheets = readXlsx(buildTemplate({ ...rows, schedule: noRuns ? [] : rows.schedule }));
  const result = parseCompetition(sheets);
  if (!result.ok) {
    throw new Error('the sample must be valid');
  }
  return result.competition;
}

function edition(competition = sample()): LoadedEdition {
  return {
    editionId: 'e1',
    name: 'ERC',
    revision: 0,
    rulesVersions: {},
    scoredRuns: [],
    competition,
  };
}

describe('CompetitionEdit', () => {
  type Save = CompetitionEditGateway['save'];
  const load = vi.fn<() => Promise<LoadedEdition | null>>();
  const save = vi.fn<Save>();
  const confirm = vi.fn<(message: string) => boolean>();
  const now = signal(new Date('2027-09-10T06:00:00Z'));

  async function render(section = 'teams') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CompetitionEditGateway, useValue: { load, save, newRunId: () => 'new-run' } },
        { provide: CONFIRM, useValue: confirm },
        { provide: Clock, useValue: { now, refresh: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(CompetitionEdit);
    fixture.componentRef.setInput('section', section);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const all = (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
    const get = <T extends HTMLElement = HTMLInputElement>(id: string) => all(id)[0] as T;
    const text = (id: string) => get(id)?.textContent?.replace(/\s+/g, ' ').trim();
    const row = (key: string) =>
      [...el.querySelectorAll<HTMLElement>('[data-row]')].find((b) => b.dataset['row'] === key);
    const click = async (target: HTMLElement | undefined) => {
      target!.click();
      await fixture.whenStable();
    };
    const type = async (id: string, value: string, event = 'input') => {
      get(id).value = value;
      get(id).dispatchEvent(new Event(event));
      await fixture.whenStable();
    };
    return { fixture, el, all, get, text, row, click, type };
  }

  beforeEach(() => {
    document.body.replaceChildren();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load.mockReset().mockResolvedValue(edition());
    confirm.mockReset().mockReturnValue(true);
    // Stores the edit, as the real gateway does when nobody else is editing.
    save.mockReset().mockImplementation(async (_, edit) => {
      const result = applyEdit(sample(), edit);
      return result.ok
        ? { kind: 'saved', edition: { ...edition(result.competition), revision: 1 } }
        : { kind: 'problems', edition: edition(), problems: result.problems };
    });
  });

  it('corrects a team in place, says so, and returns the focus to its row', async () => {
    const { get, text, row, click, type } = await render();
    await click(row('teams T01'));
    expect(document.activeElement).toBe(get('field-name'));
    expect(text('fixed-id')).toBe('T01');

    await type('field-name', 'Alpha');
    await click(get('edit-save'));

    expect(save).toHaveBeenCalledWith(
      'e1',
      {
        action: 'change',
        target: 'teams',
        key: 'T01',
        cells: { id: 'T01', name: 'Alpha', origin: 'Poland, Wrocław' },
      },
      { id: 'T01', name: 'Rover Team Alpha', origin: 'Poland, Wrocław' },
      '',
      null,
    );
    expect(text('edit-status')).toBe('Saved: Alpha.');
    expect(document.activeElement).toBe(row('teams T01'));
  });

  it('finds a team by name, id or origin', async () => {
    const { all, text, type } = await render();
    await type('edit-find-team', 'munich');
    expect(all('edit-row')).toHaveLength(1);
    await type('edit-find-team', 'nobody');
    expect(all('edit-row')).toHaveLength(0);
    expect(text('edit-empty')).toBe('No team matches.');
  });

  it('shows a mistake next to its field, focuses it, and does not use the network', async () => {
    const { el, get, row, click, type } = await render();
    await click(row('teams T01'));
    await type('field-name', ' ');
    await click(get('edit-save'));

    const input = get('field-name');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const hint = el.querySelector(`#${input.getAttribute('aria-describedby')?.split(' ')[0]}`);
    expect(hint?.textContent).toBe('Team name is empty');
    expect(document.activeElement).toBe(input);
    expect(save).not.toHaveBeenCalled();
  });

  it('shows only the fields of the item type, and keeps the hidden ones for switching back', async () => {
    const { get, text, row, click, type } = await render('tasks');
    await click(row('items probing\nO/PRB-010'));
    expect(get('field-maxCount').value).toBe('3');

    await type('field-type', 'manual', 'change');
    expect(get('field-maxCount')).toBeUndefined();
    await type('field-type', 'per unit', 'change');
    expect(get('field-maxCount').value).toBe('3');

    await type('field-type', 'manual', 'change');
    await click(get('edit-save'));
    await click(get('edit-keep'));
    expect(text('edit-status')).toBe('Saved: O/PRB-010 Find probes.');
  });

  it('asks once what a change of points does to the scores already given', async () => {
    const { get, row, click, type, text } = await render('tasks');
    await click(row('items probing\nO/PRB-010'));
    await type('field-points', '30');
    await click(get('edit-save'));
    expect(save).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(get('edit-question'));
    expect(get('field-points').disabled).toBe(true);
    expect(get('edit-save')).toBeUndefined();

    await click(get('edit-undecided'));
    expect(get('field-points').disabled).toBe(false);
    expect(get('field-points').value).toBe('30');

    // The answer isn't asked again when the same edit is saved again.
    save.mockRejectedValueOnce(new SaveError({ code: 'unavailable' }, true));
    await click(get('edit-save'));
    await click(get('edit-recalculate'));
    expect(save.mock.calls[0][4]).toBe('recalculate');
    await click(get('edit-save'));
    expect(save.mock.calls[1][4]).toBe('recalculate');
    expect(text('edit-status')).toBe('Saved: O/PRB-010 Find probes.');
  });

  it('asks again after the change itself was changed', async () => {
    const { get, row, click, type } = await render('tasks');
    await click(row('items probing\nO/PRB-010'));
    await type('field-points', '30');
    save.mockRejectedValueOnce(new SaveError({ code: 'unavailable' }, false));
    await click(get('edit-save'));
    await click(get('edit-keep'));
    await type('field-points', '20');
    await click(get('edit-save'));
    expect(get('edit-question')).toBeDefined();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('does not ask about a text change, and asks when an item is deleted', async () => {
    const { get, row, click, type } = await render('tasks');
    await click(row('items probing\nO/PRB-010'));
    await type('field-title', 'Find all probes');
    await click(get('edit-save'));
    expect(save.mock.calls[0][4]).toBeNull();

    await click(row('items probing\nO/PRB-110'));
    await click(get('edit-remove'));
    await click(get('edit-keep'));
    expect(save.mock.calls[1][1].action).toBe('remove');
    expect(save.mock.calls[1][4]).toBe('keep');
  });

  it('asks when someone else’s edit made this one matter', async () => {
    const { get, row, click, type } = await render('tasks');
    await click(row('items probing\nO/PRB-010'));
    await type('field-title', 'Find all probes');
    save.mockResolvedValueOnce({ kind: 'undecided', edition: edition() });
    await click(get('edit-save'));
    expect(get('edit-question')).toBeDefined();
  });

  it('says that a run with a score cannot be deleted', async () => {
    load.mockResolvedValue({ ...edition(), scoredRuns: [RUN_1] });
    const { get, text, row, click } = await render('schedule');
    await click(row(`schedule ${RUN_1}`));
    expect(get('edit-remove')).toBeUndefined();
    expect(text('edit-remove-refusal')).toBe("Can't be deleted. This run already has a score.");
  });

  it('says why a row cannot be deleted', async () => {
    const { get, text, row, click } = await render();
    await click(row('teams T01'));
    expect(get('edit-remove')).toBeUndefined();
    expect(text('edit-remove-refusal')).toBe(
      "Can't be deleted. This team has 1 run. Delete it first.",
    );
  });

  it('deletes a run after asking, and moves the focus to the heading', async () => {
    const { get, text, row, click } = await render('schedule');
    await click(row(`schedule ${RUN_1}`));
    confirm.mockReturnValueOnce(false);
    await click(get('edit-remove'));
    expect(save).not.toHaveBeenCalled();

    await click(get('edit-remove'));
    expect(confirm).toHaveBeenLastCalledWith(
      'Delete the run 2027-09-10 09:00 Rover Team Alpha, Probing? Judges stop seeing it at once.',
    );
    expect(text('edit-status')).toBe('Deleted: 2027-09-10 09:00 Rover Team Alpha, Probing.');
    expect(document.activeElement?.textContent).toBe('Runs (1)');
  });

  it('follows a run that moves to another day', async () => {
    const { get, row, click, type } = await render('schedule');
    await click(row(`schedule ${RUN_1}`));
    await type('field-date', '2027-09-11');
    await click(get('edit-save'));

    expect(get('edit-day').value).toBe('2027-09-11');
    expect(document.activeElement).toBe(row(`schedule ${RUN_1}`));
    expect(row(`schedule ${RUN_2}`)).toBeUndefined();
  });

  it('replaces the judge of one run by choice, or with someone new', async () => {
    const { get, row, click, type } = await render('schedule');
    await click(row(`schedule ${RUN_2}`));
    await type('field-judge1', 'gina.google@example.test', 'change');
    await type('field-judge2', '*', 'change');
    await type('field-judge2Email', 'tom@example.test');
    await type('field-judge2Name', 'Tom');
    await click(get('edit-save'));

    expect(save.mock.calls[0][1]).toMatchObject({
      cells: {
        judge1Email: 'gina.google@example.test',
        judge1Name: 'Gina Google',
        judge2Email: 'tom@example.test',
        judge2Name: 'Tom',
      },
    });
  });

  it('corrects a judge in all their runs and says how many', async () => {
    const { get, text, row, click, type } = await render('schedule');
    await click(row('judges jo.judge@example.test'));
    expect(text('edit-note')).toContain('Changes all 2 of their runs.');
    await type('field-email', 'Joanna@example.test');
    await click(get('edit-save'));
    expect(text('edit-status')).toBe('Saved: Jo Judge.');
    expect(document.activeElement).toBe(row('judges joanna@example.test'));
  });

  it('adds a run under the id it got when the form opened', async () => {
    const { get, click, type } = await render('schedule');
    await click(get('add-schedule'));
    expect(get('field-date').value).toBe('2027-09-10');
    await type('field-start', '12:00');
    await type('field-end', '12:30');
    await type('field-taskId', 'probing', 'change');
    await type('field-teamId', 'T02', 'change');
    await type('field-judge1', 'jo.judge@example.test', 'change');
    await click(get('edit-save'));
    expect(save).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ action: 'add', key: 'new-run' }),
      null,
      '',
      null,
    );
  });

  describe('when a save fails', () => {
    async function fail(outcome: SaveResult | Error) {
      const page = await render();
      await page.click(page.row('teams T01'));
      await page.type('field-name', 'Mine');
      if (outcome instanceof Error) {
        save.mockRejectedValueOnce(outcome);
      } else {
        save.mockResolvedValueOnce(outcome);
      }
      await page.click(page.get('edit-save'));
      return page;
    }

    it('says nothing was saved only when that is certain, and keeps what was typed', async () => {
      const { get, text } = await fail(new SaveError({ code: 'unavailable' }, false));
      expect(text('edit-alert')).toBe(
        'No connection. Nothing was saved; your changes are still here.',
      );
      expect(get('field-name').value).toBe('Mine');
    });

    it('says when the save may have gone through, and reloads the list after closing', async () => {
      const { get, text, click } = await fail(new SaveError({ code: 'unavailable' }, true));
      expect(text('edit-alert')).toContain("couldn't be confirmed");
      await click(get('edit-cancel'));
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('shows what someone else stored, and keeps the typed values on the latest version', async () => {
      const cells = { id: 'T01', name: 'Theirs', origin: 'Italy' };
      const { get, text, el, click } = await fail({ kind: 'conflict', edition: edition(), cells });
      expect(text('edit-alert')).toContain('Team name: Theirs');
      expect(text('edit-alert')).toContain('Origin: Italy');

      await click(get('edit-latest'));
      expect(get('field-name').value).toBe('Mine');
      expect(get('field-origin').value).toBe('Italy');
      expect(el.textContent).toContain('Now stored: Theirs');

      await click(get('edit-save'));
      expect(save.mock.lastCall?.[2]).toEqual(cells);
    });

    it('says that the row was deleted, although it is no longer in the competition', async () => {
      const result = applyEdit(sample(true), { action: 'remove', target: 'teams', key: 'T01' });
      if (!result.ok) {
        throw new Error('the team must be removable');
      }
      const without = edition(result.competition);
      const { get, text, all, row, click } = await fail({
        kind: 'conflict',
        edition: without,
        cells: null,
      });
      expect(text('edit-alert')).toContain('This team was deleted meanwhile');
      expect(document.activeElement).toBe(get('edit-alert'));
      expect(get('field-name').value).toBe('Mine');
      expect(get('edit-save')).toBeUndefined();

      load.mockResolvedValue(without);
      await click(get('edit-leave'));
      expect(all('edit-alert')).toHaveLength(0);
      expect(row('teams T01')).toBeUndefined();
      expect(confirm).not.toHaveBeenCalled();
    });

    it('moves the focus to the reason', async () => {
      const { get } = await fail(new SaveError({ code: 'unavailable' }, false));
      expect(document.activeElement).toBe(get('edit-alert'));
    });

    it('opens the competition that was imported meanwhile', async () => {
      const { get, text, click } = await fail({ kind: 'editionChanged' });
      expect(text('edit-alert')).toContain('Another competition was imported');
      await click(get('edit-leave'));
      expect(load).toHaveBeenCalledTimes(2);
    });
  });

  it('asks before anything closes a changed form', async () => {
    const { fixture, get, row, click, type } = await render('schedule');
    const page = fixture.componentInstance;
    await click(row(`schedule ${RUN_1}`));
    expect(page.canLeave()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();

    await type('field-start', '09:10');
    confirm.mockReturnValue(false);
    expect(page.canLeave()).toBe(false);
    await click(row(`schedule ${RUN_2}`));
    await type('edit-run-task', 'presentation', 'change');
    expect(get('edit-run-task').value).toBe('');
    expect(get('field-start').value).toBe('09:10');

    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });

  it('shows a load that failed, and tries again', async () => {
    load.mockRejectedValueOnce(new Error('offline'));
    const { get, all, click } = await render();
    expect(get('edit-load-error')).toBeDefined();
    await click(get('edit-retry'));
    expect(all('edit-row')).toHaveLength(2);
  });

  it('points to the import when there is nothing to edit', async () => {
    load.mockResolvedValue(null);
    const { get } = await render();
    expect(get('edit-none').querySelector('a')?.getAttribute('href')).toBe('/competition/import');
  });

  it('shows an empty schedule without a day to choose', async () => {
    load.mockResolvedValue(edition(sample(true)));
    const { get, text } = await render('schedule');
    expect(text('edit-empty')).toBe('No runs yet.');
    expect(get('edit-day')).toBeUndefined();
    expect(get('add-schedule')).toBeDefined();
  });

  it.each([
    ['2027-09-01T06:00:00Z', '2027-09-10'],
    ['2028-01-01T06:00:00Z', '2027-09-10'],
  ])('opens the next day with runs, or the last one (%s)', async (time, day) => {
    now.set(new Date(time));
    const { get } = await render('schedule');
    expect(get('edit-day').value).toBe(day);
  });

  describe('after a save that could not be confirmed', () => {
    const lost = (maybeStored: boolean) => new SaveError({ code: 'unavailable' }, maybeStored);

    async function renderUnconfirmed(section: string, key: string) {
      const page = await render(section);
      await page.click(page.row(key));
      await page.type('field-name', 'Mine');
      save.mockRejectedValueOnce(lost(true));
      await page.click(page.get('edit-save'));
      return page;
    }

    it('never claims that nothing was saved', async () => {
      const { get, text, click } = await renderUnconfirmed('teams', 'teams T01');
      save.mockRejectedValueOnce(lost(false));
      await click(get('edit-save'));
      expect(text('edit-alert')).toContain("couldn't be confirmed");
      expect(text('edit-alert')).not.toContain('Nothing was saved');
    });

    it("doesn't blame someone else for what may be the user's own save", async () => {
      const { get, text, click } = await renderUnconfirmed('teams', 'teams T01');
      const cells = { id: 'T01', name: 'Mine', origin: 'Poland, Wrocław' };
      save.mockResolvedValueOnce({ kind: 'conflict', edition: edition(), cells });
      await click(get('edit-save'));
      expect(text('edit-alert')).toContain('perhaps by your own earlier save');
      expect(text('edit-alert')).not.toContain('Someone else');
    });

    it('opens the next form with the reloaded competition', async () => {
      const { el, get, click } = await renderUnconfirmed('tasks', 'tasks probing');
      await click(get('add-items'));
      expect(load).toHaveBeenCalledTimes(2);
      expect(el.querySelector('app-edit-form')?.textContent).toContain('Add an item to Probing');
      expect(document.activeElement).toBe(get('field-ruleId'));
    });
  });

  it('loads the imported competition when a blocked form is left through a section', async () => {
    const { fixture, get, row, click, type } = await render();
    await click(row('teams T01'));
    await type('field-name', 'Mine');
    save.mockResolvedValueOnce({ kind: 'editionChanged' });
    await click(get('edit-save'));

    fixture.componentRef.setInput('section', 'schedule');
    await fixture.whenStable();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('says why it stays while saving, and lets nothing else change the page', async () => {
    const { fixture, get, text, row, click, type } = await render();
    await click(row('teams T01'));
    await type('field-name', 'Mine');
    let answer!: (result: SaveResult) => void;
    save.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await click(get('edit-save'));

    expect(get('edit-find-team').disabled).toBe(true);
    expect(fixture.componentInstance.canLeave()).toBe(false);
    await fixture.whenStable();
    expect(text('edit-status')).toBe('Still saving. Wait for the result.');

    const session = TestBed.inject(AuthSession);
    const ended = vi.spyOn(session, 'ended').mockReturnValue(true);
    expect(fixture.componentInstance.canLeave()).toBe(true);
    ended.mockRestore();

    answer({ kind: 'editionChanged' });
    await vi.waitFor(() => expect(text('edit-alert')).toContain('Another competition'));
    expect(text('edit-status')).toBe('');
  });

  it('finds a team without closing the open form', async () => {
    const { get, row, click, type } = await render();
    await click(row('teams T01'));
    await type('field-name', 'Mine');
    await type('edit-find-team', 'mars');
    expect(confirm).not.toHaveBeenCalled();
    expect(get('field-name').value).toBe('Mine');
    expect(row('teams T02')).toBeDefined();
  });
});

import { NgTemplateOutlet } from '@angular/common';
import { Component, Injectable, inject, input, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import type {
  Competition,
  CompetitionItem,
  EditCells,
  EditProblem,
  EditTarget,
} from '@erc-mission-control/data-access';
import { CompetitionEdit } from '../competition/competition-edit';
import {
  CompetitionEditGateway,
  type LoadedEdition,
} from '../competition/competition-edit-gateway';
import { type EditBlocked, EditForm } from '../competition/edit-form';
import type { EditSection } from '../competition/edit-sections';
import { Clock } from '../schedule/clock';
import { Button } from '../ui/button';
import { Page } from '../ui/page';
import { SectionLink } from '../ui/section-link';
import { KS_COMPETITION } from './import-state';
import { SCIENCE_TASK } from './score-state';

const [ALPHA] = KS_COMPETITION.teams;
const [PROBING] = KS_COMPETITION.tasks;
const FINISH: CompetitionItem = {
  ruleId: 'O/PRB-050',
  title: 'Finish line',
  description: 'Only with 3 probes.',
  type: 'yesNo',
  points: 20,
  requires: 'O/PRB-010',
};
const COMPETITION: Competition = {
  teams: [ALPHA, { id: 'T02', name: 'Mars Explorers', origin: 'Germany, Munich' }],
  tasks: [
    {
      ...PROBING,
      timeDeductions: [{ afterSeconds: 450, percent: 10 }],
      items: [...PROBING.items, FINISH],
    },
  ],
  runs: KS_COMPETITION.runs,
};

type PageState = 'loading' | 'error' | 'none' | 'ready' | 'no-runs' | 'no-match';

/** Answers a page's first load for its state; never reaches Firestore. */
@Injectable()
class StaticEditGateway {
  state: () => PageState = () => 'loading';

  async load(): Promise<LoadedEdition | null> {
    // The page loads in its constructor, before its inputs are set.
    await Promise.resolve();
    const state = this.state();
    if (state === 'loading') {
      return new Promise(() => undefined);
    }
    if (state === 'error') {
      throw new Error('kitchen sink: load failed');
    }
    const competition = state === 'no-runs' ? { ...COMPETITION, runs: [] } : COMPETITION;
    return state === 'none'
      ? null
      : {
          editionId: 'ks',
          name: 'ERC',
          revision: 0,
          rulesVersions: {},
          scoredRuns: [],
          competition,
        };
  }

  newRunId(): string {
    return 'ks';
  }
}

/** The real editing page in one state. */
@Component({
  selector: 'app-ks-edit-page',
  imports: [Button, EditForm, NgTemplateOutlet, Page, RouterLink, RouterLinkActive, SectionLink],
  templateUrl: '../competition/competition-edit.html',
  styleUrl: '../competition/competition-edit.scss',
  providers: [
    StaticEditGateway,
    { provide: CompetitionEditGateway, useExisting: StaticEditGateway },
    { provide: Clock, useValue: { now: signal(new Date('2026-06-15T08:48:00Z')) } },
  ],
})
export class KsEditPage extends CompetitionEdit {
  readonly show = input.required<PageState>();

  constructor() {
    super();
    inject(StaticEditGateway).state = () => {
      if (this.show() === 'no-match') {
        this.teamFilter.set('Venus');
      }
      return this.show();
    };
  }
}

interface KsPage {
  name: string;
  label: string;
  section: EditSection;
  show: PageState;
}

export const KS_EDIT_PAGES: KsPage[] = [
  { name: 'loading', label: 'Loading, slow connection', section: 'teams', show: 'loading' },
  { name: 'error', label: 'Load failed', section: 'teams', show: 'error' },
  { name: 'none', label: 'Nothing imported', section: 'teams', show: 'none' },
  { name: 'teams', label: 'Teams', section: 'teams', show: 'ready' },
  { name: 'no-match', label: 'Teams, none found', section: 'teams', show: 'no-match' },
  { name: 'tasks', label: 'Tasks and rules', section: 'tasks', show: 'ready' },
  { name: 'schedule', label: 'Schedule', section: 'schedule', show: 'ready' },
  { name: 'no-runs', label: 'Schedule without runs', section: 'schedule', show: 'no-runs' },
];

interface KsForm {
  name: string;
  label: string;
  heading: string;
  target: EditTarget;
  action: 'add' | 'change';
  opened: EditCells;
  note?: string;
  problems?: EditProblem[];
  failure?: string;
  conflict?: EditCells;
  blocked?: EditBlocked;
  saving?: boolean;
  asking?: boolean;
  removable?: boolean;
  removeRefusal?: string;
}

const TEAM = { ...ALPHA };
const EDIT_TEAM = {
  heading: 'Edit Rover Team Alpha',
  target: 'teams',
  action: 'change',
  opened: TEAM,
} as const;

/** On their own, last on the page, so that the rows above keep their screenshots to the pixel. */
export const KS_MEASUREMENT_COMPETITION: Competition = { ...COMPETITION, tasks: [SCIENCE_TASK] };
export const KS_MEASUREMENT_FORMS: KsForm[] = [
  {
    name: 'add-bands',
    label: 'Add a measured item, with problems',
    heading: 'Add an item to Sampling',
    target: 'items',
    action: 'add',
    opened: {
      taskId: 'sampling',
      ruleId: 'O/SCI-210-3',
      title: 'Rock weight',
      description: 'By weight.',
      type: 'bands',
      points: '25',
      bands: '1-25: 5',
    },
    problems: [
      { message: 'Unit is needed for type "bands"', column: 'unit', where: null },
      { message: 'Bands "1-25: 5" must look like >25: 10', column: 'bands', where: null },
    ],
  },
  {
    name: 'comparison',
    label: 'An item compared with another one',
    heading: 'Edit O/SCI-240-1 Regolith weighed by the rover',
    target: 'items',
    action: 'change',
    opened: {
      taskId: 'sampling',
      ruleId: 'O/SCI-240-1',
      title: 'Regolith weighed by the rover',
      description: 'By the difference from the weight.',
      type: 'bands',
      points: '10',
      bands: '<1: 10; <10: 6; <50: 3; <500: 1',
      compareWith: 'O/SCI-210-1',
    },
    removable: true,
  },
  {
    name: 'add-formula',
    label: 'Add an item with a formula, with problems',
    heading: 'Add an item to Sampling',
    target: 'items',
    action: 'add',
    opened: {
      taskId: 'sampling',
      ruleId: 'O/ADP-010',
      title: 'Rover mass',
      description: 'Up to 75 kg a bonus, above it a penalty.',
      type: 'formula',
      points: '30',
      unit: 'kg',
      formula: '<75: 15 +1 per full 1; >75: 0 -1 per started 0.5',
    },
    problems: [
      {
        message: 'Lowest points is needed for type "formula"; it may be 0',
        column: 'minPoints',
        where: null,
      },
      {
        message: 'Formula leaves out some measurements, e.g. exactly at a limit',
        column: 'formula',
        where: null,
      },
    ],
  },
];

export const KS_EDIT_FORMS: KsForm[] = [
  { ...EDIT_TEAM, name: 'change', label: 'Change a team', removable: true },
  {
    name: 'add-item',
    label: 'Add an item, with problems',
    heading: 'Add an item to Probing',
    target: 'items',
    action: 'add',
    opened: { taskId: 'probing', ruleId: 'O/PRB-020', title: '', type: 'per unit', points: '-20' },
    problems: [
      { message: 'Title is empty', column: 'title', where: null },
      { message: 'Description is empty', column: 'description', where: null },
      { message: 'Points must be positive for per unit', column: 'points', where: null },
      { message: 'Max count is needed for type "per unit"', column: 'maxCount', where: null },
      {
        message: 'Requires "O/PRB-010" must be another scored rule in task "probing"',
        column: null,
        where: 'O/PRB-050 Finish line',
      },
    ],
  },
  {
    name: 'add-run',
    label: 'Add a run',
    heading: 'Add a run',
    target: 'schedule',
    action: 'add',
    opened: { date: '2026-06-15', start: '', end: '', taskId: '', teamId: '' },
  },
  {
    name: 'judge',
    label: 'Correct a judge, saving on a slow connection',
    heading: 'Edit Jo Judge',
    target: 'judges',
    action: 'change',
    opened: { email: 'jo.judge@example.test', name: 'Jo Judge' },
    note: 'Changes all 2 of their runs. To replace them on one run, edit that run.',
    saving: true,
  },
  {
    ...EDIT_TEAM,
    name: 'failed',
    label: "Save failed, and the row can't be deleted",
    failure: 'No connection. Nothing was saved; your changes are still here.',
    removable: true,
    removeRefusal: 'This team has 2 runs. Delete them first',
  },
  {
    ...EDIT_TEAM,
    name: 'unconfirmed',
    label: "Save couldn't be confirmed",
    failure:
      "The save couldn't be confirmed. Check your connection and save again; it won't be applied twice.",
  },
  {
    ...EDIT_TEAM,
    name: 'conflict',
    label: 'Someone else changed the row',
    conflict: { ...TEAM, name: 'Rover Team Alfa', origin: 'Poland' },
  },
  {
    ...EDIT_TEAM,
    name: 'deleted',
    label: 'Someone else deleted the row',
    blocked: {
      message: 'This team was deleted meanwhile. Your change was not saved.',
      action: 'Close',
    },
  },
  {
    ...EDIT_TEAM,
    name: 'edition',
    label: 'Another competition was imported',
    blocked: {
      message: 'Another competition was imported. Your change was not saved.',
      action: 'Open the current competition',
    },
  },
  {
    name: 'question',
    label: 'A change that affects points',
    heading: 'Edit O/PRB-050 Finish line',
    target: 'items',
    action: 'change',
    opened: {
      taskId: 'probing',
      ruleId: FINISH.ruleId,
      title: FINISH.title,
      description: FINISH.description,
      type: 'yes/no',
      points: '10',
      requires: 'O/PRB-010',
    },
    asking: true,
  },
];

export const KS_EDIT_COMPETITION = COMPETITION;

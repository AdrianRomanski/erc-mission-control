import { NgTemplateOutlet } from '@angular/common';
import { Component } from '@angular/core';
import { EditForm } from '../competition/edit-form';
import { ImportPreview } from '../competition/import-preview';
import { ImportProblems } from '../competition/import-problems';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Loader } from '../ui/loader';
import { Page } from '../ui/page';
import { NumberInput } from '../ui/number-input';
import { SectionLink } from '../ui/section-link';
import { Stepper } from '../ui/stepper';
import {
  KS_EDIT_COMPETITION,
  KS_EDIT_FORMS,
  KS_EDIT_PAGES,
  KS_MEASUREMENT_COMPETITION,
  KS_MEASUREMENT_FORMS,
  KsEditPage,
} from './edit-state';
import { KS_COMPETITION, KS_COMPETITION_NO_RUNS, KS_PROBLEMS } from './import-state';
import { KS_JUDGES, KsJudgesState } from './judges-state';
import { KsImportReading } from './import-reading';
import { KsQualificationState, type QualificationStateName } from './qualification-state';
import { KsScheduleState, type ScheduleStateName } from './schedule-state';
import { KS_SCORES, KsScoreState } from './score-state';

/**
 * Dev/emulator-only page (`/__kitchen-sink`) that shows every shared component and input
 * state at once, plus every state of the home day schedule, the
 * competition import, the competition editing and the scoring: review evidence and the screenshot gate's target. Registered only through
 * `kitchen-sink.routes.emulator.ts`, so it never enters the production build.
 */
@Component({
  selector: 'app-kitchen-sink',
  imports: [
    Button,
    EditForm,
    Field,
    ImportPreview,
    ImportProblems,
    KsEditPage,
    KsImportReading,
    KsJudgesState,
    KsQualificationState,
    KsScheduleState,
    KsScoreState,
    Loader,
    NgTemplateOutlet,
    NumberInput,
    Page,
    SectionLink,
    Stepper,
  ],
  templateUrl: './kitchen-sink.html',
  styleUrl: './kitchen-sink.scss',
})
export class KitchenSink {
  protected readonly competition = KS_COMPETITION;
  protected readonly competitionNoRuns = KS_COMPETITION_NO_RUNS;
  protected readonly problems = KS_PROBLEMS;
  protected readonly editPages = KS_EDIT_PAGES;
  protected readonly editForms = KS_EDIT_FORMS;
  protected readonly editCompetition = KS_EDIT_COMPETITION;
  protected readonly measurementForms = KS_MEASUREMENT_FORMS;
  protected readonly measurementCompetition = KS_MEASUREMENT_COMPETITION;

  protected readonly scores = KS_SCORES;
  protected readonly judgesStates = KS_JUDGES;

  protected readonly qualificationStates: { name: QualificationStateName; label: string }[] = [
    { name: 'review', label: 'Averaged and flagged (>50% gap)' },
    { name: 'empty', label: 'Empty' },
  ];

  protected readonly scheduleStates: { name: ScheduleStateName; label: string }[] = [
    { name: 'in-progress', label: 'Run in progress' },
    { name: 'no-runs', label: 'No runs for this judge' },
    { name: 'empty', label: 'Empty day' },
    { name: 'loading', label: 'Loading' },
    { name: 'waiting', label: 'Waiting for a connection (empty cache, offline)' },
    { name: 'offline', label: 'Offline, cached schedule' },
    { name: 'error', label: 'Error' },
  ];
}

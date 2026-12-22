import { Component } from '@angular/core';
import { Button } from '../ui/button';
import { Loader } from '../ui/loader';
import { Page } from '../ui/page';
import { KsScheduleState, type ScheduleStateName } from './schedule-state';

/**
 * Dev/emulator-only page (`/__kitchen-sink`) that shows every shared component and input
 * state at once, plus every state of the home day schedule: review evidence and the screenshot
 * gate's target. Registered only through
 * `kitchen-sink.routes.emulator.ts`, so it never enters the production build.
 */
@Component({
  selector: 'app-kitchen-sink',
  imports: [Button, KsScheduleState, Loader, Page],
  templateUrl: './kitchen-sink.html',
  styleUrl: './kitchen-sink.scss',
})
export class KitchenSink {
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

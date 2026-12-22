import { Component } from '@angular/core';
import { Button } from '../ui/button';
import { Loader } from '../ui/loader';
import { Page } from '../ui/page';

/**
 * Dev/emulator-only page (`/__kitchen-sink`) that shows every shared component and input
 * state at once: review evidence and the screenshot gate's target. Registered only through
 * `kitchen-sink.routes.emulator.ts`, so it never enters the production build.
 */
@Component({
  selector: 'app-kitchen-sink',
  imports: [Button, Loader, Page],
  templateUrl: './kitchen-sink.html',
  styleUrl: './kitchen-sink.scss',
})
export class KitchenSink {}

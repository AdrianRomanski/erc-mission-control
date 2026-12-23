import type { CanMatchFn } from '@angular/router';

/** The pages of `/competition/edit/:section`. */
export const EDIT_SECTIONS = [
  { path: 'teams', label: 'Teams' },
  { path: 'tasks', label: 'Tasks and rules' },
  { path: 'schedule', label: 'Schedule' },
] as const;

export type EditSection = (typeof EDIT_SECTIONS)[number]['path'];

export const knownEditSection: CanMatchFn = (_route, segments) =>
  EDIT_SECTIONS.some(({ path }) => path === segments[segments.length - 1]?.path);

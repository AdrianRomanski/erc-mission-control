// Where a competition lives in Firestore, shared by the client, the rules tests and the seed script.
// Erasable TypeScript only (no enum, namespace or parameter properties): tools/seed-schedule loads
// this file through Node's built-in type stripping.

/** Every import creates one document here; its teams, tasks and runs are subcollections. */
export const EDITIONS_COLLECTION = 'editions';
export const TEAMS_SUBCOLLECTION = 'teams';
export const TASKS_SUBCOLLECTION = 'tasks';
/** Points at the edition judges work with: `{ editionId, name }`. */
export const CURRENT_EDITION_PATH = 'config/currentEdition';

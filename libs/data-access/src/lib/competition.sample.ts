// Test data only (not exported from the library): a small, valid competition in template rows, used
// by the unit tests, the rules tests and the e2e. Teams and judges are invented.
import type { CellValue } from './competition';

export interface SampleRows {
  teams: CellValue[][];
  tasks: CellValue[][];
  items: CellValue[][];
  schedule: CellValue[][];
}

export function sampleRows(): SampleRows {
  return {
    teams: [
      ['T01', 'Rover Team Alpha', 'Poland, Wrocław'],
      ['T02', 'Mars Explorers', 'Germany, Munich'],
    ],
    tasks: [
      ['probing', 'Probing', '7:30 -10%; 12:30 -20%; 17:30 -30%; 22:30 -40%'],
      ['presentation', 'Presentation', null],
    ],
    // prettier-ignore
    items: [
      ['probing', 'O/PRB-010', 'Find probes', '40 pts per probe.', 'per unit', 40, 3, null, null],
      ['probing', 'O/PRB-020', 'Load probes', '20 pts per probe.', 'per unit', 20, 3, null, null],
      ['probing', 'O/PRB-050', 'Finish line', 'Only with 3 probes.', 'yes/no', 20, null, 'O/PRB-020', null],
      ['probing', 'O/PRB-110', 'Observer contact', '-20 pts each time.', 'penalty', -20, null, null, 3],
      ['presentation', 'O/PRS-010', 'Content', 'Up to 50 pts.', 'manual', 50, null, null, null],
    ],
    // prettier-ignore
    schedule: [
      ['2027-09-10', '09:00', '09:30', 'probing', 'T01', 'jo.judge@example.test', 'Jo Judge', 'gina.google@example.test', 'Gina Google'],
      ['2027-09-10', '10:00', '10:30', 'probing', 'T02', 'jo.judge@example.test', 'Jo Judge', null, null],
    ],
  };
}

// How a competition's documents map to the contract in competition.ts, for the import, the editing
// and the tests. Pure: each SDK passes in its own timestamp type.
import {
  type Competition,
  type CompetitionItem,
  type CompetitionRun,
  type CompetitionTask,
  type CompetitionTeam,
  ITEM_TYPE_LABELS,
  venueWallClock,
} from './competition';
import type { ScheduleJudge, StoredSlot } from './schedule';

export interface StoredDocument {
  id: string;
  data: Record<string, unknown>;
}

export function toStoredSlot<T>(
  run: CompetitionRun,
  toTimestamp: (date: Date) => T,
): StoredSlot<T> {
  return {
    startsAt: toTimestamp(run.startsAt),
    endsAt: toTimestamp(run.endsAt),
    taskId: run.task.id,
    taskName: run.task.name,
    teamId: run.team.id,
    teamName: run.team.name,
    teamOrigin: run.team.origin,
    judges: run.judges,
    judgeEmails: run.judges.map((judge) => judge.email),
    ...(run.task.qualification ? { qualification: true } : {}),
  };
}

/**
 * Reads a whole stored competition. Throws on a malformed document: leaving it out, as the schedule
 * view does, would make it look deleted to whoever edits the competition.
 */
export function fromStored(stored: {
  teams: StoredDocument[];
  tasks: StoredDocument[];
  runs: StoredDocument[];
}): Competition {
  const runs = stored.runs.map(toRun);
  runs.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id));
  const tasks = stored.tasks.map((task) => ({
    order: Number(task.data['order']),
    ...toTask(task),
  }));
  tasks.sort((a, b) => a.order - b.order);
  return {
    teams: stored.teams.map(toTeam),
    tasks: tasks.map(({ order: _order, ...task }) => task),
    runs,
  };
}

function malformed(kind: string, id: string): never {
  throw new Error(`The stored ${kind} "${id}" is malformed`);
}

function allText(values: unknown[]): values is string[] {
  return values.every((value) => typeof value === 'string');
}

function toTeam({ id, data }: StoredDocument): CompetitionTeam {
  const { name, origin } = data as Partial<CompetitionTeam>;
  return allText([name, origin]) ? { id, name: name!, origin: origin! } : malformed('team', id);
}

export function toTask({ id, data }: StoredDocument): CompetitionTask {
  const { name, timeDeductions, items, qualification } = data as Partial<CompetitionTask>;
  const valid =
    typeof name === 'string' &&
    Array.isArray(timeDeductions) &&
    Array.isArray(items) &&
    items.every(isItem);
  return valid
    ? { id, name, timeDeductions, items, ...(qualification ? { qualification: true } : {}) }
    : malformed('task', id);
}

function isItem(value: Partial<CompetitionItem> | null): value is CompetitionItem {
  return (
    !!value &&
    allText([value.ruleId, value.title, value.description]) &&
    typeof value.points === 'number' &&
    Object.keys(ITEM_TYPE_LABELS).includes(String(value.type)) &&
    (value.type !== 'bands' || (allText([value.unit]) && Array.isArray(value.bands))) &&
    (value.type !== 'formula' ||
      (allText([value.unit]) &&
        Array.isArray(value.formula) &&
        typeof value.minPoints === 'number'))
  );
}

export function toRun({ id, data }: StoredDocument): CompetitionRun {
  const slot = data as Partial<StoredSlot<{ toDate(): Date }>>;
  const { startsAt, endsAt, taskId, taskName, teamId, teamName, teamOrigin, judges } = slot;
  const valid =
    typeof startsAt?.toDate === 'function' &&
    typeof endsAt?.toDate === 'function' &&
    allText([taskId, taskName, teamId, teamName, teamOrigin]) &&
    Array.isArray(judges) &&
    judges.every((judge: Partial<ScheduleJudge> | null) => allText([judge?.email, judge?.name]));
  if (!valid) {
    return malformed('run', id);
  }
  return {
    id,
    date: venueWallClock(startsAt.toDate()).date,
    startsAt: startsAt.toDate(),
    endsAt: endsAt.toDate(),
    task: {
      id: taskId!,
      name: taskName!,
      ...(slot.qualification ? { qualification: true } : {}),
    },
    team: { id: teamId!, name: teamName!, origin: teamOrigin! },
    judges: judges.map(({ email, name }) => ({ email, name })),
  };
}

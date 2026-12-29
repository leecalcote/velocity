import type { PanelReads, SqlAnswer } from "@infinitary/contracts";
import { useEffect, useMemo, useState } from "react";

/**
 * Velocity, read from the app's own record, counted over every device's work.
 *
 * - A task completed is a work task that closed as done (merged, finished or
 *   any other done reason). Questions, decisions and operations are cards, not
 *   work, and dropped work did not finish, so neither counts.
 * - A pull request merged is a `merged` line on a task's timeline. Several tasks
 *   in one batch share one pull request and one line text (its number and
 *   address), so a pull request counts once, at its first merge line.
 */

const HOUR = 3_600_000;
/** Days the record is read back, today included: what the card's by-day chart draws. */
export const DAYS = 14;
/** Clock hours the card's by-hour chart draws, the current hour last. */
export const CARD_HOURS = 24;
/** Clock hours and days the panel lists, newest first. */
export const PANEL_HOURS = 6;
export const PANEL_DAYS = 7;

/**
 * Counts per hour since `start` (a local midnight), one row per series and hour that has any.
 * The read binds `start` as a real number, which makes the division real too (329.6, not 329),
 * so each hour index is cast to a whole number or it would match no clock hour.
 */
const BY_HOUR = `
  SELECT 'task' AS what, CAST((closed_at - ?) / ${HOUR} AS INTEGER) AS hour, COUNT(*) AS n
  FROM v_tasks_v1
  WHERE status = 'done' AND kind = 'work' AND closed_at >= ?
  GROUP BY hour
  UNION ALL
  SELECT 'pr' AS what, CAST((first_at - ?) / ${HOUR} AS INTEGER) AS hour, COUNT(*) AS n
  FROM (
    SELECT MIN(at) AS first_at
    FROM v_task_events_v1
    WHERE kind = 'merged' AND at >= ?
    GROUP BY text
  )
  GROUP BY hour`;

export type Pair = { tasks: number; prs: number };
export type Bucket = Pair & { start: number };

export type Velocity = {
  /** One per local day, oldest first, today last: `DAYS` of them. */
  days: Bucket[];
  /** One per clock hour, oldest first, the current hour last. */
  hours: Bucket[];
  /** Anything at all in the days read back. */
  any: boolean;
};

const localMidnight = (at: number, daysBack = 0) => {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysBack);
  return d.getTime();
};

const hourStart = (at: number) => {
  const d = new Date(at);
  d.setMinutes(0, 0, 0);
  return d.getTime();
};

const rowsOf = (answer: SqlAnswer | null) => {
  if (!answer) return null;
  if ("refused" in answer) {
    // A refusal is this panel's own bug, never the captain's news: draw nothing and say why here.
    console.error(`Velocity: a query was refused (${answer.refused}): ${answer.message}`);
    return null;
  }
  return answer.rows;
};

/** The minute's clock, moving once a minute so a new hour or day starts on time. */
const useMinute = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
};

type Counted = { at: number; series: keyof Pair; n: number };

/** What was finished on every device since `start`, already counted by the hour; null until the read lands. */
function countedByHour(byHour: SqlAnswer | null, start: number): Counted[] | null {
  const rows = rowsOf(byHour);
  if (!rows) return null;
  const counted: Counted[] = [];
  for (const row of rows) {
    const hour = Number(row.hour);
    const n = Number(row.n);
    if (!Number.isFinite(hour) || !Number.isFinite(n)) continue;
    if (row.what === "task" || row.what === "pr") counted.push({ at: start + hour * HOUR, series: row.what === "task" ? "tasks" : "prs", n });
  }
  return counted;
}

function bucketsOf(counted: Counted[], thisHour: number): Velocity {
  // Per clock hour: local hours start on whole hours in any zone whose offset is a whole number of hours.
  const perHour = new Map<number, Pair>();
  for (const { at, series, n } of counted) {
    const hour = hourStart(at);
    const pair = perHour.get(hour) ?? { tasks: 0, prs: 0 };
    pair[series] += n;
    perHour.set(hour, pair);
  }

  const days: Bucket[] = [];
  for (let back = DAYS - 1; back >= 0; back -= 1) {
    days.push({ start: localMidnight(thisHour, back), tasks: 0, prs: 0 });
  }
  for (const [at, pair] of perHour) {
    // The last day whose midnight is at or before this hour; counted by its own calendar,
    // so a 23- or 25-hour day around a clock change sums exactly its own hours.
    for (let i = days.length - 1; i >= 0; i -= 1) {
      if (at >= days[i].start) {
        days[i].tasks += pair.tasks;
        days[i].prs += pair.prs;
        break;
      }
    }
  }

  const hours: Bucket[] = [];
  for (let back = CARD_HOURS - 1; back >= 0; back -= 1) {
    const at = thisHour - back * HOUR;
    const pair = perHour.get(at) ?? { tasks: 0, prs: 0 };
    hours.push({ start: at, ...pair });
  }

  return { days, hours, any: days.some((d) => d.tasks > 0 || d.prs > 0) };
}

/** Live counts per day and per clock hour, or null until the read lands (or when it was refused). */
export function useVelocity(reads: PanelReads): Velocity | null {
  const now = useMinute();
  const start = localMidnight(now, DAYS - 1);
  const thisHour = hourStart(now);

  const [byHour, setByHour] = useState<SqlAnswer | null>(null);
  useEffect(
    () => reads.subscribe("sql", { sql: BY_HOUR, params: [start, start, start, start] }, setByHour),
    [reads, start],
  );

  return useMemo(() => {
    const counted = countedByHour(byHour, start);
    return counted && bucketsOf(counted, thisHour);
  }, [byHour, start, thisHour]);
}

/** An hour the way a clock says it: "4 PM". */
export const hourName = (at: number) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric" }).replace(/\u202f/g, " ");

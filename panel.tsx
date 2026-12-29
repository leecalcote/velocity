import type { PanelProps } from "@infinitary/contracts";
import { MicroLabel } from "@infinitary/ui";
import { useEffect } from "react";
import { hourName, PANEL_DAYS, PANEL_HOURS, useVelocity, type Bucket } from "./velocity";
import styles from "./velocity.css";

/**
 * Velocity: work tasks completed and pull requests merged, as plain counts - one row for
 * each of the last six clock hours and one for each of the last seven days, newest first,
 * across every device. The current hour and today are still running, so their rows read
 * brighter. The chart button in the header puts up the longer by-day and by-hour card.
 */
export default function Panel({ reads, rail }: PanelProps) {
  const velocity = useVelocity(reads);

  // Shown while the last two weeks hold anything to count; a fortnight of nothing is not news.
  useEffect(() => {
    if (velocity) rail?.show(velocity.any, "Nothing completed or merged in two weeks");
  }, [rail, velocity]);

  const today = velocity?.days[velocity.days.length - 1];
  useEffect(() => {
    if (!today) return;
    rail?.summarize([{ text: `${today.tasks} tasks` }, { text: `${today.prs} PRs today` }]);
  }, [rail, today?.tasks, today?.prs]);
  useEffect(() => () => rail?.summarize(null), [rail]);

  if (!velocity) return null;

  const hours = velocity.hours.slice(-PANEL_HOURS).reverse();
  const days = velocity.days.slice(-PANEL_DAYS).reverse();

  const heading = (label: string, gap: boolean) => (
    <tr className={gap ? "heading gap" : "heading"}>
      <th scope="colgroup">
        <MicroLabel>{label}</MicroLabel>
      </th>
      <th scope="col" title="Work tasks closed as done">
        Tasks
      </th>
      <th scope="col" title="Pull requests merged">
        PRs
      </th>
    </tr>
  );

  const row = (b: Bucket, label: string, current: boolean, title?: string) => (
    <tr key={b.start} className={current ? "current" : undefined}>
      <th scope="row" title={title}>
        {label}
      </th>
      <td className={b.tasks === 0 ? "zero" : undefined}>{b.tasks}</td>
      <td className={b.prs === 0 ? "zero" : undefined}>{b.prs}</td>
    </tr>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      <style>{styles}</style>
      <table className="velocity-table">
        <tbody>
          {heading(`Last ${PANEL_HOURS} hours`, false)}
          {hours.map((b, i) =>
            row(b, hourName(b.start), i === 0, `${hourName(b.start)} to ${hourName(b.start + 3_600_000)}${i === 0 ? ", so far" : ""}`),
          )}
        </tbody>
        <tbody>
          {heading(`Last ${PANEL_DAYS} days`, true)}
          {days.map((b, i) => row(b, dayName(b.start, i), i === 0, i === 0 ? "Today, so far" : undefined))}
        </tbody>
      </table>
    </div>
  );
}

/** Today by name, yesterday by name, earlier days as "Tue Dec 8". */
const dayName = (at: number, back: number) => {
  if (back === 0) return "Today";
  if (back === 1) return "Yesterday";
  const d = new Date(at);
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.toLocaleDateString("en-US", { month: "short" })} ${d.getDate()}`;
};

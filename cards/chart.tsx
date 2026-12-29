import type { PanelProps } from "@infinitary/contracts";
import { Empty, MicroLabel } from "@infinitary/ui";
import { CARD_HOURS, hourName, useVelocity, type Bucket, type Pair } from "../velocity";

/** The drawing's own units: one per pixel in a wide card, scaling down in a narrower one. */
const WIDTH = 720;
const LABEL_WIDTH = 96;
const LANE_HEIGHT = 64;
const COUNT_ROOM = 18;
const LANE_GAP = 12;
const AXIS_ROOM = 20;

const SERIES: { key: keyof Pair; name: string }[] = [
  { key: "tasks", name: "Tasks" },
  { key: "prs", name: "PRs" },
];

const mono = { fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" } as const;

/**
 * Two lanes over shared columns, tasks above pull requests, each lane on its own scale so a
 * quiet series still reads. The current column (today, this hour) is the one lit bar; every
 * column with anything carries its count over the bar.
 */
function Lanes({ buckets, label, axis, aria }: {
  buckets: Bucket[];
  label: (b: Bucket, i: number) => string | null;
  axis: string;
  aria: string;
}) {
  const plot = WIDTH - LABEL_WIDTH;
  const column = plot / buckets.length;
  const barWidth = Math.min(18, Math.max(6, column * 0.5));
  const laneTotal = LANE_HEIGHT + COUNT_ROOM + LANE_GAP;
  const height = SERIES.length * laneTotal + AXIS_ROOM;
  const last = buckets.length - 1;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} width="100%" role="img" aria-label={aria}>
      {SERIES.map((series, lane) => {
        const top = lane * laneTotal;
        const base = top + laneTotal;
        const max = Math.max(1, ...buckets.map((b) => b[series.key]));
        const total = buckets.reduce((sum, b) => sum + b[series.key], 0);
        return (
          <g key={series.key}>
            <text x={0} y={base - 22} style={{ fill: "var(--fg-1)", fontSize: "var(--text-sm)" }}>
              {series.name}
            </text>
            <text x={0} y={base - 6} style={{ ...mono, fill: "var(--fg-3)" }}>
              {`${total} in all`}
            </text>
            <line x1={LABEL_WIDTH} x2={WIDTH} y1={base + 0.5} y2={base + 0.5} style={{ stroke: "var(--line-1)" }} />
            {buckets.map((b, i) => {
              const value = b[series.key];
              const current = i === last;
              const h = value === 0 ? 0 : Math.max(2, (value / max) * LANE_HEIGHT);
              const x = LABEL_WIDTH + i * column + (column - barWidth) / 2;
              return (
                <g key={b.start}>
                  {h > 0 && (
                    <rect
                      x={x}
                      y={base - h}
                      width={barWidth}
                      height={h}
                      rx={2}
                      style={{ fill: current ? "var(--accent)" : "var(--fg-3)" }}
                    />
                  )}
                  {value > 0 && (
                    <text
                      x={x + barWidth / 2}
                      y={base - h - 4}
                      textAnchor="middle"
                      style={{ ...mono, fill: current ? "var(--fg-1)" : "var(--fg-2)" }}
                    >
                      {value}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
      {buckets.map((b, i) => {
        const text = label(b, i);
        if (!text) return null;
        return (
          <text
            key={b.start}
            x={LABEL_WIDTH + i * column + column / 2}
            y={height - 4}
            textAnchor="middle"
            style={{ ...mono, fill: i === last ? "var(--fg-1)" : "var(--fg-3)" }}
          >
            {text}
          </text>
        );
      })}
      <text x={0} y={height - 4} style={{ ...mono, fill: "var(--fg-3)" }}>
        {axis}
      </text>
    </svg>
  );
}

const dayLabel = (b: Bucket, i: number, last: number) => {
  if (i === last) return "Today";
  const d = new Date(b.start);
  // The month only where it starts or the chart does, so neighbouring dates never run together.
  return i === 0 || d.getDate() === 1 ? `${d.toLocaleDateString("en-US", { month: "short" })} ${d.getDate()}` : String(d.getDate());
};

const hourLabel = (b: Bucket, i: number, last: number) => {
  if (i === last) return "Now";
  // Every third hour, counted back from now so the labels never crowd the current column.
  if ((last - i) % 3 !== 0) return null;
  return hourName(b.start);
};

/** The card the chart button puts up: completions and merges per day and per hour. */
export default function Chart({ reads }: PanelProps) {
  const velocity = useVelocity(reads);
  if (!velocity) return <Empty>Reading the record</Empty>;

  const { days, hours } = velocity;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)", padding: "var(--space-4)" }}>
      <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <MicroLabel>Per day · last {days.length} days</MicroLabel>
        <Lanes
          buckets={days}
          label={(b, i) => dayLabel(b, i, days.length - 1)}
          axis="Day"
          aria={`Tasks completed and pull requests merged on each of the last ${days.length} days, today last`}
        />
      </section>
      <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <MicroLabel>Per hour · last {CARD_HOURS} hours</MicroLabel>
        <Lanes
          buckets={hours}
          label={(b, i) => hourLabel(b, i, hours.length - 1)}
          axis="Hour"
          aria={`Tasks completed and pull requests merged in each of the last ${CARD_HOURS} clock hours, the current hour last`}
        />
      </section>
    </div>
  );
}

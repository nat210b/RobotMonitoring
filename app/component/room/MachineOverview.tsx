"use client";

import { useMemo } from "react";
import type { Robot } from "@/app/lib/robots";
import {
  Badge,
  BarChart,
  Card,
  DataTable,
  DonutChart,
  MiddleTruncate,
  StatCard,
  cn,
  type Column,
} from "../ui";
import { ROOM_LAYOUT, ROOM_SECTIONS } from "./floorPlan";
import { formatCount } from "@/app/lib/formatCount";
import {
  DEFAULT_YIELD_LIMITS,
  formatYield,
  yieldTone,
  type YieldLimits,
} from "@/app/lib/yieldTone";

type MachinePower = "ON" | "OFF";
type Row = {
  id: string;
  /** Robot name, or the machine id when it has none. */ name: string;
  section: string;
  power: MachinePower;
};

const SECTION_OF = new Map(
  ROOM_SECTIONS.flatMap((s) =>
    s.machineIds.map((id) => [id, s.label] as const),
  ),
);

const COLUMNS: Column<Row>[] = [
  // Long names and section names are cut in the middle, so endings like unit numbers or "Ass'y" stay visible.
  {
    key: "id",
    header: "Machine",
    cell: (r) => (
      <MiddleTruncate text={r.name} className="max-w-36 font-medium" />
    ),
    sortValue: (r) => r.name,
    className: "!px-3 !py-1.5 !text-xs",
  },
  {
    key: "section",
    header: "Section",
    cell: (r) => (
      <MiddleTruncate text={r.section} className="max-w-36 text-muted" />
    ),
    sortValue: (r) => r.section,
    className: "!px-3 !py-1.5 !text-xs",
  },
  {
    key: "power",
    header: "Status",
    cell: (r) => (
      <Badge tone={r.power === "ON" ? "brand" : "neutral"}>{r.power}</Badge>
    ),
    sortValue: (r) => r.power,
    align: "right",
    className: "!px-3 !py-1.5 !text-xs",
  },
];

/**
 * Left-hand overview: ring chart of how many machines are ON, a bar per section, and a table of
 * every machine's ON / OFF state, taken from each robot's robotPower (no robot or no value counts as OFF).
 */
export function MachineOverview({
  onSelect,
  power,
  robots,
  passCount,
  failCount,
  sectionCounts,
  hourly,
  yieldLimits = DEFAULT_YIELD_LIMITS,
  className,
}: {
  /** Fail-% limits that colour each section's yield (amber / red). */ yieldLimits?: YieldLimits;
  /** PASS / FAIL logs per clock hour (oldest first); drawn as the "Output / hr" bars when given. */ hourly?: {
    labels: string[];
    pass: number[];
    fail: number[];
  };
  /** PASS / FAIL per section id; listed under the section bars when given. */ sectionCounts?: Record<
    string,
    { pass: number; fail: number }
  >;
  onSelect: (machineId: string) => void;
  /** PASS / FAIL totals of the status log; the two cards are shown under the ring chart when both are given. */ passCount?: number;
  failCount?: number;
  power: Record<string, boolean | undefined>;
  /** Robot records keyed by machine id. */ robots: Map<string, Robot>;
  className?: string;
}) {
  const { rows, on, sections } = useMemo(() => {
    // Default order: machines that have a robot record first (ON before OFF), machines with no value last.
    // Array.sort is stable, so each group keeps the room layout order; header clicks still re-sort.
    const rank = (id: string) =>
      !robots.has(id) ? 2 : power[id] === true ? 0 : 1;
    const rows = ROOM_LAYOUT.map((m): Row => ({
      id: m.id,
      name: robots.get(m.id)?.robotName?.trim() || m.id,
      section: SECTION_OF.get(m.id) ?? "—",
      power: power[m.id] === true ? "ON" : "OFF",
    })).sort((a, b) => rank(a.id) - rank(b.id));
    const sections = ROOM_SECTIONS.map((s) => ({
      id: s.id,
      label: s.label,
      color: s.color,
      total: s.machineIds.length,
      on: s.machineIds.filter((id) => power[id] === true).length,
    }));
    return { rows, on: rows.filter((r) => r.power === "ON").length, sections };
  }, [power, robots]);
  const off = rows.length - on;
  // Pass rate per hour in percent: pass / (pass + fail) × 100; null (no point; the line joins the hours either side) for an hour with no logs
  const passRate = useMemo(
    () =>
      hourly?.pass.map((p, i) =>
        p + hourly.fail[i] ? (p / (p + hourly.fail[i])) * 100 : null,
      ) ?? [],
    [hourly],
  );

  return (
    <aside
      className={cn(
        "hud flex min-h-0 flex-col overflow-hidden rounded-card border border-line bg-surface text-foreground",
        className,
      )}
    >
      {/* The content scrolls in here, so the HUD corner brackets of the aside stay pinned to its real corners. */}
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-4">
        {/* Same layout as PASS / FAIL below: ring of machines ON vs OFF (its centre is the ON share) beside the two counts. */}
        <Card compact title="Machine status" className="shrink-0 shadow-none!">
          <div className="flex items-center gap-3">
            <DonutChart
              size={84}
              thickness={0.22}
              segments={
                rows.length
                  ? [
                      { label: "ON", value: on, color: "var(--brand)" },
                      { label: "OFF", value: off, color: "var(--danger)" },
                    ]
                  : [{ label: "No machines", value: 1, color: "var(--muted)" }]
              }
            >
              <b className="text-lg">
                {rows.length ? `${Math.round((on / rows.length) * 100)}%` : "—"}
              </b>
            </DonutChart>
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
              <StatCard label="ON" value={formatCount(on)} tone="brand" />
              <StatCard label="OFF" value={formatCount(off)} tone="danger" />
            </div>
          </div>
        </Card>

        {passCount !== undefined && failCount !== undefined && (
          <Card compact title="Output" className="shrink-0 shadow-none!">
            <div className="flex items-center gap-3">
              {/* Performance = PASS share of all inspections: pass / (pass + fail). Gray ring while there are none. */}
              <DonutChart
                size={84}
                thickness={0.22}
                segments={
                  passCount + failCount > 0
                    ? [
                        {
                          label: "Pass",
                          value: passCount,
                          color: "var(--success)",
                        },
                        {
                          label: "Fail",
                          value: failCount,
                          color: "var(--danger)",
                        },
                      ]
                    : [
                        {
                          label: "No inspections",
                          value: 1,
                          color: "var(--muted)",
                        },
                      ]
                }
              >
                <b className="text-lg">
                  {passCount + failCount > 0
                    ? `${Math.round((passCount / (passCount + failCount)) * 100)}%`
                    : "—"}
                </b>
              </DonutChart>
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                <StatCard
                  label="Pass"
                  value={formatCount(passCount)}
                  tone="success"
                />
                <StatCard
                  label="Fail"
                  value={formatCount(failCount)}
                  tone="danger"
                />
              </div>
            </div>
          </Card>
        )}

        {hourly && (
          <div>
            <h3 className="hud-title mb-1 text-[11px] font-semibold text-muted">
              Output / hrs
            </h3>
            {/* Stacked PASS / FAIL bars per hour, with the pass rate (pass / all logs that hour × 100) as a line on the right-hand % scale */}
            <BarChart
              vertical
              height={96}
              labels={hourly.labels}
              series={[
                { label: "Pass", data: hourly.pass, color: "var(--success)" },
                { label: "Fail", data: hourly.fail, color: "var(--danger)" },
              ]}
              line={{
                label: "Pass rate",
                data: passRate,
                color: "var(--brand)",
              }}
            />
          </div>
        )}

        {sectionCounts && (
          // One table, so the number columns size to the widest count and line up across every section.
          <table
            aria-label="Total, PASS, FAIL and yield per section"
            className="w-full text-xs tabular-nums"
          >
            <thead>
              <tr className="text-[10px] tracking-wider text-muted">
                <th className="pb-1 text-left font-medium">SECTION</th>
                <th className="pb-1 pl-6 text-right font-medium">TOTAL</th>
                <th className="pb-1 pl-6 text-right font-medium">PASS</th>
                <th className="pb-1 pl-6 text-right font-medium">FAIL</th>
                <th className="pb-1 pl-6 text-right font-medium">YIELD</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((s) => {
                const pass = sectionCounts[s.id]?.pass ?? 0;
                const fail = sectionCounts[s.id]?.fail ?? 0;
                const yieldPct =
                  pass + fail ? (pass / (pass + fail)) * 100 : null;
                const tone =
                  yieldPct === null ? null : yieldTone(yieldPct, yieldLimits);
                return (
                  <tr key={s.id}>
                    {/* max-w-0 + w-full: the label takes the leftover width and truncates instead of pushing the numbers */}
                    <td className="w-full max-w-0 py-0.5">
                      <span className="flex items-center gap-2">
                        <span className="truncate" title={s.label}>
                          {s.label}
                        </span>
                      </span>
                    </td>
                    <td className="py-0.5 pl-6 text-right font-semibold whitespace-nowrap">
                      {formatCount(pass + fail)}
                    </td>
                    <td className="py-0.5 pl-6 text-right font-semibold whitespace-nowrap text-success-light">
                      {formatCount(pass)}
                    </td>
                    <td className="py-0.5 pl-6 text-right font-semibold whitespace-nowrap text-danger">
                      {formatCount(fail)}
                    </td>
                    <td
                      className={cn(
                        "py-0.5 pl-6 text-right font-semibold whitespace-nowrap",
                        tone === "success"
                          ? "text-success-light"
                          : tone === "warning"
                            ? "text-warning"
                            : tone === "danger"
                              ? "text-danger"
                              : "text-muted",
                      )}
                    >
                      {yieldPct === null ? "—" : `${formatYield(yieldPct, 1)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <DataTable
          columns={COLUMNS}
          data={rows}
          rowKey={(r) => r.id}
          pageSize={7}
          compact
          caption="Machine ON / OFF status"
          onRowClick={(r) => onSelect(r.id)}
          className="shrink-0 text-xs"
        />
      </div>
    </aside>
  );
}

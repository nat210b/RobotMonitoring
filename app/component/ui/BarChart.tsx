"use client";

import { useEffect, useRef } from "react";
import { BarController, BarElement, CategoryScale, Chart, LinearScale, LineController, LineElement, PointElement, Tooltip, type ChartDataset } from "chart.js";
import { cn } from "./cn";
import { resolveColor, useThemeVersion } from "./chartTheme";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, LineController, LineElement, PointElement, Tooltip);

export interface BarSeries {
  label: string;
  data: number[];
  /** One colour for the whole series, or one per bar. Any CSS colour, e.g. "var(--surface-3)". */
  color: string | string[];
}

/** A line drawn over vertical bars against its own 0–100 % scale on the right (e.g. a pass rate). */
export interface BarLine {
  label: string;
  /** One value per bar, in percent (0–100); null has no point (e.g. an hour with no data) and the line joins the points either side. */
  data: (number | null)[];
  /** Any CSS colour, e.g. "var(--brand)". */
  color: string;
  /** A flat dashed reference line at this % (e.g. the target yield), on the same right-hand scale. */
  target?: number;
}

export interface BarChartProps {
  /** One label per bar. */
  labels: string[];
  /** Series stacked end to end in each bar. */
  series: BarSeries[];
  /** Make every bar the same length, split by each series' share of that bar (the tooltip still shows the real numbers). */
  fill?: boolean;
  /** Height of each bar row in px (horizontal bars). */
  rowHeight?: number;
  /** Longest label shown in full; longer ones end in "…" (the tooltip keeps the whole name). */
  maxLabelLength?: number;
  /** Upright columns along the bottom instead of horizontal bars, with a small count scale on the left. */
  vertical?: boolean;
  /** Chart height in px for vertical bars. */
  height?: number;
  /** Vertical bars only: a percentage line over the bars, with a 0–100 % scale on the right. */
  line?: BarLine;
  className?: string;
}

type Input = { labels: string[]; series: BarSeries[]; line?: BarLine };

/**
 * Stacked bar chart (Chart.js), one bar per label: horizontal by default, or vertical columns, optionally with a
 * percentage line over the columns. The chart is
 * built once (and again only when the theme or layout options change); new data is applied in place, so the
 * bars grow or shrink from where they are instead of replaying their opening animation.
 */
export function BarChart({ labels, series, fill = false, rowHeight = 20, maxLabelLength = 18, vertical = false, height = 96, line, className }: BarChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart<"bar" | "line", (number | null)[], string> | null>(null);
  /** The data last applied, read by the tooltip for the real (unscaled) numbers. */
  const inputRef = useRef<Input>({ labels: [], series: [] });
  const theme = useThemeVersion();
  const withLine = vertical && !!line;
  const key = JSON.stringify({ labels, series, line: withLine ? line : undefined });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const muted = resolveColor("var(--muted)");
    const truncate = (label: string) => (label.length > maxLabelLength ? `${label.slice(0, maxLabelLength - 1)}…` : label);
    const chart = new Chart<"bar" | "line", (number | null)[], string>(canvas, {
      type: "bar",
      data: { labels: [], datasets: [] },
      options: {
        indexAxis: vertical ? "x" : "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 500, easing: "easeOutCubic" },
        plugins: {
          legend: { display: false },
          tooltip: {
            // the flat target line (the dataset after the yield line) is not hoverable
            filter: (item) => !(inputRef.current.line?.target != null && item.datasetIndex === inputRef.current.series.length + 1),
            callbacks: {
              label: (ctx) => {
                const { series: bars, line: pct } = inputRef.current;
                // The line is the dataset after the bars: show its value as a rounded percentage
                if (pct && ctx.datasetIndex === bars.length) return `${ctx.dataset.label}: ${ctx.parsed.y == null ? "—" : `${Math.round(ctx.parsed.y)}%`}`;
                return `${ctx.dataset.label}: ${bars[ctx.datasetIndex]?.data[ctx.dataIndex] ?? 0}`;
              },
            },
          },
        },
        scales: vertical
          ? {
              x: {
                stacked: true,
                grid: { display: false },
                border: { display: false },
                ticks: { color: muted, font: { size: 9 }, maxRotation: 0, autoSkipPadding: 6 },
              },
              y: {
                stacked: true,
                beginAtZero: true,
                ...(fill ? { min: 0, max: 100 } : {}),
                border: { display: false },
                grid: { color: resolveColor("var(--border)"), lineWidth: 0.5 },
                ticks: { color: muted, font: { size: 9 }, precision: 0, maxTicksLimit: 3 },
              },
              // Right-hand percentage scale for the line; not stacked with the bars
              ...(withLine
                ? {
                    y1: {
                      position: "right" as const,
                      min: 0,
                      max: 100,
                      border: { display: false },
                      grid: { display: false },
                      ticks: { color: muted, font: { size: 9 }, stepSize: 50, callback: (v: string | number) => `${v}%` },
                    },
                  }
                : {}),
            }
          : {
              x: { stacked: true, display: false, ...(fill ? { min: 0, max: 100 } : {}) },
              y: {
                stacked: true,
                grid: { display: false },
                border: { display: false },
                ticks: {
                  crossAlign: "far", // labels flush left, bars start at the same x
                  color: resolveColor("var(--foreground)"),
                  font: { size: 11 },
                  callback(value) {
                    return truncate(String(this.getLabelForValue(Number(value))));
                  },
                },
              },
            },
      },
    });
    chartRef.current = chart; // filled by the effect below, which runs right after this one
    return () => {
      chart.destroy();
      chartRef.current = null;
    };
  }, [fill, maxLabelLength, vertical, withLine, theme]);

  // New data (or a freshly built chart): update in place so the bars animate from where they are.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const input = JSON.parse(key) as Input;
    inputRef.current = input;
    const totals = input.labels.map((_, i) => input.series.reduce((sum, s) => sum + (s.data[i] ?? 0), 0));
    const shown = (s: BarSeries) => (fill ? s.data.map((v, i) => (totals[i] ? (v / totals[i]) * 100 : 0)) : s.data);
    const pick = (c: string | string[]) => (Array.isArray(c) ? c.map(resolveColor) : resolveColor(c));
    chart.data.labels = input.labels;
    const styles: ChartDataset<"bar" | "line", (number | null)[]>[] = input.series.map((s) => ({ type: "bar" as const, label: s.label, data: shown(s), backgroundColor: pick(s.color), borderWidth: 0, barPercentage: vertical ? 0.7 : 0.55, categoryPercentage: 1 }));
    if (input.line) {
      const color = resolveColor(input.line.color);
      // order -1 draws the line on top of the bars
      styles.push({ type: "line" as const, label: input.line.label, data: input.line.data, yAxisID: "y1", order: -1, borderColor: color, backgroundColor: color, borderWidth: 1.5, pointRadius: 1.5, pointHoverRadius: 3, cubicInterpolationMode: "monotone" as const, spanGaps: true }); // monotone: smooth but never overshoots 0 / 100 %
    }
    if (input.line?.target != null) {
      const color = resolveColor("var(--foreground)");
      styles.push({ type: "line" as const, label: "Target", data: input.labels.map(() => input.line!.target!), yAxisID: "y1", order: -2, borderColor: color, backgroundColor: color, borderWidth: 1, borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 0 });
    }
    styles.forEach((style, i) => {
      // Keep each existing dataset object, so Chart.js animates its bars from the old values.
      if (chart.data.datasets[i]) Object.assign(chart.data.datasets[i], style);
      else chart.data.datasets.push(style);
    });
    chart.data.datasets.length = styles.length;
    chart.update();
  }, [key, fill, maxLabelLength, vertical, withLine, theme]);

  return (
    <div className={cn("relative w-full", className)} style={{ height: vertical ? height : labels.length * rowHeight }}>
      <canvas ref={canvasRef} role="img" aria-label={labels.map((l, i) => `${l}: ${series.map((s) => `${s.label} ${s.data[i]}`).join(", ")}${withLine && line.data[i] != null ? `, ${line.label} ${Math.round(line.data[i])}%` : ""}`).join("; ")} />
    </div>
  );
}

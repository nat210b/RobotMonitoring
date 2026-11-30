"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { MachineVideo } from "@/app/lib/machineVideos";
import type { SectionImage } from "@/app/lib/sectionImages";
import type { PanoramaLink, SectionPanorama } from "@/app/lib/sectionPanoramas";
import type { Robot } from "@/app/lib/robots";
import type { LampColor } from "../machine/parts";
import { workDay, type RobotStatusLogEntry } from "@/app/lib/robotStatus";
import type { BuildInfo } from "@/app/lib/buildInfo.server";
import { Badge, Button, Selector, StatusIcon, cn, usePresence } from "../ui";
import { ROOM_LAYOUT, ROOM_SECTIONS } from "./floorPlan";
import { RobotStatusBadge } from "../robot/RobotStatusBadge";
import { GearIcon, SettingsPanel } from "../settings/SettingsPanel";
import { useSettings } from "../settings/useSettings";
import { markAppReady } from "../signature/CpaiSplash";
import { MachineOverview } from "./MachineOverview";
import { PanoramaViewer } from "./PanoramaViewer";
import { pointLabel, sectionPanoramaSrc } from "@/app/lib/sectionPanoramas";
import { RobotStatusLog } from "../robot/RobotStatusLog";
import { RobotSidebar } from "../robot/RobotSidebar";
import { SectionSidebar } from "../robot/SectionSidebar";
import { StatusLogForm } from "../robot/StatusLogForm";
import { orderedMachineIds, type SectionOrder } from "@/app/lib/sectionOrder";
import { PRESENTATION_LOGS_KEY, PRESENTATION_MIX_KEY, PRESENTATION_RUNS_KEY, readPresentationLogs, readPresentationMix, readPresentationRuns, writePresentationLogs, type PresentationRun } from "@/app/lib/presentationLogs";
import Room from "./room";

/** Every robot record, keyed by the machine it belongs to. */
async function fetchRobots(): Promise<Map<string, Robot>> {
  const res = await fetch("/api/v1/robots", { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`);
  return new Map((data.robots as Robot[]).map((r) => [r.machineID, r]));
}

const HOUR_MS = 3_600_000;

/** Buttons in the bottom-right controls row: as tall as the camera-view toggle beside them (34 px, see .range-selector). */
const CONTROL_BUTTON = "h-[34px]! shadow-md";

/** PASS / FAIL logs per hour slot of the window (first = start of slot 0); logs outside it are ignored. */
function countPerHour(logs: RobotStatusLogEntry[], { first, hours }: { first: number; hours: number }) {
  const pass = new Array<number>(hours).fill(0);
  const fail = new Array<number>(hours).fill(0);
  for (const log of logs) {
    const slot = Math.floor((Date.parse(log.datetime) - first) / HOUR_MS);
    if (slot < 0 || slot >= hours) continue;
    if (log.status === "PASS") pass[slot]++;
    else if (log.status === "FAIL") fail[slot]++;
  }
  return { pass, fail };
}

/** Screen saver: the room's camera starts a slow orbit after a minute with no input. */
const IDLE_ROTATE_MS = 60_000;

/** Same data as before? Used by the pollers to keep the previous state object (so nothing re-renders) when a refresh brings no change. */
const sameData = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameRobots = (a: Map<string, Robot>, b: Map<string, Robot>) => a.size === b.size && sameData([...a], [...b]);

const errorText =(err: unknown) => (err instanceof Error ? err.message : "Could not load robots.");

/** Room page body: clickable 3D room filling the area, with the robot side bar floating over its left edge. */
export default function RoomWorkspace({ presentation = false, buildInfo }: { presentation?: boolean; buildInfo?: BuildInfo }) {
  const [liveRobots, setRobots] = useState<Map<string, Robot>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settings, updateSettings] = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Settings slides in from the right like a drawer and slides back out before it unmounts (320 ms = --duration-slow)
  const settingsDrawer = usePresence(settingsOpen, 320);
  const [view, setView] = useState<"iso" | "top" | "free">("free");
  // Section the camera is zoomed in on (click a section's floor or name); Escape or the section side bar's Back zooms back out.
  const [focusZoneId, setFocusZoneId] = useState<string | null>(null);
  const focusZone = ROOM_SECTIONS.find((s) => s.id === focusZoneId);
  // Machine picked from the section's list (on /show: picked anywhere): the camera zooms in on it, without
  // opening the edit side bar. Cleared whenever the section changes.
  const [focusMachineId, setFocusMachineId] = useState<string | null>(null);
  // The machine the camera is zoomed in on and the 3D room highlights: the one being edited, else the picked one.
  const activeMachineId = selectedId ?? focusMachineId;
  // The 360° viewer: open while true, showing the zoomed section's 360° video. Jumping to another section via its
  // hotspots keeps it open (selectZone is called with a section id, never null, from that path).
  const [panoramaOpen, setPanoramaOpen] = useState(false);
  const selectZone = useCallback((id: string | null) => {
    setFocusZoneId(id);
    setFocusMachineId(null);
    if (!id) setPanoramaOpen(false); // zooming back out to the whole room also leaves the 360° view
  }, []);
  // A section picked in the 3D room (its floor or name) shows the whole section, so a selected machine is let go:
  // the edit side bar closes and the camera frames the section.
  const selectZoneInRoom = useCallback(
    (zoneId: string | null) => {
      selectZone(zoneId);
      if (zoneId) setSelectedId(null);
    },
    [selectZone],
  );
  // A machine picked in the 3D room, the overview table or the status log. Main route: opens its edit side bar
  // (and, while another section is zoomed in, switches to the machine's own section, so closing the side bar lands
  // there). /show has no edit side bar: it zooms to the machine's section and picks the machine in that list.
  const selectMachine = useCallback(
    (id: string) => {
      const section = ROOM_SECTIONS.find((s) => s.machineIds.includes(id));
      if (presentation) {
        if (!section) return;
        selectZone(section.id);
        setFocusMachineId(id);
        return;
      }
      setSelectedId(id);
      setFocusMachineId(null);
      if (focusZoneId && section && section.id !== focusZoneId) selectZone(section.id);
    },
    [presentation, focusZoneId, selectZone],
  );
  const selectInRoom = useCallback((id: string | null) => (id ? selectMachine(id) : setSelectedId(null)), [selectMachine]);
  useEffect(() => {
    if (!focusZoneId) return;
    // Escape steps back out: from the 360° view to the section, from the machine to its section, then to the whole room.
    // Ignored while the edit side bar is open, so nothing changes behind it (it closes with its own buttons).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || selectedId || document.querySelector("dialog[open]")) return;
      if (panoramaOpen) setPanoramaOpen(false);
      else if (focusMachineId) setFocusMachineId(null);
      else selectZone(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusZoneId, focusMachineId, selectedId, panoramaOpen, selectZone]);
  // No native drag of page content (images such as the log cards' machine pictures, links). Nothing here is
  // meant to be dragged, and a drag whose source re-renders or moves away mid-drag (log cards slide as new
  // logs arrive) can leave the browser stuck in drag mode: the page keeps animating but ignores every click
  // until a refresh. Dropping files from the desktop is a different event and still works.
  useEffect(() => {
    const block = (e: DragEvent) => e.preventDefault();
    document.addEventListener("dragstart", block);
    return () => document.removeEventListener("dragstart", block);
  }, []);
  /** Bumped by Retry to load again. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true; // ignore a response that arrives after unmount or a newer attempt
    fetchRobots()
      .then((map) => {
        if (!active) return;
        setRobots(map);
        setError(null);
      })
      .catch((err) => active && setError(errorText(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [attempt]);

  // Keep the lamps current: the server switches idle robots off, so reload quietly every 10 seconds.
  useEffect(() => {
    const timer = setInterval(() => {
      fetchRobots().then((next) => setRobots((prev) => (sameRobots(prev, next) ? prev : next))).catch(() => {});
    }, 10_000);
    return () => clearInterval(timer);
  }, []);

  // The opening splash waits for the first robots response (it also lets go if the request failed).
  useEffect(() => {
    if (!loading) markAppReady();
  }, [loading]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  const onSaved = useCallback((robot: Robot) => {
    setRobots((prev) => new Map(prev).set(robot.machineID, robot));
  }, []);

  // Inspection results for the status log, refreshed every 30 s. A failed load keeps the last list.
  const [logs, setLogs] = useState<RobotStatusLogEntry[]>([]);
  const [presentationLogs, setPresentationLogs] = useState<RobotStatusLogEntry[]>([]);
  const [presentationReady, setPresentationReady] = useState(false);
  const [logFormOpen, setLogFormOpen] = useState(false);
  // A generated log is shown only once its time has come, so logs timed in the future appear one by one
  // during the presentation (the status log animates each new one in). Checked every second.
  // Starts at 0 (nothing due) and is set from the clock after mount, since reading the time while rendering
  // would freeze it into the prerendered page.
  const [now, setNow] = useState(0);
  const [presentationRuns, setPresentationRuns] = useState<PresentationRun[]>([]);
  // Wake up only when something becomes due (a log's time or a run's start), instead of ticking every second,
  // so the room and the lists are not re-rendered for nothing. The first wake-up (now = 0) sets the clock.
  useEffect(() => {
    if (!presentation) return;
    let delay = 0;
    if (now > 0) {
      const upcoming = [...presentationLogs.map((log) => Date.parse(log.datetime)), ...presentationRuns.map((run) => run.start)].filter((t) => t > now);
      if (!upcoming.length) return;
      delay = Math.min(Math.max(Math.min(...upcoming) - Date.now(), 0) + 20, 2 ** 31 - 1);
    }
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [presentation, now, presentationLogs, presentationRuns]);
  const [mixReal, setMixReal] = useState(true);
  // On /show, every robot switched on in a "Generate logs" run turns ON at that run's start time, and a machine
  // with no robot record gets a stand-in robot (robotID = the machine id, e.g. "PHT-01") so it can be switched
  // on and appear in the logs too. Display only: nothing is saved to the database.
  // Robot ids of the runs that have started; a string so the robots below are rebuilt only when it changes,
  // not on every tick of the clock.
  const startedKey = useMemo(
    () => [...new Set(presentationRuns.filter((run) => run.start <= now).flatMap((run) => run.robotIds))].sort().join("|"),
    [presentationRuns, now],
  );
  // The status log, its totals, the hourly charts and the robot statuses cover the current work day only: from
  // DAY_START_HOUR (07:00 local) today, or yesterday's 07:00 before 07:00, for 24 hours. Set after mount (reading
  // the clock while rendering would freeze it into the prerendered page) and moved on at the next 07:00. null until then.
  const [dayStart, setDayStart] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const { start, end } = workDay(Date.now());
      setDayStart(start.getTime());
      timer = setTimeout(update, end.getTime() - Date.now() + 50);
    };
    update();
    return () => clearTimeout(timer);
  }, []);
  // Status each robot would have if today's presentation logs that are already due were real (same rules as the
  // live log): the latest result PASS -> PASS, FAIL -> FAIL, five FAILs in a row -> MAINTAIN. Display only.
  // A string ("RB-001=FAIL|RB-002=PASS") so nothing downstream is rebuilt unless a status actually changes.
  const mockStatusKey = useMemo(() => {
    if (dayStart === null) return "";
    const byRobot = new Map<string, string[]>();
    [...presentationLogs]
      .filter((log) => {
        const t = Date.parse(log.datetime);
        return t >= dayStart && t <= now;
      })
      .sort((a, b) => b.datetime.localeCompare(a.datetime))
      .forEach((log) => {
        const list = byRobot.get(log.robot_id) ?? [];
        if (list.length < 5) byRobot.set(log.robot_id, [...list, log.status]);
      });
    return [...byRobot]
      .map(([id, list]) => `${id}=${list.length === 5 && list.every((x) => x === "FAIL") ? "MAINTAIN" : list[0]}`)
      .sort()
      .join("|");
  }, [presentationLogs, now, dayStart]);
  const robots = useMemo(() => {
    if (!presentation) return liveRobots;
    const started = new Set(startedKey ? startedKey.split("|") : []);
    const mockStatus = new Map(mockStatusKey ? mockStatusKey.split("|").map((pair) => pair.split("=") as [string, Robot["robotStatus"]]) : []);
    const show = (r: Robot): Robot => ({ ...r, robotPower: started.has(r.robotID) ? true : r.robotPower, robotStatus: mockStatus.get(r.robotID) ?? r.robotStatus });
    const next = new Map([...liveRobots].map(([id, r]): [string, Robot] => [id, show(r)]));
    for (const m of ROOM_LAYOUT) {
      if (next.has(m.id)) continue;
      next.set(m.id, { runningNo: 0, robotID: m.id, robotName: "", robotStatus: mockStatus.get(m.id) ?? "PASS", desc: "", viedoURL: "", machineID: m.id, robotPower: started.has(m.id) });
    }
    return next;
  }, [presentation, liveRobots, startedKey, mockStatusKey]);
  useEffect(() => {
    if (dayStart === null) return;
    let active = true;
    const load = () =>
      fetch(`/api/v1/robot-status?since=${encodeURIComponent(new Date(dayStart).toISOString())}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { logs?: RobotStatusLogEntry[] } | null) => { const next = data?.logs; if (active && next) setLogs((prev) => (sameData(prev, next) ? prev : next)); })
        .catch(() => { });
    load();
    const timer = setInterval(load, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [dayStart]);

  useEffect(() => {
    if (!presentation || loading || liveRobots.size === 0 || presentationReady) return;
    /* eslint-disable react-hooks/set-state-in-effect -- one-time load of the saved mock log */
    setPresentationRuns(readPresentationRuns());
    setMixReal(readPresentationMix());
    const saved = readPresentationLogs();
    if (saved) {
      setPresentationLogs(saved);
    } else {
      const robotIds = [...liveRobots.values()].map((robot) => robot.robotID);
      setPresentationLogs(Array.from({ length: 50 }, (_, i) => ({
        id: `mock-${i}`,
        robot_id: robotIds[i % robotIds.length],
        status: i === 0 ? "FAIL" as const : "PASS" as const,
        failDetail: i === 0 ? "Mock sensor alignment warning" : "",
        datetime: new Date(Date.now() - i * 60 * 60_000).toISOString(),
      })));
    }
    setPresentationReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [presentation, loading, liveRobots, presentationReady]);
  useEffect(() => {
    if (presentation && presentationReady) writePresentationLogs(presentationLogs);
  }, [presentation, presentationReady, presentationLogs]);
  // Newest first, so the logs already due are always the tail of the list.
  const sortedPresentationLogs = useMemo(() => [...presentationLogs].sort((a, b) => b.datetime.localeCompare(a.datetime)), [presentationLogs]);
  const dueCount = useMemo(() => sortedPresentationLogs.filter((log) => Date.parse(log.datetime) <= now).length, [sortedPresentationLogs, now]);
  // Rebuilt only when another log falls due, not on every tick, so the status log doesn't re-render each second.
  const visiblePresentationLogs = useMemo(
    () => (dueCount === sortedPresentationLogs.length ? sortedPresentationLogs : sortedPresentationLogs.slice(sortedPresentationLogs.length - dueCount)),
    [sortedPresentationLogs, dueCount],
  );
  // The mock logs that are due, mixed with the real ones (newest first) unless the modal switched mixing off.
  const shownLogs = useMemo(
    () => (mixReal ? [...visiblePresentationLogs, ...logs].sort((a, b) => b.datetime.localeCompare(a.datetime)) : visiblePresentationLogs),
    [mixReal, visiblePresentationLogs, logs],
  );
  // Logs generated on the main route in another tab show up here straight away.
  useEffect(() => {
    if (!presentation) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === PRESENTATION_LOGS_KEY) setPresentationLogs(readPresentationLogs() ?? []);
      if (e.key === PRESENTATION_RUNS_KEY) setPresentationRuns(readPresentationRuns());
      if (e.key === PRESENTATION_MIX_KEY) setMixReal(readPresentationMix());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [presentation]);

  // Saved machine order of each section (sectionId -> machine ids, #1 first). Sections without one, or a
  // failed load, use the floor-plan order.
  const [sectionOrders, setSectionOrders] = useState<Map<string, string[]>>(new Map());
  useEffect(() => {
    let active = true;
    fetch("/api/v1/section-orders", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { orders: [] }))
      .then((data: { orders?: SectionOrder[] }) => active && setSectionOrders(new Map((data.orders ?? []).map((o) => [o.sectionId, o.machineIds]))))
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);
  const focusOrder = useMemo(() => (focusZone ? orderedMachineIds(focusZone.machineIds, sectionOrders.get(focusZone.id)) : []), [focusZone, sectionOrders]);
  // Every machine's No. in its section (1 = first), from the saved orders; shown on the log cards.
  const machineNumbers = useMemo(
    () => new Map(ROOM_SECTIONS.flatMap((s) => orderedMachineIds(s.machineIds, sectionOrders.get(s.id)).map((id, i) => [id, i + 1] as const))),
    [sectionOrders],
  );
  const onSectionOrderSaved = useCallback((sectionId: string, machineIds: string[]) => {
    setSectionOrders((prev) => new Map(prev).set(sectionId, machineIds));
  }, []);
  // Section of the machine open in the edit side bar, for its "No." field.
  const selectedSection = useMemo(() => {
    const section = selectedId ? ROOM_SECTIONS.find((s) => s.machineIds.includes(selectedId)) : undefined;
    return section && { id: section.id, label: section.label, order: orderedMachineIds(section.machineIds, sectionOrders.get(section.id)) };
  }, [selectedId, sectionOrders]);

  // Uploaded videos, one per machine type. A failed load just means no videos are shown.
  const [videos, setVideos] = useState<Map<string, MachineVideo>>(new Map());
  useEffect(() => {
    let active = true;
    fetch("/api/v1/machine-videos", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { videos: [] }))
      .then((data: { videos?: MachineVideo[] }) => active && setVideos(new Map((data.videos ?? []).map((v) => [v.type, v]))))
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  // Uploaded part images, grouped by section in production step order. A failed load just means no images are shown.
  const [images, setImages] = useState<Map<string, SectionImage[]>>(new Map());
  useEffect(() => {
    let active = true;
    fetch("/api/v1/section-images", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { images: [] }))
      .then((data: { images?: SectionImage[] }) => {
        if (!active) return;
        const grouped = new Map<string, SectionImage[]>();
        for (const img of data.images ?? []) grouped.set(img.sectionId, [...(grouped.get(img.sectionId) ?? []), img]);
        setImages(grouped);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  // Uploaded 360° points, grouped by section (#1 first) — a wide section can have several. A failed
  // load just means no panoramas are shown.
  const [panoramas, setPanoramas] = useState<Map<string, SectionPanorama[]>>(new Map());
  useEffect(() => {
    let active = true;
    fetch("/api/v1/section-panoramas", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { panoramas: [] }))
      .then((data: { panoramas?: SectionPanorama[] }) => {
        if (!active) return;
        const grouped = new Map<string, SectionPanorama[]>();
        for (const p of data.panoramas ?? []) grouped.set(p.sectionId, [...(grouped.get(p.sectionId) ?? []), p]);
        for (const list of grouped.values()) list.sort((a, b) => a.order - b.order);
        setPanoramas(grouped);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);
  // Stack-light colour of each machine: green when its robot is powered on, red when off.
  const power = useMemo(() => Object.fromEntries([...robots].map(([id, r]) => [id, r.robotPower])), [robots]);
  // Stack-light lamp per machine: red when off, yellow when it needs maintenance, otherwise green.
  const lamps = useMemo(
    () => Object.fromEntries([...robots].map(([id, r]): [string, LampColor] => [id, r.robotPower !== true ? "red" : r.robotStatus === "MAINTAIN" ? "amber" : "green"])),
    [robots],
  );
  // Sections with a machine in MAINTAIN (none until the robots have loaded). A single FAIL or a machine that
  // is off no longer turns the section yellow; its own lamp and badges still show that.
  const problemSections = useMemo(() => {
    if (loading || error) return [];
    return ROOM_SECTIONS.filter((s) => s.machineIds.some((id) => robots.get(id)?.robotStatus === "MAINTAIN")).map((s) => s.id);
  }, [robots, loading, error]);

  // The logs on screen: the mock + real mix on /show, the live log on the main route, kept to the current day
  // (nothing until the day is known). The PASS / FAIL totals, section counts and hourly bars all use this list.
  const listedLogs = useMemo(() => {
    if (dayStart === null) return [];
    const dayEnd = dayStart + 86_400_000;
    return (presentation ? shownLogs : logs).filter((log) => {
      const t = Date.parse(log.datetime);
      return t >= dayStart && t < dayEnd;
    });
  }, [presentation, shownLogs, logs, dayStart]);
  const passCount = useMemo(() => listedLogs.filter((log) => log.status === "PASS").length, [listedLogs]);
  const failCount = useMemo(() => listedLogs.filter((log) => log.status === "FAIL").length, [listedLogs]);
  // The same PASS / FAIL counts per section: each log is counted for the section of the machine its robot is on.
  const sectionCounts = useMemo(() => {
    const sectionOfRobot = new Map<string, string>();
    for (const s of ROOM_SECTIONS) for (const id of s.machineIds) {
      const robot = robots.get(id);
      if (robot) sectionOfRobot.set(robot.robotID, s.id);
    }
    const out: Record<string, { pass: number; fail: number }> = Object.fromEntries(ROOM_SECTIONS.map((s) => [s.id, { pass: 0, fail: 0 }]));
    for (const log of listedLogs) {
      const sectionId = sectionOfRobot.get(log.robot_id);
      if (!sectionId) continue;
      if (log.status === "PASS") out[sectionId].pass++;
      else if (log.status === "FAIL") out[sectionId].fail++;
    }
    return out;
  }, [listedLogs, robots]);

  // Output per hour: PASS / FAIL logs per clock hour from 07:00 (DAY_START_HOUR) of the day of the newest log on
  // screen (the day before if that log is earlier than 07:00): at least 07:00–18:00, longer if logs run later.
  // Taken from the logs, not the clock, so nothing time-based is read while rendering.
  // The hour slots are worked out once from every listed log, so the room and section charts share one time axis.
  const hourWindow = useMemo(() => {
    const MIN_HOURS = 12;
    const times = listedLogs.map((log) => Date.parse(log.datetime)).filter((t) => !Number.isNaN(t));
    if (!times.length) return undefined;
    const newest = Math.max(...times);
    const first = workDay(newest).start.getTime();
    const hours = Math.min(24, Math.max(MIN_HOURS, Math.floor((newest - first) / HOUR_MS) + 1));
    const labels = Array.from({ length: hours }, (_, i) => `${String(new Date(first + i * HOUR_MS).getHours()).padStart(2, "0")}:00`);
    return { first, hours, labels };
  }, [listedLogs]);
  const hourly = useMemo(() => hourWindow && { labels: hourWindow.labels, ...countPerHour(listedLogs, hourWindow) }, [hourWindow, listedLogs]);
  // Yield chart of the zoomed section: every machine of it, or just the machine picked from its list.
  const sectionYield = useMemo(() => {
    if (!focusZone) return undefined;
    const machineIds = focusMachineId ? [focusMachineId] : focusZone.machineIds;
    const robotIds = new Set(machineIds.map((id) => robots.get(id)?.robotID).filter((id): id is string => !!id));
    const subject = focusMachineId ? (robots.get(focusMachineId)?.robotID ?? focusMachineId) : "All machines";
    if (!hourWindow) return { subject };
    return { subject, labels: hourWindow.labels, ...countPerHour(listedLogs.filter((log) => robotIds.has(log.robot_id)), hourWindow) };
  }, [focusZone, focusMachineId, robots, listedLogs, hourWindow]);
  // Today's PASS / FAIL of each machine, for the yield % in the room's machine table and the section's list.
  const machineCounts = useMemo(() => {
    const machineOfRobot = new Map<string, string>();
    for (const [id, robot] of robots) {
      if (robot.robotID) machineOfRobot.set(robot.robotID, id);
    }
    const out: Record<string, { pass: number; fail: number }> = {};
    for (const log of listedLogs) {
      const machineId = machineOfRobot.get(log.robot_id);
      if (!machineId) continue;
      const counts = (out[machineId] ??= { pass: 0, fail: 0 });
      if (log.status === "PASS") counts.pass++;
      else if (log.status === "FAIL") counts.fail++;
    }
    return out;
  }, [robots, listedLogs]);

  // Floating labels. A machine that is off gets a red power icon; a section with a machine that is off
  // or failing gets a yellow warning icon. Each machine also shows its status, and each section its name,
  // when those settings are on. Nothing is flagged until the robots have loaded.
  const badges = useMemo(() => {
    const loaded = !loading && !error;
    const out: Record<string, React.ReactNode> = {};
    const stack = (key: string, items: React.ReactNode[], row = false) => {
      if (items.length) out[key] = <div key={key} className={row ? "flex items-center gap-1.5" : "flex flex-col items-center gap-1"}>{items}</div>;
    };
    for (const m of ROOM_LAYOUT) {
      const robot = robots.get(m.id);
      const items: React.ReactNode[] = [];
      if (settings.showMachineStatus && robot?.robotStatus) items.push(<RobotStatusBadge key="status" status={robot.robotStatus} solid />);
      if (loaded && settings.showPowerIcons && robot?.robotPower !== true) items.unshift(<StatusIcon key="off" kind="power-off" title={`${m.id}: power off`} />);
      stack(m.id, items, true); // the power icon sits before the status badge
    }
    for (const s of ROOM_SECTIONS) {
      const items: React.ReactNode[] = [];
      const problem = problemSections.includes(s.id);
      if (settings.showSectionNames) {
        // A section with a problem wears the warning yellow instead of its own colour.
        items.push(
          <Badge key="name" solid square color={problem ? "oklch(84.64% 0.169 84.9)" : s.color} ink={problem ? "oklch(0% 0 0)" : s.ink} className="whitespace-nowrap">
            {s.label}
          </Badge>,
        );
      }
      if (problem && settings.showSectionNames) items.unshift(<StatusIcon key="warn" kind="warning" className="size-6" title={`${s.label}: a machine needs maintenance`} />);
      stack(s.id, items, true); // the warning sits before the section name and follows its toggle
    }
    return out;
  }, [robots, loading, error, problemSections, settings.showPowerIcons, settings.showMachineStatus, settings.showSectionNames]);

  // The zoomed section's video is that of its machine type (one type per section; videos are stored per type).
  const focusType = focusZone ? ROOM_LAYOUT.find((m) => m.id === focusZone.machineIds[0])?.type : undefined;
  const onVideoChange = useCallback(
    (video: MachineVideo | null) => {
      if (!focusType) return;
      setVideos((prev) => {
        const next = new Map(prev);
        if (video) next.set(focusType, video);
        else next.delete(focusType);
        return next;
      });
    },
    [focusType],
  );
  const onImagesChange = useCallback((sectionId: string, list: SectionImage[]) => {
    setImages((prev) => {
      const next = new Map(prev);
      if (list.length) next.set(sectionId, list);
      else next.delete(sectionId);
      return next;
    });
  }, []);
  const onPanoramaPointsChange = useCallback((sectionId: string, points: SectionPanorama[]) => {
    setPanoramas((prev) => {
      const next = new Map(prev);
      if (points.length) next.set(sectionId, points);
      else next.delete(sectionId);
      return next;
    });
  }, []);
  // Opens the 360° viewer at a section's point (or its first point when none is given).
  const [panoramaInitialPointId, setPanoramaInitialPointId] = useState<string | undefined>(undefined);
  const onViewPanorama = useCallback((pointId?: string) => {
    setPanoramaInitialPointId(pointId);
    setPanoramaOpen(true);
  }, []);
  // Hotspot rows for the 360° viewer: every section, in floor-plan order, with its uploaded points (if any).
  const panoramaHotspots = useMemo(
    () =>
      ROOM_SECTIONS.map((s) => ({
        id: s.id,
        label: s.label,
        color: s.color,
        ink: s.ink,
        points: (panoramas.get(s.id) ?? []).map((p, i) => ({ pointId: p.pointId, label: pointLabel(i), src: sectionPanoramaSrc(p), links: p.links })),
      })),
    [panoramas],
  );
  // A hotspot was added or removed inside the 360° viewer: update locally, then persist it (best-effort —
  // a failed save just means a reload would show the hotspot missing again, nothing else breaks).
  const onLinksChange = useCallback((sectionId: string, pointId: string, links: PanoramaLink[]) => {
    setPanoramas((prev) => {
      const list = prev.get(sectionId);
      if (!list) return prev;
      const next = new Map(prev);
      next.set(sectionId, list.map((p) => (p.pointId === pointId ? { ...p, links } : p)));
      return next;
    });
    fetch(`/api/v1/section-panoramas/${encodeURIComponent(sectionId)}/${encodeURIComponent(pointId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ links }),
    }).catch(() => {});
  }, []);



  return (
    <div className="relative min-h-[320px] flex-1 overflow-hidden">
      {/* overflow-hidden: the Settings drawer slides out past the right edge; clip it instead of scrolling the page */}
      {/* The 3D room always fills the whole area, so opening the side bar never resizes or moves it. */}
      <Room fill className="absolute inset-0" idleRotateMs={IDLE_ROTATE_MS} onSelect={selectInRoom} selectedId={activeMachineId} badges={badges} showZones={settings.showHighlight} view={view} lockRotation={!presentation} lamps={lamps} zoneAlerts={problemSections} focusZoneId={focusZoneId} focusMachineId={activeMachineId} onZoneSelect={selectZoneInRoom} />
      {/* Overview (chart + ON / OFF table) down the left edge; the robot side bar takes its place while a machine is selected. */}
      {!selectedId && !focusZone && <MachineOverview className="absolute top-3 bottom-3 left-3 z-10 hidden w-[27rem] max-w-[calc(100%-1.5rem)] md:flex" onSelect={selectMachine} power={power} robots={robots} passCount={passCount} failCount={failCount} sectionCounts={sectionCounts} hourly={hourly} />}
      {/* Status log down the right edge (md up), above the controls row; the settings drawer covers it.
          Hidden (slid off) while the 360° viewer is open, since it takes the whole area. */}
      <div
        className={cn(
          "pointer-events-none absolute top-3 right-3 bottom-14 z-10 hidden w-[37rem] max-w-[calc(100%-1.5rem)] flex-col items-end transition-[translate,opacity] duration-(--duration-slow) ease-ui motion-reduce:transition-none md:flex",
          panoramaOpen ? "translate-x-full opacity-0" : "translate-x-0 opacity-100",
        )}
      >
        <RobotStatusLog logs={listedLogs} className="min-h-0 w-full flex-1" robots={robots} machineNumbers={machineNumbers} selectedId={activeMachineId} onSelect={selectMachine} />
      </div>
      {/* Bottom right, under the status log: Generate logs (main route only), the camera view (iso / bird's-eye with
          rotation locked, or free orbit) and the Settings button. Hidden while the 360° viewer is open (it has its
          own exit button and hotspot row in that same corner / across the bottom). */}
      <div
        className={cn(
          "absolute right-3 bottom-3 z-10 flex items-center gap-2 transition-[translate,opacity] duration-(--duration-slow) ease-ui motion-reduce:transition-none",
          panoramaOpen ? "pointer-events-none translate-y-full opacity-0" : "translate-y-0 opacity-100",
        )}
      >
        {!presentation && (
          <Button variant="secondary" size="sm" className={CONTROL_BUTTON} aria-haspopup="dialog" onClick={() => setLogFormOpen(true)}>
            Generate logs
          </Button>
        )}
        <Selector
          ariaLabel="Camera view"
          value={view}
          onChange={setView}
          options={[
            { value: "iso", label: "ISO" },
            { value: "top", label: "TOP" },
            { value: "free", label: "Free" },
          ]}
        />
        {/* Toggles the drawer; marked so a press on it isn't taken as a click outside the open drawer */}
        <Button variant="secondary" size="sm" className={CONTROL_BUTTON} data-dismiss-ignore onClick={() => setSettingsOpen((open) => !open)} aria-label={settingsOpen ? "Close settings" : "Open settings"} aria-expanded={settingsOpen}>
          <GearIcon />
        </Button>
      </div>
      {/* Mounted only while open, so the form starts fresh each time */}
      {!presentation && logFormOpen && (
        <StatusLogForm
          onClose={() => setLogFormOpen(false)}
          robots={ROOM_LAYOUT.map((m) => {
            const r = robots.get(m.id);
            return { machineId: m.id, id: r?.robotID ?? m.id, name: r?.robotName ?? "", on: r?.robotPower === true, showOnly: !r };
          })}
        />
      )}
      {settingsDrawer.mounted && (
        <SettingsPanel
          buildInfo={buildInfo}
          className={cn(
            "absolute inset-y-0 right-0 z-20 max-w-full shadow-lg transition-[translate,opacity] duration-(--duration-slow) ease-ui motion-reduce:transition-none",
            settingsDrawer.visible ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-full opacity-0",
          )}
          settings={settings}
          onChange={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {/* Side bar floats over the room while a machine is selected: across the top on small
          screens, down the left edge from md up. A tall form scrolls inside it. */}
      {/* Zoomed into a section (and no machine picked): its name and video take the overview's place.
          Slid off (not unmounted, so its state survives) while the 360° viewer covers the room. */}
      {!selectedId && focusZone && (
        <SectionSidebar
          key={focusZone.id} // a fresh side bar (and order editor) per section
          readOnly={presentation}
          order={focusOrder}
          yieldChart={sectionYield}
          machineCounts={machineCounts}
          onOrderSaved={(machineIds) => onSectionOrderSaved(focusZone.id, machineIds)}
          className={cn(
            "absolute inset-x-0 top-0 z-10 max-h-[60%] shadow-lg transition-[translate,opacity] duration-(--duration-slow) ease-ui motion-reduce:transition-none md:inset-x-auto md:bottom-0 md:left-0 md:max-h-none md:w-[27rem]", // as wide as the room overview it replaces
            panoramaOpen ? "pointer-events-none -translate-y-full opacity-0 md:translate-x-[-110%] md:translate-y-0" : "translate-x-0 translate-y-0 opacity-100",
          )}
          section={focusZone}
          robots={robots}
          activeId={focusMachineId}
          onSelect={(id) => setFocusMachineId((current) => (current === id ? null : id))}
          video={focusType ? videos.get(focusType) : undefined}
          onVideoChange={onVideoChange}
          images={images.get(focusZone.id) ?? []}
          onImagesChange={(list) => onImagesChange(focusZone.id, list)}
          panoramaPoints={panoramas.get(focusZone.id) ?? []}
          onPanoramaPointsChange={(points) => onPanoramaPointsChange(focusZone.id, points)}
          onViewPanorama={onViewPanorama}
          onClose={() => selectZone(null)}
        />
      )}
      {/* 360° "Street View" of the zoomed section: takes over the whole room area; the side bars above slide
          out of the way instead of unmounting, so their state (order editor, scroll position) is kept. */}
      {panoramaOpen && focusZone && (
        <PanoramaViewer
          sections={panoramaHotspots}
          activeSectionId={focusZone.id}
          initialPointId={panoramaInitialPointId}
          onJumpToSection={selectZone}
          onLinksChange={onLinksChange}
          onClose={() => setPanoramaOpen(false)}
          readOnly={presentation}
        />
      )}
      {selectedId && (
        <RobotSidebar
          className="absolute inset-x-0 top-0 z-10 max-h-[60%] shadow-lg md:inset-x-auto md:bottom-0 md:left-0 md:max-h-none"
          machineId={selectedId}
          robot={robots.get(selectedId)}
          loading={loading}
          error={error}
          onRetry={retry}
          onClose={() => setSelectedId(null)}
          onSaved={onSaved}
          section={selectedSection}
          onOrderSaved={onSectionOrderSaved}
        />
      )}
    </div>
  );
}

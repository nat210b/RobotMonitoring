/**
 * Order of the machines inside each room section (machine #1, #2, ... of the section), stored in the MongoDB
 * `sectionOrders` collection. Shared by the API (server) and the section side bar (client): keep it free of
 * server-only code.
 */

import { ROOM_SECTIONS } from "../component/room/floorPlan";

/** A document of the `sectionOrders` collection, as sent to the client. */
export type SectionOrder = {
  /** ROOM_SECTIONS id, e.g. "upg". */
  sectionId: string;
  /** The section's machine ids (ROOM_LAYOUT ids), first = #1. */
  machineIds: string[];
  /** ISO timestamp of the last save. */
  updatedAt?: string;
};

/**
 * The section's machines in their saved order. Ids no longer in the section are dropped, and machines the
 * saved order doesn't know (added to the floor plan later) follow in floor-plan order, so the list always
 * holds every machine of the section exactly once.
 */
export function orderedMachineIds(sectionMachineIds: readonly string[], saved?: readonly string[]): string[] {
  if (!saved?.length) return [...sectionMachineIds];
  const inSection = new Set(sectionMachineIds);
  const kept = [...new Set(saved)].filter((id) => inSection.has(id));
  const keptSet = new Set(kept);
  return [...kept, ...sectionMachineIds.filter((id) => !keptSet.has(id))];
}

/** The order with `machineId` moved to `index` (0 = #1); the others keep their relative order. */
export function moveMachine(order: readonly string[], machineId: string, index: number): string[] {
  const rest = order.filter((id) => id !== machineId);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, machineId);
  return rest;
}

/** Saves a section's order with PUT /api/v1/section-orders/:sectionId (browser side). Throws with the server's message on failure. */
export async function putSectionOrder(sectionId: string, machineIds: string[]): Promise<SectionOrder> {
  const res = await fetch(`/api/v1/section-orders/${encodeURIComponent(sectionId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ machineIds }),
  });
  const data = (await res.json().catch(() => ({}))) as { order?: SectionOrder; error?: string };
  if (!res.ok || !data.order) throw new Error(data.error ?? `Save failed (${res.status}).`);
  return data.order;
}

/** Checks a new order for a section: it must list each of the section's machines exactly once. */
export function validateSectionOrder(sectionId: string, raw: unknown): { ok: true; value: string[] } | { ok: false; error: string } {
  const section = ROOM_SECTIONS.find((s) => s.id === sectionId);
  if (!section) return { ok: false, error: `Unknown section "${sectionId}".` };
  const ids = (raw && typeof raw === "object" ? (raw as Record<string, unknown>).machineIds : undefined) as unknown;
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) return { ok: false, error: "machineIds must be a list of machine ids." };
  const expected = new Set(section.machineIds);
  if (ids.length !== expected.size || new Set(ids).size !== ids.length || !ids.every((id) => expected.has(id))) {
    return { ok: false, error: `machineIds must list each machine of ${section.label} exactly once.` };
  }
  return { ok: true, value: ids };
}

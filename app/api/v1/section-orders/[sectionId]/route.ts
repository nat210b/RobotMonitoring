import type { NextRequest } from "next/server";
import { ROOM_SECTIONS } from "@/app/component/room/floorPlan";
import { validateSectionOrder } from "@/app/lib/sectionOrder";
import { saveSectionOrder } from "@/app/lib/sectionOrder.server";

/**
 * PUT /api/v1/section-orders/:sectionId — save the order of the machines in one section.
 * Body: { machineIds: string[] } listing each machine of the section exactly once, #1 first.
 */
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/v1/section-orders/[sectionId]">) {
  const { sectionId } = await ctx.params;
  if (!ROOM_SECTIONS.some((s) => s.id === sectionId)) {
    return Response.json({ error: `Unknown section "${sectionId}".` }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  const input = validateSectionOrder(sectionId, body);
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });

  try {
    return Response.json({ order: await saveSectionOrder(sectionId, input.value) });
  } catch (err) {
    console.error(`PUT /api/v1/section-orders/${sectionId} failed`, err);
    return Response.json({ error: "Could not save to the database." }, { status: 500 });
  }
}

import { listSectionOrders } from "@/app/lib/sectionOrder.server";

/** GET /api/v1/section-orders — the saved machine order of every section that has one. */
export async function GET() {
  try {
    return Response.json({ orders: await listSectionOrders() });
  } catch (err) {
    console.error("GET /api/v1/section-orders failed", err);
    return Response.json({ error: "Could not load section orders from the database." }, { status: 500 });
  }
}

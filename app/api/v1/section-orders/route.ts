import { listResponse } from "@/app/lib/api.server";
import { listSectionOrders } from "@/app/lib/sectionOrder.server";

/** GET /api/v1/section-orders — the saved machine order of every section that has one. */
export function GET() {
  return listResponse("GET /api/v1/section-orders", "Could not load section orders from the database.", async () => ({ orders: await listSectionOrders() }));
}

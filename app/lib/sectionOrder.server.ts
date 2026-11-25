import "server-only";
import type { Collection } from "mongodb";
import { getDb } from "./mongodb";
import type { SectionOrder } from "./sectionOrder";

type SectionOrderDoc = Omit<SectionOrder, "updatedAt"> & { updatedAt?: Date };

let indexReady: Promise<unknown> | undefined;

/** The `sectionOrders` collection, with its unique sectionId index created once per process. */
async function sectionOrders(): Promise<Collection<SectionOrderDoc>> {
  const col = (await getDb()).collection<SectionOrderDoc>("sectionOrders");
  indexReady ??= col.createIndex({ sectionId: 1 }, { unique: true }).catch((err) => {
    indexReady = undefined;
    throw err;
  });
  await indexReady;
  return col;
}

const toOrder = ({ updatedAt, ...doc }: SectionOrderDoc): SectionOrder => ({ ...doc, updatedAt: updatedAt?.toISOString() });

export async function listSectionOrders(): Promise<SectionOrder[]> {
  const col = await sectionOrders();
  const docs = await col.find({}, { projection: { _id: 0 } }).toArray();
  return docs.map(toOrder);
}

/** Saves (creates or replaces) the machine order of one section. Validate with validateSectionOrder first. */
export async function saveSectionOrder(sectionId: string, machineIds: string[]): Promise<SectionOrder> {
  const col = await sectionOrders();
  const doc = await col.findOneAndUpdate(
    { sectionId },
    { $set: { machineIds, updatedAt: new Date() }, $setOnInsert: { sectionId } },
    { upsert: true, returnDocument: "after", projection: { _id: 0 } },
  );
  return toOrder(doc!);
}

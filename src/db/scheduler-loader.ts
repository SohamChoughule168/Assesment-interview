import { getDb, type AppDatabase } from "./index";
import { ensureSeeded as ensureSeededInternal } from "./seed";

/** Ensure DB schema is initialized and seeded on first access */
export async function ensureSeeded(): Promise<AppDatabase> {
  const db = await getDb();
  await ensureSeededInternal(db);
  return db;
}

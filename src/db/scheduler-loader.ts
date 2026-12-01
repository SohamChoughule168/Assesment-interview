import { getDb, type AppDatabase } from "./index";
import { ensureSeeded as ensureSeededInternal } from "./seed";

const globalForSeed = globalThis as unknown as {
  __rosterSeedPromise?: Promise<void> | null;
};

/** Ensure DB schema is initialized and seeded on first access */
export async function ensureSeeded(): Promise<AppDatabase> {
  const db = await getDb();
  if (!globalForSeed.__rosterSeedPromise) {
    globalForSeed.__rosterSeedPromise = ensureSeededInternal(db)
      .then(() => undefined)
      .catch((err) => {
        globalForSeed.__rosterSeedPromise = null;
        throw err;
      });
  }
  await globalForSeed.__rosterSeedPromise;
  return db;
}

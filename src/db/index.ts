import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import * as schema from "./schema";
import { SCHEMA_SQL } from "./migrate";
import path from "path";
import fs from "fs";
import os from "os";

export type AppDatabase = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

type DbState = {
  db: AppDatabase | null;
  pglite: PGlite | null;
  pool: Pool | null;
  initPromise: Promise<AppDatabase> | null;
  schemaReady: boolean;
};

const globalForDb = globalThis as unknown as {
  __rosterDbState?: DbState;
};

function getState(): DbState {
  if (!globalForDb.__rosterDbState) {
    globalForDb.__rosterDbState = {
      db: null,
      pglite: null,
      pool: null,
      initPromise: null,
      schemaReady: false,
    };
  }
  return globalForDb.__rosterDbState;
}

export async function getDb(): Promise<AppDatabase> {
  const state = getState();
  if (state.db && state.schemaReady) {
    return state.db;
  }

  if (state.initPromise) {
    return state.initPromise;
  }

  state.initPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL?.trim();

    if (databaseUrl) {
      const pool = new Pool({
        connectionString: databaseUrl,
        ssl:
          databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1")
            ? false
            : { rejectUnauthorized: false },
      });
      await pool.query(SCHEMA_SQL);
      const db = drizzlePg(pool, { schema });
      state.pool = pool;
      state.db = db;
      state.schemaReady = true;
      return db;
    }

    const defaultDataDir =
      process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
        ? path.join(os.tmpdir(), ".pglite")
        : path.resolve(process.cwd(), ".pglite");
    let dataDir = process.env.PGLITE_DATA_DIR?.trim() || defaultDataDir;
    if (dataDir !== "memory://") {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
      } catch {
        // Fall back to in-memory PGlite if the runtime filesystem is read-only
        dataDir = "memory://";
      }
    }
    const pglite =
      dataDir === "memory://" ? new PGlite() : new PGlite(dataDir);
    await pglite.waitReady;
    await pglite.exec(SCHEMA_SQL);
    const db = drizzlePglite(pglite, { schema });
    state.pglite = pglite;
    state.db = db;
    state.schemaReady = true;
    return db;
  })();

  try {
    return await state.initPromise;
  } catch (err) {
    state.initPromise = null;
    throw err;
  }
}

export async function createInMemoryTestDb(): Promise<{
  db: PgliteDatabase<typeof schema>;
  client: PGlite;
}> {
  const client = new PGlite();
  await client.waitReady;
  await client.exec(SCHEMA_SQL);
  const db = drizzlePglite(client, { schema });
  return { db, client };
}

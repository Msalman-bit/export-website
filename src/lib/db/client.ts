import path from 'node:path';
import fs from 'node:fs';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema';

/* One database handle per server process.
   - DATABASE_URL set (postgres://...): node-postgres pool against PostgreSQL (production).
   - DATABASE_URL empty: PGlite, a WebAssembly build of PostgreSQL, persisted in ./storage/pgdata.
   Both run the same SQL migrations from ./drizzle on first use, then seed an empty database. */

export type DB = ReturnType<typeof drizzlePglite<typeof schema>>;

type Holder = { promise?: Promise<DB> };
const g = globalThis as unknown as { __monolithDb?: Holder };
const holder: Holder = g.__monolithDb ?? (g.__monolithDb = {});

const MIGRATIONS = path.join(/* turbopackIgnore: true */ process.cwd(), 'drizzle');

// DB_LOG_QUERIES=1 prints every SQL statement ("Query: ..."), to count what a page asks the database
const logger = process.env.DB_LOG_QUERIES === '1';

async function open(): Promise<DB> {
  const url = process.env.DATABASE_URL?.trim();
  let db: DB;
  if (url) {
    const { Pool } = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const pool = new Pool({
      connectionString: url,
      max: Number(process.env.DATABASE_POOL_MAX || 10),
      // no SSL for a database on the same private network (localhost, a Docker or Render internal address with
      // DATABASE_SSL=disable or sslmode=disable); SSL for any other
      ssl: /sslmode=disable|localhost|127\.0\.0\.1/.test(url) || process.env.DATABASE_SSL === 'disable' ? undefined : { rejectUnauthorized: false },
    });
    const pg = drizzle(pool, { schema, logger });
    await migrate(pg, { migrationsFolder: MIGRATIONS });
    db = pg as unknown as DB;
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const dir = path.join(/* turbopackIgnore: true */ process.cwd(), 'storage', 'pgdata');
    fs.mkdirSync(dir, { recursive: true });
    const client = await PGlite.create(dir);
    db = drizzlePglite(client, { schema, logger });
    await migratePglite(db, { migrationsFolder: MIGRATIONS });
  }
  const { seedIfEmpty } = await import('./seed');
  await seedIfEmpty(db);
  // the texts reworded on 2026-11-22, once per database; a failure never stops the site, it is tried again at the next start
  const { updateTexts } = await import('./text-update');
  const r = await updateTexts(db).catch((err) => { console.error('[text-update] not applied', err); return null; });
  if (r?.changed) console.log(`[text-update] ${r.changed} texts updated, ${r.left.length} edited ones left alone`);
  return db;
}

export function getDb(): Promise<DB> {
  if (!holder.promise) {
    holder.promise = open().catch((err) => {
      holder.promise = undefined;
      throw err;
    });
  }
  return holder.promise;
}

export { schema };

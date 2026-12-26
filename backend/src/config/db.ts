/**
 * db.ts – the single PostgreSQL connection pool used by the whole API.
 *
 * A *pool* keeps a few open connections and hands them out per query,
 * which is much faster than connecting for every request.
 */
import pg from 'pg';
import { env } from './env.js';

// --- Type parsers ------------------------------------------------------
// By default `pg` returns NUMERIC and BIGINT columns as strings (to avoid
// precision loss). Our numbers are small (weights, counts), so convert
// them to real JS numbers. DATE columns stay as 'YYYY-MM-DD' strings so
// time zones can never shift a workout to the previous day.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => parseFloat(v));
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => parseInt(v, 10));
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export const pool = new pg.Pool({
  ...env.db,
  max: 10,                    // at most 10 simultaneous connections
  idleTimeoutMillis: 30_000,  // close connections idle for 30 s
});

// Hosted databases close idle connections when they go to sleep. Without this
// listener that would crash the server; the pool simply reconnects next time.
pool.on('error', (err) => console.error('[database] idle connection lost:', err.message));

/**
 * Run one parameterised query.
 * ALWAYS pass user input through `params` ($1, $2 …) – never glue it into
 * the SQL string. That is what prevents SQL-injection attacks.
 *
 * Example:  const { rows } = await query('SELECT * FROM users WHERE id = $1', [7]);
 */
export function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
) {
  return pool.query<T>(text, params);
}

/**
 * Run several queries as ONE all-or-nothing transaction.
 * If anything inside `work` throws, every change is rolled back.
 * Used when saving a workout log + its exercises, or a plan + its exercises.
 */
export async function withTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release(); // give the connection back to the pool
  }
}

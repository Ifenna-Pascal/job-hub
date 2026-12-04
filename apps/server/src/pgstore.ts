import pg from 'pg';

/**
 * Optional Postgres storage, used when DATABASE_URL is set (e.g. a free Neon database).
 * The app still keeps everything in memory; Postgres just holds the saved copy:
 *   jobhub_kv    — the data as JSON text ("core" = your data, "jobs" = scraped listings)
 *   jobhub_files — uploaded CV files
 */
const url = process.env.DATABASE_URL;
export const usePg = !!url;
const pool = url ? new pg.Pool({ connectionString: url, max: 3 }) : null;

/** Host part of DATABASE_URL (no password), for error messages. */
export const pgHost = (() => { try { return new URL(url ?? '').host; } catch { return '(unreadable DATABASE_URL)'; } })();

export async function pgInit() {
  try {
    await pool!.query('select 1');
  } catch (e) {
    console.error(`\nCould not connect to the database at ${pgHost}: ${(e as Error).message || (e as { code?: string }).code}.\n` +
      'Check DATABASE_URL: it should be the connection string from your Neon project (Connect → Connection string, with "Show password" on),\n' +
      'e.g. postgresql://user:password@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require\n');
    process.exit(1);
  }
  await pool!.query(`
    create table if not exists jobhub_kv (key text primary key, value text not null, updated_at timestamptz not null default now());
    create table if not exists jobhub_files (name text primary key, data bytea not null);
  `);
}

export async function pgGet(key: string): Promise<string | null> {
  const r = await pool!.query('select value from jobhub_kv where key = $1', [key]);
  return r.rows[0]?.value ?? null;
}

export async function pgSet(key: string, value: string) {
  await pool!.query(
    'insert into jobhub_kv (key, value, updated_at) values ($1, $2, now()) on conflict (key) do update set value = excluded.value, updated_at = now()',
    [key, value],
  );
}

export async function pgFiles(): Promise<{ name: string; data: Buffer }[]> {
  return (await pool!.query('select name, data from jobhub_files')).rows;
}

export async function pgPutFile(name: string, data: Buffer) {
  await pool!.query('insert into jobhub_files (name, data) values ($1, $2) on conflict (name) do update set data = excluded.data', [name, data]);
}

export async function pgDeleteFile(name: string) {
  await pool!.query('delete from jobhub_files where name = $1', [name]);
}

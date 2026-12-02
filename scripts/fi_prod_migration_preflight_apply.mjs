/**
 * PRODUCTION RELEASE-01 — apply FI migrations (b04_1, roi b05) + read-only verification.
 * Requires: VITE_SUPABASE_URL (cqzwyckbhqfpgtbtizkr) + SUPABASE_SERVICE_ROLE_KEY
 * Optional apply: LM03_DATABASE_URL or DATABASE_URL containing same project ref (session only).
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const EXPECTED_REF = 'cqzwyckbhqfpgtbtizkr';
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

function loadEnv() {
  const out = {};
  for (const name of ['.env', '.env.local']) {
    const path = resolve(root, name);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i < 0) continue;
      out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  return { ...process.env, ...out };
}

function refFromUrl(url) {
  const m = String(url || '').match(/https:\/\/([^.]+)\.supabase\.co/i);
  return m ? m[1] : null;
}

const env = loadEnv();
const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL || '';
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
const ref = refFromUrl(url);
const apply = process.argv.includes('--apply');

if (ref !== EXPECTED_REF) {
  console.error(JSON.stringify({ error: 'project_ref_mismatch', ref, expected: EXPECTED_REF }));
  process.exit(2);
}
if (!serviceKey) {
  console.error(JSON.stringify({ error: 'missing_SUPABASE_SERVICE_ROLE_KEY' }));
  process.exit(2);
}

const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

const FI_TABLES = [
  'empresa_cash_settings',
  'empresa_cash_settings_audit',
  'cash_reconciliations',
  'empresa_roi_terminal_valuations',
];

async function tableProbe(name) {
  const { count, error } = await sb.from(name).select('*', { count: 'exact', head: true });
  if (!error) return { exists: true, rowCount: count ?? 0 };
  const msg = error.message || '';
  const code = error.code || '';
  if (code === '42P01' || msg.includes('does not exist') || code === 'PGRST205') {
    return { exists: false, error: code || 'not_found' };
  }
  return { exists: null, error: code || msg };
}

async function preflight() {
  const tables = {};
  for (const t of FI_TABLES) tables[t] = await tableProbe(t);
  return { projectRef: ref, tables, timestamp: new Date().toISOString() };
}

async function verifyLedgerIntact() {
  for (const t of ['ingresos', 'gastos', 'empresas']) {
    const { count, error } = await sb.from(t).select('*', { count: 'exact', head: true });
    if (error) return { table: t, ok: false, error: error.message };
    return { table: t, ok: true, rowCount: count };
  }
}

async function applyViaPg() {
  const dbUrl = env.LM03_DATABASE_URL || env.DATABASE_URL || '';
  if (!dbUrl || !dbUrl.includes(EXPECTED_REF)) {
    return { ok: false, reason: 'missing_LM03_DATABASE_URL_for_ddl' };
  }
  const { default: pg } = await import('pg');
  const files = [
    'supabase/migration_cash_flow_b04_1_consolidated.sql',
    'supabase/migration_roi_b05.sql',
  ];
  const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  const applied = [];
  try {
    await client.connect();
    for (const rel of files) {
      const sql = readFileSync(resolve(root, rel), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('COMMIT');
        applied.push(rel);
      } catch (e) {
        await client.query('ROLLBACK');
        throw { file: rel, message: e.message };
      }
    }
    const checks = await client.query(`
      select
        to_regclass('public.empresa_cash_settings')::text as cash_settings,
        to_regclass('public.cash_reconciliations')::text as reconciliations,
        to_regclass('public.empresa_roi_terminal_valuations')::text as roi_terminal,
        (select count(*)::int from pg_policies where tablename in ('empresa_cash_settings','cash_reconciliations','empresa_roi_terminal_valuations')) as policy_count
    `);
    return { ok: true, applied, checks: checks.rows[0] };
  } finally {
    await client.end().catch(() => {});
  }
}

async function rlsPolicyCount() {
  // PostgREST cannot read pg_policies; infer via select grant on new tables only if exist
  const out = {};
  for (const t of FI_TABLES) {
    const p = await tableProbe(t);
    out[t] = p;
  }
  return out;
}

async function main() {
  const before = await preflight();
  const report = { readOnly: !apply, preflightBefore: before };

  if (apply) {
    const allExist = FI_TABLES.every((t) => before.tables[t]?.exists === true);
    if (allExist) {
      report.apply = { skipped: true, reason: 'all_fi_tables_already_present' };
    } else {
      report.apply = await applyViaPg();
      if (!report.apply.ok) {
        console.error(JSON.stringify(report, null, 2));
        process.exit(1);
      }
    }
    report.preflightAfter = await preflight();
    report.rlsTables = await rlsPolicyCount();
    const sample = await verifyLedgerIntact();
    report.ledgerSample = sample;
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: String(e.message || e) }));
  process.exit(1);
});
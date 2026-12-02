/**
 * B00 — agregados READ-ONLY para auditoría FI (sin PII).
 * Uso: node scripts/audit_fi_b00_aggregate_readonly.mjs
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { createClient } from '@supabase/supabase-js';

for (const envFile of ['.env', '.env.local']) {
  try {
    const envPath = resolve(process.cwd(), envFile);
    for (const line of readFileSync(envPath, 'utf-8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx < 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    /* optional */
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const EMPRESA_ID = (process.env.EMPRESA_ID ?? process.env.VITE_EMPRESA_ID ?? '').trim();

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing Supabase credentials in .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function ingresoPen(i) {
  if (i.monto_pen_referencia != null) return Number(i.monto_pen_referencia);
  if (i.moneda === 'USD' && i.tipo_cambio) return Number(i.monto) * Number(i.tipo_cambio);
  return Number(i.monto);
}

async function countTable(table) {
  let q = supabase.from(table).select('*', { count: 'exact', head: true });
  if (EMPRESA_ID) q = q.eq('empresa_id', EMPRESA_ID);
  const { count, error } = await q;
  return error ? { error: error.message } : count;
}

async function countWhere(table, filter) {
  let q = supabase.from(table).select('*', { count: 'exact', head: true });
  if (EMPRESA_ID) q = q.eq('empresa_id', EMPRESA_ID);
  q = filter(q);
  const { count, error } = await q;
  return error ? { error: error.message } : count;
}

async function sumIngresosPEN() {
  let from = 0;
  let rows = 0;
  let sum = 0;
  for (;;) {
    let q = supabase.from('ingresos').select('monto,moneda,tipo_cambio,monto_pen_referencia');
    if (EMPRESA_ID) q = q.eq('empresa_id', EMPRESA_ID);
    const { data, error } = await q.range(from, from + 999);
    if (error) return { error: error.message };
    const batch = data ?? [];
    for (const i of batch) {
      const pen = ingresoPen(i);
      if (Number.isFinite(pen)) sum += pen;
    }
    rows += batch.length;
    if (batch.length < 1000) break;
    from += 1000;
  }
  return { rows, sumPen: Math.round(sum * 100) / 100 };
}

const out = {
  checkpoint: 'LA-MONEDA-FI-CP-001',
  phase: 'B00',
  auditedAt: new Date().toISOString(),
  empresaId: EMPRESA_ID || null,
  counts: {},
};

const tables = [
  'ingresos',
  'gastos',
  'conductores',
  'caja_negocio_vehiculo',
  'gastos_caja',
  'inversiones_vehiculo',
  'inversiones_generales_vehiculo',
  'prestamos_financieros',
  'aportes_accionistas',
  'driver_guarantees',
  'guarantee_movements',
  'vehicle_downtime',
  'payment_accounts',
];

for (const t of tables) {
  out.counts[t] = await countTable(t);
}

let qv = supabase.from('vehiculos').select('activo');
if (EMPRESA_ID) qv = qv.eq('empresa_id', EMPRESA_ID);
const { data: vehRows, error: vehErr } = await qv;
if (vehErr) out.vehiculos = { error: vehErr.message };
else {
  const list = vehRows ?? [];
  out.vehiculos = {
    total: list.length,
    activos: list.filter((r) => r.activo === true).length,
    inactivos: list.filter((r) => r.activo === false).length,
  };
}

out.nullVehicle = {
  ingresos: await countWhere('ingresos', (q) => q.is('vehicle_id', null)),
  gastos: await countWhere('gastos', (q) => q.is('vehicle_id', null)),
};
out.pendienteRevisionGastos = await countWhere('gastos', (q) =>
  q.eq('tipo_gasto', 'pendiente_revision'),
);

out.ingresosAggregate = await sumIngresosPEN();

if (EMPRESA_ID) {
  const { data: rpc, error: rpcErr } = await supabase.rpc('get_gastos_financial_summary', {
    p_empresa_id: EMPRESA_ID,
  });
  if (rpcErr) out.rpcSummary = { error: rpcErr.message };
  else if (rpc?.[0]) {
    const r = rpc[0];
    out.rpcSummary = {
      total_gastos: Number(r.total_gastos),
      total_count: Number(r.total_count),
      operativo_vehiculo: Number(r.total_operativo_vehiculo),
      operativo_flota_general: Number(r.total_operativo_flota_general),
      administrativo_empresa: Number(r.total_administrativo_empresa),
      financiero_prestamo: Number(r.total_financiero_prestamo),
      inversion_compra: Number(r.total_inversion_compra),
      pendiente_revision: Number(r.total_pendiente_revision),
      gastos_globales: Number(r.total_gastos_globales),
    };
    if (typeof out.ingresosAggregate.sumPen === 'number') {
      out.resultadoNetoAprox = Math.round((out.ingresosAggregate.sumPen - out.rpcSummary.total_gastos) * 100) / 100;
    }
  }
}

const outPath = resolve(process.cwd(), 'docs', 'audit-artifacts', 'LA-MONEDA-FI-CP-001-b00-aggregate.json');
writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf-8');
console.log('Wrote', outPath);
console.log(JSON.stringify(out, null, 2));
/**
 * B01 Addendum 002 — certificación financiera READ-ONLY.
 * node scripts/audit_fi_b01_certification_readonly.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { createClient } from '@supabase/supabase-js';

for (const envFile of ['.env', '.env.local']) {
  try {
    for (const line of readFileSync(resolve(process.cwd(), envFile), 'utf-8').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i < 0) continue;
      const k = t.slice(0, i).trim();
      const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
      if (!(k in process.env)) process.env[k] = v;
    }
  } catch {
    /* ok */
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const EMPRESA_ID = (process.env.EMPRESA_ID ?? process.env.VITE_EMPRESA_ID ?? '').trim();

if (!SUPABASE_URL || !SERVICE_KEY || !EMPRESA_ID) {
  console.error('Faltan credenciales Supabase / EMPRESA_ID');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const CANONICAL_TIPOS = new Set([
  'operativo_vehiculo',
  'operativo_flota_general',
  'administrativo_empresa',
  'financiero_prestamo',
  'planilla_laboral',
  'inversion_compra',
  'representacion_interna',
  'otros_gastos_varios',
  'gastos_globales',
  'pendiente_revision',
  'compra_activo',
  'personal_socios_familiares',
  'personal_socios',
  'personales',
  'financiero',
  'inversion',
  'operativo_flota_global',
]);

function canonicalTipoGasto(raw, hasVehicle) {
  const t = (raw ?? '').trim();
  if (!t) return hasVehicle ? 'operativo_vehiculo' : 'gastos_globales';
  if (t === 'financiero') return 'financiero_prestamo';
  if (t === 'inversion') return 'inversion_compra';
  if (t === 'operativo_flota_global') return 'gastos_globales';
  if (t === 'personal_socios' || t === 'personal_socios_familiares' || t === 'personales') {
    return 'representacion_interna';
  }
  return t;
}

function ingresoPen(i) {
  if (i.monto_pen_referencia != null) return Number(i.monto_pen_referencia);
  if (i.moneda === 'USD' && i.tipo_cambio) return Number(i.monto) * Number(i.tipo_cambio);
  return Number(i.monto);
}

function isCajaNegocioText(g) {
  const raw = [g.tipo, g.motivo, g.categoria, g.comentarios, g.categoria_real, g.subcategoria, g.detalle_operativo]
  const text = raw.filter(Boolean).join(' ').toLowerCase();
  return /\b(cajas?|caj)\s+((del|de)\s+)?negocio\b/.test(text);
}

function gastoIncluidoUtilidadReal(g) {
  if (g.vehicle_id == null) return false;
  if (isCajaNegocioText(g)) return false;
  const tipo = canonicalTipoGasto(g.tipo_gasto, true);
  const excl = new Set([
    'inversion_compra',
    'gastos_globales',
    'financiero_prestamo',
    'financiero',
    'personal_socios_familiares',
    'personal_socios',
    'personales',
    'representacion_interna',
    'pendiente_revision',
    'compra_activo',
  ]);
  if (excl.has(tipo) || tipo.includes('compra_activo')) return false;
  const sub = (g.subtipo_gasto ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (['compra_activo', 'inversion_general', 'gasto_global', 'financiero_global'].includes(sub)) return false;
  return true;
}

async function fetchAll(table, select, filter) {
  const rows = [];
  let from = 0;
  const page = 1000;
  for (;;) {
    let q = supabase.from(table).select(select).eq('empresa_id', EMPRESA_ID).range(from, from + page - 1);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < page) break;
    from += page;
  }
  return rows;
}

function aggKey(parts) {
  return parts.map((p) => String(p ?? '').slice(0, 120)).join('|||');
}

function bump(map, key, monto) {
  const cur = map.get(key) ?? { count: 0, sum: 0, minFecha: null, maxFecha: null };
  cur.count += 1;
  cur.sum += monto;
  return cur;
}

function main() {
  return (async () => {
    const gastos = await fetchAll(
      'gastos',
      'id,fecha,fecha_registro,monto,vehicle_id,tipo_gasto,subtipo_gasto,tipo,categoria,motivo,comentarios,categoria_real,subcategoria,detalle_operativo,signo',
    );
    const ingresos = await fetchAll(
      'ingresos',
      'id,fecha,fecha_registro,monto,moneda,tipo_cambio,monto_pen_referencia,vehicle_id,tipo,sub_tipo,signo',
    );

    const findings = [];
    let fid = 1;
    const addFinding = (row) => {
      findings.push({ id: `FI-B01-H${String(fid++).padStart(4, '0')}`, ...row });
    };

    const coverage = {
      gastosTotal: gastos.length,
      ingresosTotal: ingresos.length,
      gastosScanned: 0,
      ingresosScanned: 0,
    };

    // --- T01 inventario gastos por canon + raw tipo ---
    const invGastosCanon = new Map();
    const invGastosRaw = new Map();
    const invGastosSubtipo = new Map();
    const invGastosCategoria = new Map();

    for (const g of gastos) {
      coverage.gastosScanned += 1;
      const m = Number(g.monto);
      if (!Number.isFinite(m)) {
        addFinding({
          status: 'FAIL',
          rule: 'gasto_monto_invalido',
          count: 1,
          amount: null,
          evidence: { id: g.id },
          note: 'Monto no numérico',
        });
        continue;
      }
      const hasV = g.vehicle_id != null;
      const canon = canonicalTipoGasto(g.tipo_gasto, hasV);
      const fecha = String(g.fecha ?? '').slice(0, 10);

      for (const [map, key] of [
        [invGastosCanon, `gastos|canon:${canon}`],
        [invGastosRaw, `gastos|raw_tipo_gasto:${g.tipo_gasto ?? '(null)'}`],
        [invGastosSubtipo, `gastos|subtipo:${g.subtipo_gasto ?? '(null)'}|canon:${canon}`],
        [invGastosCategoria, `gastos|fact_tipo:${g.tipo ?? '(null)'}`],
      ]) {
        const k = key;
        const cur = map.get(k) ?? { count: 0, sum: 0, minFecha: null, maxFecha: null };
        cur.count += 1;
        cur.sum += m;
        if (fecha && (!cur.minFecha || fecha < cur.minFecha)) cur.minFecha = fecha;
        if (fecha && (!cur.maxFecha || fecha > cur.maxFecha)) cur.maxFecha = fecha;
        map.set(k, cur);
      }

      if (!g.tipo_gasto?.trim() && !hasV) {
        /* default globales — OK */
      } else if (!g.tipo_gasto?.trim() && hasV) {
        /* default operativo — REVIEW if many */
      } else if (g.tipo_gasto?.trim() && !CANONICAL_TIPOS.has(g.tipo_gasto.trim()) && !CANONICAL_TIPOS.has(canon)) {
        addFinding({
          status: 'REVIEW',
          rule: 'tipo_gasto_no_canonico',
          count: 1,
          amount: m,
          evidence: { id: g.id, tipo_gasto: g.tipo_gasto, canon },
        });
      }

      const factTipo = String(g.tipo ?? '').toUpperCase();
      if (factTipo.includes('COMPRA ACTIVO') && canon !== 'inversion_compra' && canon !== 'administrativo_empresa') {
        addFinding({
          status: 'REVIEW',
          rule: 'compra_activo_fact_fuera_inversion_compra',
          count: 1,
          amount: m,
          evidence: { id: g.id, tipo_gasto: g.tipo_gasto, canon, factTipo: g.tipo },
        });
      }

      if (canon === 'operativo_vehiculo' && factTipo.includes('COMPRA ACTIVO')) {
        addFinding({
          status: 'FAIL',
          rule: 'inversion_tratada_operativo',
          count: 1,
          amount: m,
          evidence: { id: g.id, tipo: g.tipo },
        });
      }

      if (canon === 'operativo_vehiculo' && !hasV) {
        addFinding({
          status: 'REVIEW',
          rule: 'operativo_vehiculo_sin_vehicle_id',
          count: 1,
          amount: m,
          evidence: { id: g.id },
        });
      }

      if (canon === 'financiero_prestamo') {
        const sub = (g.subtipo_gasto ?? g.motivo ?? '').toLowerCase();
        if (sub.includes('amortiz') && !sub.includes('interes')) {
          addFinding({
            status: 'REVIEW',
            rule: 'financiero_posible_amortizacion_en_gasto',
            count: 1,
            amount: m,
            evidence: { id: g.id, subtipo: g.subtipo_gasto, motivo: g.motivo },
          });
        }
      }

      if (String(g.signo ?? '').trim() === '+') {
        addFinding({
          status: 'FAIL',
          rule: 'gasto_signo_positivo_en_tabla_gastos',
          count: 1,
          amount: m,
          evidence: { id: g.id, signo: g.signo, monto: m },
        });
      }
      if (!Number.isFinite(m) || m === 0) {
        addFinding({
          status: 'FAIL',
          rule: 'gasto_monto_cero_o_nulo',
          count: 1,
          evidence: { id: g.id, monto: g.monto },
        });
      }

      if (fecha && g.fecha_registro && String(g.fecha_registro).slice(0, 10) < '2000-01-01') {
        addFinding({
          status: 'REVIEW',
          rule: 'fecha_registro_anomala',
          count: 1,
          amount: m,
          evidence: { id: g.id, fecha, fecha_registro: g.fecha_registro },
        });
      }
    }

    // Collapse tipo_gasto_no_canonico into summary
    const invIngresosTipo = new Map();
    const invIngresosSub = new Map();
    for (const i of ingresos) {
      coverage.ingresosScanned += 1;
      const pen = ingresoPen(i);
      if (!Number.isFinite(pen)) {
        addFinding({ status: 'FAIL', rule: 'ingreso_monto_invalido', count: 1, evidence: { id: i.id } });
        continue;
      }
      const fecha = String(i.fecha ?? '').slice(0, 10);
      for (const [map, key] of [
        [invIngresosTipo, `ingresos|tipo:${i.tipo ?? '(null)'}`],
        [invIngresosSub, `ingresos|sub_tipo:${i.sub_tipo ?? '(null)'}`],
      ]) {
        const cur = map.get(key) ?? { count: 0, sum: 0, minFecha: null, maxFecha: null };
        cur.count += 1;
        cur.sum += pen;
        if (fecha && (!cur.minFecha || fecha < cur.minFecha)) cur.minFecha = fecha;
        if (fecha && (!cur.maxFecha || fecha > cur.maxFecha)) cur.maxFecha = fecha;
        map.set(key, cur);
      }
      if (i.vehicle_id == null && String(i.tipo ?? '').toUpperCase() !== 'EXTRAORDINARIO') {
        addFinding({
          status: 'REVIEW',
          rule: 'ingreso_sin_vehiculo_no_extraordinario',
          count: 1,
          amount: pen,
          evidence: { id: i.id },
        });
      }
      const tipoU = String(i.tipo ?? '').toUpperCase();
      if (tipoU.includes('PRESTAMO') || tipoU.includes('FINANCIAM')) {
        addFinding({
          status: 'REVIEW',
          rule: 'ingreso_posible_prestamo_como_operativo',
          count: 1,
          amount: pen,
          evidence: { id: i.id, tipo: i.tipo },
        });
      }
    }

    // Duplicates gastos
    const dupG = new Map();
    for (const g of gastos) {
      const k = `${g.fecha}|${g.monto}|${g.vehicle_id ?? 'null'}|${canonicalTipoGasto(g.tipo_gasto, g.vehicle_id != null)}|${(g.motivo ?? '').slice(0, 40)}`;
      const arr = dupG.get(k) ?? [];
      arr.push(g.id);
      dupG.set(k, arr);
    }
    const dupGastoGroups = [...dupG.entries()].filter(([, ids]) => ids.length > 1);
    if (dupGastoGroups.length) {
      const ids = dupGastoGroups.flatMap(([, a]) => a);
      const amt = gastos.filter((g) => ids.includes(g.id)).reduce((s, g) => s + Number(g.monto), 0);
      addFinding({
        status: 'REVIEW',
        rule: 'gastos_duplicado_potencial',
        count: ids.length,
        amount: Math.round(amt * 100) / 100,
        evidence: { groups: dupGastoGroups.length, sampleIds: ids.slice(0, 20) },
      });
    }

    // T05 sin vehiculo
    const sinV = gastos.filter((g) => g.vehicle_id == null);
    const sinVByCanon = new Map();
    for (const g of sinV) {
      const c = canonicalTipoGasto(g.tipo_gasto, false);
      const cur = sinVByCanon.get(c) ?? { count: 0, sum: 0 };
      cur.count += 1;
      cur.sum += Number(g.monto);
      sinVByCanon.set(c, cur);
    }
    const sinVOperativoLike = sinV.filter(
      (g) =>
        canonicalTipoGasto(g.tipo_gasto, false) === 'operativo_vehiculo' ||
        (!g.tipo_gasto?.trim() && false),
    );
    const sinVReviewVehicle = sinV.filter((g) => {
      const c = canonicalTipoGasto(g.tipo_gasto, false);
      return (
        c === 'operativo_vehiculo' ||
        (g.tipo ?? '').toUpperCase().includes('MECÁN') ||
        (g.motivo ?? '').toLowerCase().includes('unidad')
      );
    });

    addFinding({
      status: sinVReviewVehicle.length ? 'REVIEW' : 'PASS',
      rule: 'gastos_sin_vehiculo_resumen',
      count: sinV.length,
      amount: Math.round(sinV.reduce((s, g) => s + Number(g.monto), 0) * 100) / 100,
      evidence: {
        byCanon: Object.fromEntries(sinVByCanon),
        candidatos_asignar_unidad: sinVReviewVehicle.length,
        monto_candidatos: Math.round(
          sinVReviewVehicle.reduce((s, g) => s + Number(g.monto), 0) * 100,
        ) / 100,
      },
      note: 'Sin vehículo no implica error; legitimos: admin, flota general, globales, planilla.',
    });

    // T06 reconciliación
    const totalIngresos = ingresos.reduce((s, i) => s + ingresoPen(i), 0);
    const totalGastos = gastos.reduce((s, g) => s + Number(g.monto), 0);
    let gasOpUt = 0;
    let gasUtIncl = 0;
    const byCanonSum = new Map();
    for (const g of gastos) {
      const c = canonicalTipoGasto(g.tipo_gasto, g.vehicle_id != null);
      byCanonSum.set(c, (byCanonSum.get(c) ?? 0) + Number(g.monto));
      if (c === 'operativo_vehiculo' || c === 'operativo_flota_general') gasOpUt += Number(g.monto);
      if (gastoIncluidoUtilidadReal(g)) gasUtIncl += Number(g.monto);
    }
    const ingresosConVehiculo = ingresos.filter((i) => i.vehicle_id != null);
    const ingVehSum = ingresosConVehiculo.reduce((s, i) => s + ingresoPen(i), 0);

    const { data: rpc, error: rpcErr } = await supabase.rpc('get_gastos_financial_summary', {
      p_empresa_id: EMPRESA_ID,
    });
    const rpcRow = rpc?.[0] ?? null;

    const reconciliacion = {
      resultadoNetoGlobal: Math.round((totalIngresos - totalGastos) * 100) / 100,
      resultadoNetoRpc: rpcRow
        ? Math.round((totalIngresos - Number(rpcRow.total_gastos)) * 100) / 100
        : null,
      delta_scan_vs_rpc_gastos: rpcRow
        ? Math.round((totalGastos - Number(rpcRow.total_gastos)) * 100) / 100
        : null,
      utilidadOperativaAprox_ingresosVeh_menos_gastosUtiles: Math.round((ingVehSum - gasUtIncl) * 100) / 100,
      utilidadOperativaBucket_operativos: Math.round((totalIngresos - gasOpUt) * 100) / 100,
      gastos_financieros: byCanonSum.get('financiero_prestamo') ?? 0,
      inversion_compra: byCanonSum.get('inversion_compra') ?? 0,
      despuesFinancieroAprox: Math.round((totalIngresos - totalGastos + (byCanonSum.get('financiero_prestamo') ?? 0)) * 100) / 100,
      explanation:
        'Operativa (utilidad real) excluye financiero/inversión/globales en gastos con vehicle_id. Global incluye todos los gastos.',
    };

    // T03 inversiones
    const invGen = await fetchAll(
      'inversiones_generales_vehiculo',
      'id,vehiculo_numero,vehiculo_referencia,placa,valor_compra_usd,total_equivalente_pen,fecha_compra',
    );
    const invVeh = await fetchAll('inversiones_vehiculo', 'id,vehicle_id,total_inversion_usd');
    const aportes = await fetchAll(
      'aportes_accionistas',
      'id,monto,moneda,tipo,fecha_aporte,accionista,vehiculo_referencia',
    );

    const invCompraGastos = gastos.filter((g) => canonicalTipoGasto(g.tipo_gasto, g.vehicle_id != null) === 'inversion_compra');
    const invCompraSum = invCompraGastos.reduce((s, g) => s + Number(g.monto), 0);

    const aportesSum = aportes.reduce((s, a) => {
      const m = Number(a.monto);
      if (String(a.tipo ?? '').trim() === 'retiro_accionista') return s - Math.abs(m);
      return s + m;
    }, 0);

    const certInversion = {
      aportes_accionistas: { count: aportes.length, sumRaw: Math.round(aportesSum * 100) / 100 },
      inversiones_generales_vehiculo: { count: invGen.length },
      inversiones_vehiculo_legacy: { count: invVeh.length },
      inversion_compra_gastos: {
        count: invCompraGastos.length,
        sum: Math.round(invCompraSum * 100) / 100,
      },
      nota:
        'inversion_compra = reinversión con utilidades vía gastos; aportes_accionistas = capital externo; inversiones_generales = ficha CAPEX histórica.',
    };

    // T04 préstamos
    const prestamos = await fetchAll(
      'prestamos_financieros',
      'id,codigo,monto_original,capital_actual_estimado,estado,moneda_capital,interes_mensual_actual',
    );
    const tramos = await fetchAll(
      'prestamos_tramos',
      'id,prestamo_financiero_id,evento,interes_mensual,capital_referencial,desde,hasta,nota',
    );
    const amortTramos = tramos.filter((t) => String(t.evento ?? '').toLowerCase().includes('amortiz'));
    const capitalTotal = prestamos.reduce((s, p) => s + Number(p.capital_actual_estimado ?? p.monto_original ?? 0), 0);

    certInversion.prestamos = {
      count: prestamos.length,
      capital_actual_estimado_sum: Math.round(capitalTotal * 100) / 100,
      tramos_amortizacion_count: amortTramos.length,
    };

    addFinding({
      status: amortTramos.length ? 'REVIEW' : 'PASS',
      rule: 'prestamo_tramos_amortizacion',
      count: amortTramos.length,
      evidence: { sample: amortTramos.slice(0, 5).map((t) => ({ id: t.id, evento: t.evento })) },
      note: 'Propietario: cuotas ordinarias = intereses. Tramos amortización requieren validación.',
    });

    // Garantías
    const garMov = await fetchAll('guarantee_movements', 'id,movement_type,amount');
    const garCount = (await supabase.from('driver_guarantees').select('*', { count: 'exact', head: true }).eq('empresa_id', EMPRESA_ID)).count ?? 0;

    // gastos_caja
    const gastosCaja = await fetchAll('gastos_caja', 'id,monto,fecha,categoria');
    const cajaNeg = await fetchAll('caja_negocio_vehiculo', 'id,monto,fecha,vehicle_id');

    // Aggregate findings by rule
    const byRule = new Map();
    for (const f of findings) {
      const r = f.rule;
      const cur = byRule.get(r) ?? { status: f.status, count: 0, amount: 0, items: 0 };
      cur.count += f.count ?? 1;
      cur.amount += f.amount ?? 0;
      cur.items += 1;
      if (f.status === 'FAIL') cur.status = 'FAIL';
      else if (f.status === 'REVIEW' && cur.status !== 'FAIL') cur.status = 'REVIEW';
      byRule.set(r, cur);
    }

    const categoryInventory = [];
    const pushInv = (domain, map, table, funcionActual, funcionCorrecta) => {
      for (const [key, v] of [...map.entries()].sort((a, b) => b[1].sum - a[1].sum)) {
        const label = key.split(':').slice(1).join(':');
        categoryInventory.push({
          domain,
          identifier: key,
          name: label,
          recordCount: v.count,
          amountAccumulated: Math.round(v.sum * 100) / 100,
          period: v.minFecha && v.maxFecha ? `${v.minFecha} .. ${v.maxFecha}` : null,
          sourceTable: table,
          currentFinancialRole: funcionActual,
          intendedFinancialRole: funcionCorrecta,
          impactResults: 'Según canon — ver matriz hallazgos',
          impactCash: table === 'gastos_caja' ? 'Paralelo caja Excel' : 'Vía metodo_pago en ingresos/gastos (no conciliado)',
          impactAssets: label.includes('inversion') ? 'CAPEX' : '—',
          impactLiabilities: label.includes('financiero') ? 'Servicio deuda' : '—',
        });
      }
    };

    pushInv('gastos_operativos', invGastosCanon, 'gastos', 'Bucket tipo_gasto canónico', 'Sin cambio si clasificación validada');
    pushInv('gastos_fact', invGastosCategoria, 'gastos', 'Dim Fact tipo', 'Etiqueta operativa legacy');
    pushInv('ingresos', invIngresosTipo, 'ingresos', 'Σ utilidad / neto', 'Cobro alquiler u extraordinario');
    pushInv('ingresos_subtipo', invIngresosSub, 'ingresos', 'Detalle Fact', 'Subclasificación');

    for (const [c, v] of sinVByCanon) {
      categoryInventory.push({
        domain: 'gastos_sin_vehiculo',
        identifier: c,
        name: c,
        recordCount: v.count,
        amountAccumulated: Math.round(v.sum * 100) / 100,
        sourceTable: 'gastos',
        currentFinancialRole: 'Gasto empresa sin prorrateo unidad',
        intendedFinancialRole: c === 'operativo_vehiculo' ? 'REVIEW asignación unidad' : 'Legítimo global',
      });
    }

    const out = {
      checkpoint: 'LA-MONEDA-FI-CP-002',
      phase: 'B01-Addendum-002',
      auditedAt: new Date().toISOString(),
      empresaId: EMPRESA_ID,
      continuity: {
        preserves: ['B00', 'LA-MONEDA-FI-CP-001', 'Addendum-001-owner-params', 'roadmap-B00'],
      },
      coverage,
      categoryInventory,
      findings,
      findingsSummaryByRule: Object.fromEntries(byRule),
      t03_inversiones: certInversion,
      t04_prestamos: certInversion.prestamos,
      t05_sin_vehiculo: Object.fromEntries(sinVByCanon),
      t06_reconciliacion: reconciliacion,
      t06_rpc: rpcErr ? { error: rpcErr.message } : rpcRow,
      parallelModules: {
        gastos_caja: { count: gastosCaja.length, sum: Math.round(gastosCaja.reduce((s, r) => s + Number(r.monto), 0) * 100) / 100 },
        caja_negocio_vehiculo: {
          count: cajaNeg.length,
          sum: Math.round(cajaNeg.reduce((s, r) => s + Number(r.monto), 0) * 100) / 100,
        },
        garantias: { driver_guarantees: garCount, movements: garMov.length },
      },
      preparation: {
        flujo_caja_empresarial: 'BLOCKED',
        saldo_inicial_editable: 'BLOCKED',
        conciliacion_manual: 'CONDITIONAL_READY',
        saldo_disponible: 'BLOCKED',
        roi_empresarial: 'CONDITIONAL_READY',
        tir_xirr_empresarial: 'BLOCKED',
        tir_capital_propio: 'BLOCKED',
        notes:
          'CONDITIONAL: datos históricos y categorías mayormente consistentes; faltan definición única utilidad, ledger y flujos fechados capital.',
      },
    };

    const dir = resolve(process.cwd(), 'docs', 'audit-artifacts');
    mkdirSync(dir, { recursive: true });
    const jsonPath = resolve(dir, 'LA-MONEDA-FI-CP-002-b01-certification.json');
    const findingsSummaryOnly = {
      checkpoint: out.checkpoint,
      auditedAt: out.auditedAt,
      coverage: out.coverage,
      findingsSummaryByRule: out.findingsSummaryByRule,
      topFindings: findings.filter((f) => f.status !== 'PASS' && (f.count ?? 1) > 1 || ['gastos_sin_vehiculo_resumen', 'gastos_duplicado_potencial'].includes(f.rule)),
      t03: out.t03_inversiones,
      t05: out.t05_sin_vehiculo,
      t06: out.t06_reconciliacion,
      preparation: out.preparation,
    };
    writeFileSync(
      resolve(dir, 'LA-MONEDA-FI-CP-002-findings-summary.json'),
      JSON.stringify(findingsSummaryOnly, null, 2),
      'utf-8',
    );
    out.findings = findings
      .filter((f) => f.status !== 'PASS')
      .slice(0, 500)
      .concat(findings.filter((f) => f.status === 'PASS'));
    writeFileSync(jsonPath, JSON.stringify(out, null, 2), 'utf-8');
    console.log('Wrote', jsonPath);
    console.log(
      JSON.stringify(
        {
          gastos: gastos.length,
          findingsRules: byRule.size,
          resultadoNeto: reconciliacion.resultadoNetoGlobal,
          sinVehiculo: sinV.length,
        },
        null,
        2,
      ),
    );
  })();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
/**
 * B02 — investigación focalizada READ-ONLY (sin tocar producción).
 * node scripts/audit_fi_b02_investigate_readonly.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';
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

const EMPRESA_ID = (process.env.EMPRESA_ID ?? process.env.VITE_EMPRESA_ID ?? '').trim();
const supabase = createClient(
  process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

function canonicalTipoGasto(raw, hasVehicle) {
  const t = (raw ?? '').trim();
  if (!t) return hasVehicle ? 'operativo_vehiculo' : 'gastos_globales';
  if (t === 'financiero') return 'financiero_prestamo';
  if (t === 'inversion') return 'inversion_compra';
  if (t === 'operativo_flota_global') return 'gastos_globales';
  if (['personal_socios', 'personal_socios_familiares', 'personales'].includes(t)) return 'representacion_interna';
  return t;
}

function ingresoPen(i) {
  if (i.monto_pen_referencia != null) return Number(i.monto_pen_referencia);
  if (i.moneda === 'USD' && i.tipo_cambio) return Number(i.monto) * Number(i.tipo_cambio);
  return Number(i.monto);
}

async function fetchAll(table, select) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .eq('empresa_id', EMPRESA_ID)
      .range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < 1000) break;
    from += 1000;
  }
  return rows;
}

function normMotivo(m) {
  return String(m ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

function classifyDuplicateGroup(rows) {
  const months = new Set(rows.map((r) => String(r.fecha).slice(0, 7)));
  const fechas = new Set(rows.map((r) => String(r.fecha).slice(0, 10)));
  const motivos = new Set(rows.map((r) => normMotivo(r.motivo)));
  const canon = canonicalTipoGasto(rows[0].tipo_gasto, rows[0].vehicle_id != null);
  const monto = Number(rows[0].monto);

  const mot = normMotivo(rows[0].motivo);
  if (
    (canon === 'financiero_prestamo' || mot.includes('cuota') || mot.includes('interes')) &&
    months.size >= Math.max(2, rows.length - 1)
  ) {
    return 'LEGITIMATE_RECURRING';
  }

  if (months.size >= rows.length * 0.65 && rows.length >= 3 && motivos.size <= 2) {
    return 'LEGITIMATE_RECURRING';
  }

  if (fechas.size === 1 && rows.length > 1) {
    const createdDays = new Set(rows.map((r) => String(r.created_at ?? '').slice(0, 10)));
    const excelKeys = rows.map((r) => JSON.stringify(r.excel_extra ?? null));
    const sameExcel = new Set(excelKeys).size === 1 && excelKeys[0] !== 'null';
    if (motivos.size === 1 && (createdDays.size === 1 || sameExcel)) {
      return 'CONFIRMED_DUPLICATE';
    }
    if (motivos.size <= 2) return 'LIKELY_DUPLICATE';
  }

  if (fechas.size <= 2 && rows.length >= 4 && motivos.size === 1) {
    return 'LIKELY_DUPLICATE';
  }

  return 'INSUFFICIENT_EVIDENCE';
}

function excessForGroup(rows, classification) {
  if (classification === 'LEGITIMATE_RECURRING') return 0;
  if (classification === 'INSUFFICIENT_EVIDENCE') return 0;
  const m = Math.abs(Number(rows[0].monto));
  return m * Math.max(0, rows.length - 1);
}

function placaInText(text, placas) {
  const u = String(text ?? '').toUpperCase();
  for (const p of placas) {
    if (p && u.includes(p)) return p;
  }
  return null;
}

(async () => {
  const gastos = await fetchAll(
    'gastos',
    'id,fecha,fecha_registro,monto,vehicle_id,tipo_gasto,subtipo_gasto,tipo,motivo,categoria,comentarios,created_at,excel_extra,pagado_a',
  );
  const ingresos = await fetchAll(
    'ingresos',
    'id,fecha,monto,moneda,tipo_cambio,monto_pen_referencia,vehicle_id,tipo,sub_tipo,comentarios,created_at,excel_extra',
  );
  const vehiculos = await fetchAll('vehiculos', 'id,placa,marca,modelo,created_at');
  const placas = vehiculos.map((v) => String(v.placa ?? '').toUpperCase().replace(/-/g, ''));

  // --- B02.1 Duplicates ---
  const groups = new Map();
  for (const g of gastos) {
    const canon = canonicalTipoGasto(g.tipo_gasto, g.vehicle_id != null);
    const key = [
      String(g.fecha).slice(0, 10),
      Number(g.monto).toFixed(2),
      g.vehicle_id ?? 'null',
      canon,
      normMotivo(g.motivo),
    ].join('|');
    const arr = groups.get(key) ?? [];
    arr.push(g);
    groups.set(key, arr);
  }

  const dupGroups = [...groups.entries()].filter(([, rows]) => rows.length > 1);
  const dupMatrix = [];
  const dupStats = {
    suspectGroups: dupGroups.length,
    suspectRows: dupGroups.reduce((s, [, r]) => s + r.length, 0),
    grossAmount: 0,
    excessConfirmed: 0,
    excessLikely: 0,
    excessTotalCorrectable: 0,
    byClass: {},
    byCanon: {},
  };

  for (const [key, rows] of dupGroups) {
    const classification = classifyDuplicateGroup(rows);
    dupStats.byClass[classification] = (dupStats.byClass[classification] ?? 0) + 1;
    const canon = canonicalTipoGasto(rows[0].tipo_gasto, rows[0].vehicle_id != null);
    dupStats.byCanon[canon] = (dupStats.byCanon[canon] ?? 0) + 1;
    const gross = rows.reduce((s, r) => s + Math.abs(Number(r.monto)), 0);
    dupStats.grossAmount += gross;
    const excess = excessForGroup(rows, classification);
    if (classification === 'CONFIRMED_DUPLICATE') dupStats.excessConfirmed += excess;
    if (classification === 'LIKELY_DUPLICATE') dupStats.excessLikely += excess;
    dupStats.excessTotalCorrectable += excess;

    dupMatrix.push({
      groupKey: key,
      classification,
      rowCount: rows.length,
      grossAmount: Math.round(gross * 100) / 100,
      excessIfRemoveDuplicates: Math.round(excess * 100) / 100,
      canon,
      fecha: rows[0].fecha,
      monto: rows[0].monto,
      vehicle_id: rows[0].vehicle_id,
      motivoSample: (rows[0].motivo ?? '').slice(0, 60),
      ids: rows.map((r) => r.id),
      createdAtRange: {
        min: rows.map((r) => r.created_at).sort()[0],
        max: rows.map((r) => r.created_at).sort().reverse()[0],
      },
      hasExcelExtra: rows.filter((r) => r.excel_extra != null).length,
      distinctMonths: new Set(rows.map((r) => String(r.fecha).slice(0, 7))).size,
    });
  }

  dupStats.grossAmount = Math.round(dupStats.grossAmount * 100) / 100;
  dupStats.excessConfirmed = Math.round(dupStats.excessConfirmed * 100) / 100;
  dupStats.excessLikely = Math.round(dupStats.excessLikely * 100) / 100;
  dupStats.excessTotalCorrectable = Math.round(dupStats.excessTotalCorrectable * 100) / 100;

  // --- B02.2 operativo sin vehiculo + compra activo 7 ---
  const opSinV = gastos.filter(
    (g) => g.vehicle_id == null && String(g.tipo_gasto ?? '').trim() === 'operativo_vehiculo',
  );
  const compraActivo7 = gastos.filter((g) => {
    const fact = String(g.tipo ?? '').toUpperCase();
    const canon = canonicalTipoGasto(g.tipo_gasto, g.vehicle_id != null);
    return fact.includes('COMPRA ACTIVO') && canon !== 'inversion_compra' && canon !== 'administrativo_empresa';
  });

  const opSinVEnriched = opSinV.map((g) => {
    const texto = [g.motivo, g.comentarios, g.categoria, g.pagado_a].join(' ');
    const placa = placaInText(texto, placas);
    let suggestion = 'REVIEW_MANUAL';
    if (placa) suggestion = 'RECOVERABLE_VEHICLE_BY_TEXT';
    else if (/(flota|todos|varios|general)/i.test(texto)) suggestion = 'LIKELY_FLOTA_GENERAL';
  return {
      id: g.id,
      fecha: g.fecha,
      monto: g.monto,
      tipo: g.tipo,
      motivo: (g.motivo ?? '').slice(0, 80),
      placaMentioned: placa,
      suggestion,
    };
  });

  // --- B02.3 inversion_compra sin vehiculo ---
  const invSinV = gastos.filter(
    (g) => g.vehicle_id == null && canonicalTipoGasto(g.tipo_gasto, false) === 'inversion_compra',
  );
  const invSinVEnriched = invSinV.map((g) => {
    const texto = [g.motivo, g.comentarios, g.tipo].join(' ');
    const placa = placaInText(texto, placas);
    let nature = 'REINVERSION_NEGOCIO_SIN_UNIDAD';
    if (String(g.tipo ?? '').toUpperCase().includes('COMPRA ACTIVO')) nature = 'COMPRA_ACTIVO_FLOTA';
    if (placa) nature = 'COMPRA_VEHICULO_SIN_VINCULAR';
    if (/terreno|local|oficina|lote/i.test(texto)) nature = 'ACTIVO_NO_VEHICULO';
    return {
      id: g.id,
      fecha: g.fecha,
      monto: g.monto,
      tipo: g.tipo,
      motivo: (g.motivo ?? '').slice(0, 80),
      placaMentioned: placa,
      natureHypothesis: nature,
    };
  });

  const invNatureCounts = {};
  for (const r of invSinVEnriched) {
    invNatureCounts[r.natureHypothesis] = (invNatureCounts[r.natureHypothesis] ?? 0) + 1;
  }

  // --- B02.4 GARANTÍAS ingreso ---
  const ingGarant = ingresos.filter((i) => String(i.tipo ?? '').toUpperCase().includes('GARANT'));
  const garMov = await fetchAll('guarantee_movements', 'id,movement_type,amount,created_at,guarantee_id');

  // --- B02.5 Financial contract (buildCascadaFinanciera desde RPC) ---
  const { data: rpc } = await supabase.rpc('get_gastos_financial_summary', { p_empresa_id: EMPRESA_ID });
  const R = rpc?.[0] ?? {};
  const totalIngresos = ingresos.reduce((s, i) => s + ingresoPen(i), 0);
  const op =
    Number(R.total_operativo_vehiculo ?? 0) + Number(R.total_operativo_flota_general ?? 0);
  const neg =
    Number(R.total_administrativo_empresa ?? 0) +
    Number(R.total_planilla_laboral ?? 0) +
    Number(R.total_representacion_interna ?? 0) +
    Number(R.total_otros_gastos_varios ?? 0) +
    Number(R.total_gastos_globales ?? 0);
  const fin = Number(R.total_financiero_prestamo ?? 0);
  const inv = Number(R.total_inversion_compra ?? 0);
  const totalGastos = Number(R.total_gastos ?? 0);

  let gasUt = 0;
  let ingVeh = 0;
  for (const i of ingresos) {
    if (i.vehicle_id != null) ingVeh += ingresoPen(i);
  }
  const TIPOS_EXCL = new Set([
    'inversion_compra',
    'gastos_globales',
    'financiero_prestamo',
    'representacion_interna',
    'pendiente_revision',
  ]);
  for (const g of gastos) {
    if (g.vehicle_id == null) continue;
    const c = canonicalTipoGasto(g.tipo_gasto, true);
    if (!TIPOS_EXCL.has(c)) gasUt += Number(g.monto);
  }

  const financialContract = {
    period: 'histórico completo (todas las fechas en BD)',
    sources: ['public.ingresos', 'public.gastos', 'RPC get_gastos_financial_summary'],
    ingresos: Math.round(totalIngresos * 100) / 100,
    cascada: {
      resultadoOperativo: Math.round((totalIngresos - op) * 100) / 100,
      resultadoNegocio: Math.round((totalIngresos - op - neg) * 100) / 100,
      resultadoPostFinanciero: Math.round((totalIngresos - op - neg - fin) * 100) / 100,
      resultadoNeto: Math.round((totalIngresos - totalGastos) * 100) / 100,
    },
    layerAmounts: { operativos: op, negocio: neg, financieros: fin, inversiones: inv },
    appAlternatives: {
      utilidadOperativaBucket: Math.round((totalIngresos - op) * 100) / 100,
      utilidadRealAprox: Math.round((ingVeh - gasUt) * 100) / 100,
      delta_utilidadReal_vs_operativaBucket: Math.round((ingVeh - gasUt - (totalIngresos - op)) * 100) / 100,
    },
    explanation:
      'Neto (533k)= ingresos − todos los gastos. Op. bucket (4.73M)= ingresos − (operativo_vehículo+flota_general). Utilidad real (4.94M)= solo ingresos con vehicle_id − gastos con vehicle_id excl. financiero/inversión/globales.',
  };

  // --- Simulación correcciones (sin aplicar) ---
  const corrections = [];
  let cid = 1;
  const addCorr = (row) => corrections.push({ id: `FI-B02-C${String(cid++).padStart(3, '0')}`, ...row });

  for (const g of opSinVEnriched.filter((x) => x.placaMentioned)) {
    addCorr({
      finding: 'operativo_vehiculo_sin_vehicle_id',
      evidence: g,
      recordsAffected: 1,
      amount: g.monto,
      currentState: 'operativo_vehiculo, vehicle_id null',
      proposedState: `Asignar vehículo tras validar placa ${g.placaMentioned}`,
      impactUtilidad: 'Mayor precisión por unidad',
      impactCaja: 'Neutro',
      reversibility: 'Alta',
      requiresOwnerApproval: true,
    });
  }

  addCorr({
    finding: 'compra_activo_fact_fuera_inversion_compra',
    evidence: compraActivo7.map((g) => ({ id: g.id, monto: g.monto, canon: canonicalTipoGasto(g.tipo_gasto, false) })),
    recordsAffected: compraActivo7.length,
    amount: compraActivo7.reduce((s, g) => s + Number(g.monto), 0),
    currentState: 'COMPRA ACTIVO en Fact, tipo_gasto no inversion_compra',
    proposedState: 'Reclasificar a inversion_compra o administrativo según validación',
    impactUtilidad: 'Mueve entre CAPEX y OPEX',
    requiresOwnerApproval: true,
  });

  if (dupStats.excessConfirmed > 0) {
    addCorr({
      finding: 'duplicates_confirmed',
      recordsAffected: dupMatrix.filter((g) => g.classification === 'CONFIRMED_DUPLICATE').reduce((s, g) => s + g.rowCount, 0),
      amount: dupStats.excessConfirmed,
      proposedState: 'Eliminar o fusionar duplicados confirmados (muestreo obligatorio)',
      impactUtilidad: `Reduce gastos hasta ${dupStats.excessConfirmed} PEN si confirmado`,
      requiresOwnerApproval: true,
    });
  }

  if (ingGarant.length) {
    addCorr({
      finding: 'ingreso_garantias_legacy',
      evidence: ingGarant,
      recordsAffected: ingGarant.length,
      amount: ingGarant.reduce((s, i) => s + ingresoPen(i), 0),
      proposedState: 'Reclasificar a extraordinario o eliminar doble conteo con guarantee_movements',
      impactUtilidad: 'Bajo',
      impactPasivo: 'Garantía debería ser pasivo reembolsable',
      requiresOwnerApproval: true,
    });
  }

  const simulation = {
    baseline: { resultadoNeto: financialContract.cascada.resultadoNeto, totalGastos },
    ifRemoveConfirmedDuplicateExcess: {
      totalGastos: Math.round((totalGastos - dupStats.excessConfirmed) * 100) / 100,
      resultadoNeto: Math.round((totalIngresos - (totalGastos - dupStats.excessConfirmed)) * 100) / 100,
    },
    ifRemoveConfirmedAndLikely: {
      excess: dupStats.excessConfirmed + dupStats.excessLikely,
      resultadoNeto: Math.round((totalIngresos - (totalGastos - dupStats.excessConfirmed - dupStats.excessLikely)) * 100) / 100,
    },
    ifReclassify7CompraActivo: { note: 'Solo reclasificación; resultado neto igual, cambia capas' },
  };

  const cashUnblock = {
    ready: 'CONDITIONAL_READY',
    recommendedOpeningDate: '2026-01-01',
    rationale:
      'No exige sanear 16k histórico: ledger desde fecha efectiva con snapshot saldo manual; excluir caja_negocio y gastos_caja del cálculo automático para evitar triple conteo.',
    historicalFindingsAffectingFuture: [
      'Duplicados: riesgo bajo post-apertura si validación en altas',
      'Sin vehículo: no afecta caja por método de pago',
      'Garantías: mantener fuera P&L',
    ],
    blockedFor: [],
    features: {
      saldo_apertura_editable: 'CONDITIONAL_READY',
      conciliacion_manual: 'READY',
      saldo_disponible: 'CONDITIONAL_READY',
      flujo_caja_empresarial: 'CONDITIONAL_READY',
    },
    roiTir: {
      roi_empresarial: 'CONDITIONAL_READY',
      tir_empresarial: 'BLOCKED',
      tir_capital_propio: 'BLOCKED',
      note: 'ROI puede usarse con inversiones_generales + neto; TIR requiere serie aportes/préstamos/en PEN único',
    },
  };

  const out = {
    checkpoint: 'LA-MONEDA-FI-CP-003',
    phase: 'B02',
    auditedAt: new Date().toISOString(),
    gitContext: {
      branch: 'main',
      parallelWorktree: 'C:/LA-MONEDA-loans-upgrade → feature/loans-upgrade-01 (no interferencia)',
      loansModuleTouched: false,
    },
    b02_1_duplicates: { stats: dupStats, matrixSample: dupMatrix.sort((a, b) => b.grossAmount - a.grossAmount).slice(0, 40) },
    b02_1_duplicates_fullCount: dupMatrix.length,
    b02_1_excessByCanonAndClass: (() => {
      const m = {};
      for (const g of dupMatrix) {
        const k = `${g.canon}|${g.classification}`;
        const cur = m[k] ?? { excess: 0, groups: 0, rows: 0 };
        cur.excess += g.excessIfRemoveDuplicates;
        cur.groups += 1;
        cur.rows += g.rowCount;
        m[k] = cur;
      }
      for (const k of Object.keys(m)) {
        m[k].excess = Math.round(m[k].excess * 100) / 100;
      }
      return m;
    })(),
    b02_2_operativo_sin_vehiculo: {
      count: opSinV.length,
      amount: Math.round(opSinV.reduce((s, g) => s + Number(g.monto), 0) * 100) / 100,
      recoverableByPlacaText: opSinVEnriched.filter((x) => x.placaMentioned).length,
      likelyFlota: opSinVEnriched.filter((x) => x.suggestion === 'LIKELY_FLOTA_GENERAL').length,
      rows: opSinVEnriched,
    },
    b02_2_compra_activo_7: compraActivo7.map((g) => ({
      id: g.id,
      monto: g.monto,
      fecha: g.fecha,
      tipo_gasto: g.tipo_gasto,
      vehicle_id: g.vehicle_id,
      motivo: (g.motivo ?? '').slice(0, 80),
    })),
    b02_3_inversion_sin_vehiculo: {
      count: invSinV.length,
      amount: Math.round(invSinV.reduce((s, g) => s + Number(g.monto), 0) * 100) / 100,
      byNatureHypothesis: invNatureCounts,
      placaRecoverable: invSinVEnriched.filter((x) => x.placaMentioned).length,
      rowsSample: invSinVEnriched.slice(0, 30),
    },
    b02_4_garantias: {
      ingresosGarantias: ingGarant,
      guaranteeMovementsCount: garMov.length,
      treatmentProposal: 'Pasivo reembolsable; no ingreso operativo; usar módulo garantías',
    },
    b02_5_financialContract: financialContract,
    b02_6_cashUnblock: cashUnblock,
    b02_7_corrections: corrections,
    simulation,
    duplicateMatrixTopByExcess: dupMatrix
      .filter((g) => g.excessIfRemoveDuplicates > 0)
      .sort((a, b) => b.excessIfRemoveDuplicates - a.excessIfRemoveDuplicates)
      .slice(0, 25),
  };

  const dir = resolve(process.cwd(), 'docs', 'audit-artifacts');
  mkdirSync(dir, { recursive: true });
  const p = resolve(dir, 'LA-MONEDA-FI-CP-003-b02-investigation.json');
  writeFileSync(p, JSON.stringify(out, null, 2));
  writeFileSync(
    resolve(dir, 'LA-MONEDA-FI-CP-003-duplicate-matrix.json'),
    JSON.stringify(
      dupMatrix.map(({ ids, ...rest }) => rest).sort((a, b) => b.excessIfRemoveDuplicates - a.excessIfRemoveDuplicates),
      null,
      2,
    ),
  );
  console.log('Wrote', p);
  console.log(JSON.stringify({ dupStats, opSinV: opSinV.length, invSinV: invSinV.length }, null, 2));
})();
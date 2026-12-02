/**
 * Motor único de flujo de caja empresarial (B03).
 * Fuentes: ingresos/gastos en memoria, aportes_accionistas, apertura en empresa_cash_settings.
 * Excluye: gastos_caja, caja_negocio_vehiculo (fuentes paralelas/históricas — B02).
 */
import type { AporteAccionista, Gasto, Ingreso, PrestamoFinancieroDetalle } from '../data/types';
import { buildPrestamoCashBridge, type PrestamoCashBridgeResult } from './prestamoCashBridge';
import { TIPO_INGRESO_EXTRAORDINARIO } from '../data/ingresoAlcanceCatalog';
import { ingresoMontoPEN } from './moneda';
import { toDateOnlyString, todayStr } from './formatting';
import { aporteMontoNeto } from '../services/aportesAccionistasService';

export type CashCurrency = 'PEN' | 'USD';

export type CashOpeningSettings = {
  effectiveOpeningDate: string;
  openingBalancePen: number;
  openingBalanceUsd: number;
  balanceTiming: 'start_of_day' | 'end_of_day';
};

export type CashPeriod = {
  desde: string;
  hasta: string;
};

export type DuplicateWarning = {
  rule: string;
  groupCount: number;
  rowsAffected: number;
  excessPen: number;
  message: string;
};

export type CashFlowTotals = {
  currency: CashCurrency;
  openingBalance: number;
  cobrosOperativos: number;
  pagosOperativos: number;
  cobrosExtraordinarios: number;
  otrosPagosEfectivos: number;
  /** Garantías recibidas en efectivo (restringido; no es utilidad operativa). */
  garantiasRecibidas: number;
  /** Devoluciones de garantía pagadas desde caja. */
  garantiasDevueltas: number;
  flujoNetoInversion: number;
  flujoNetoFinanciacion: number;
  variacionNeta: number;
  saldoFinalEsperado: number;
};

export type CashGarantiaSummary = {
  recibidasPen: number;
  recibidasUsd: number;
  devueltasPen: number;
  devueltasUsd: number;
  /** DEC-011: ingreso histórico sin reclasificar automáticamente. */
  pendienteClasificar: boolean;
  /** Mientras haya garantías sin clasificar, el disponible no es definitivo. */
  disponibleNoCertificado: boolean;
  message: string;
};

export type CashFlowStatement = {
  pen: CashFlowTotals;
  usd: CashFlowTotals;
  duplicateWarnings: DuplicateWarning[];
  garantias: CashGarantiaSummary;
  movementsBeforeOpeningExcluded: number;
  configured: boolean;
  prestamoBridge: PrestamoCashBridgeResult | null;
};

/** @deprecated Use statement.garantias.message — se mantiene para compatibilidad UI. */
export function garantiasPendingNoteFromStatement(statement: CashFlowStatement): string | null {
  return statement.garantias.message || null;
}

function canonicalTipoGasto(raw: string | null | undefined, hasVehicle: boolean): string {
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

function ingresoUsd(i: Ingreso): number {
  if ((i.moneda ?? 'PEN') === 'USD') return Number(i.monto);
  return 0;
}

function ingresoPenAmount(i: Ingreso): number {
  if ((i.moneda ?? 'PEN') === 'USD') return 0;
  return ingresoMontoPEN(i);
}

function isGarantiaIngreso(i: Ingreso): boolean {
  return String(i.tipo ?? '').toUpperCase().includes('GARANT');
}

function normText(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/** Devolución de garantía registrada en gastos (subtipo/motivo). */
export function isGarantiaDevolucionGasto(g: Gasto): boolean {
  const blob = [g.motivo, g.subtipo_gasto, g.subTipo, g.comentarios].map(normText).join(' ');
  return blob.includes('devoluc') && blob.includes('garant');
}

/**
 * Transferencias internas entre cuentas no deben alterar caja consolidada.
 * Heurística: mismo día, mismo |monto|, un ingreso y un gasto con “transferencia” en texto.
 */
export function detectTransferenciaInternaWarnings(
  ingresos: readonly Ingreso[],
  gastos: readonly Gasto[],
  openingDate: string,
  period: CashPeriod,
): { pairCount: number; message: string } {
  const ing = ingresos.filter((i) => inCashLedgerRange(i.fecha, openingDate, period));
  const gas = gastos.filter((g) => inCashLedgerRange(g.fecha, openingDate, period));
  let pairs = 0;
  for (const i of ing) {
    const m = Number(i.monto).toFixed(2);
    const d = toDateOnlyString(i.fecha);
    const ti = normText(`${i.comentarios} ${i.metodoPagoDetalle}`);
    if (!ti.includes('transfer')) continue;
    for (const g of gas) {
      if (toDateOnlyString(g.fecha) !== d) continue;
      if (Number(g.monto).toFixed(2) !== m) continue;
      const tg = normText(`${g.motivo} ${g.comentarios}`);
      if (!tg.includes('transfer')) continue;
      pairs += 1;
      break;
    }
  }
  return {
    pairCount: pairs,
    message:
      pairs > 0
        ? `Hay ${pairs} posible(s) par(es) ingreso+gasto “transferencia” el mismo día. Revise que no dupliquen salida/entrada en caja consolidada.`
        : 'Sin pares transferencia interna heurísticos en el periodo.',
  };
}

function isExtraordinarioIngreso(i: Ingreso): boolean {
  if (isGarantiaIngreso(i)) return false;
  const t = String(i.tipo ?? '').trim().toUpperCase();
  return t === TIPO_INGRESO_EXTRAORDINARIO || t === 'EXTRAORDINARIO' || Boolean(i.esExtraordinario);
}

function inCashLedgerRange(
  fecha: string,
  openingDate: string,
  period: CashPeriod,
): boolean {
  const d = toDateOnlyString(fecha);
  if (!d || d < openingDate) return false;
  if (d < period.desde || d > period.hasta) return false;
  return true;
}

function normMotivo(m: string | null | undefined): string {
  return String(m ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

export function detectDuplicateWarningsInPeriod(
  gastos: readonly Gasto[],
  openingDate: string,
  period: CashPeriod,
): DuplicateWarning {
  const inScope = gastos.filter((g) => inCashLedgerRange(g.fecha, openingDate, period));
  const groups = new Map<string, Gasto[]>();
  for (const g of inScope) {
    const key = [
      toDateOnlyString(g.fecha),
      Number(g.monto).toFixed(2),
      g.vehicleId ?? 'null',
      canonicalTipoGasto(g.tipo_gasto, g.vehicleId != null),
      normMotivo(g.motivo),
    ].join('|');
    const arr = groups.get(key) ?? [];
    arr.push(g);
    groups.set(key, arr);
  }
  const dupGroups = [...groups.values()].filter((rows) => rows.length > 1);
  let rowsAffected = 0;
  let excessPen = 0;
  for (const rows of dupGroups) {
    rowsAffected += rows.length;
    excessPen += Math.abs(Number(rows[0].monto)) * (rows.length - 1);
  }
  return {
    rule: 'gastos_duplicado_heuristica_mismo_dia',
    groupCount: dupGroups.length,
    rowsAffected,
    excessPen: Math.round(excessPen * 100) / 100,
    message:
      dupGroups.length > 0
        ? `Hay ${dupGroups.length} grupos de gastos con la misma fecha, monto y motivo en el periodo. El excedente teórico es ~S/ ${excessPen.toFixed(2)} (DEC-010: no se corrige automáticamente).`
        : 'Sin grupos duplicados heurísticos en el periodo.',
  };
}

function emptyTotals(currency: CashCurrency, opening: number): CashFlowTotals {
  return {
    currency,
    openingBalance: opening,
    cobrosOperativos: 0,
    pagosOperativos: 0,
    cobrosExtraordinarios: 0,
    otrosPagosEfectivos: 0,
    garantiasRecibidas: 0,
    garantiasDevueltas: 0,
    flujoNetoInversion: 0,
    flujoNetoFinanciacion: 0,
    variacionNeta: 0,
    saldoFinalEsperado: opening,
  };
}

function aportePen(a: AporteAccionista): number {
  if (a.moneda !== 'PEN') return 0;
  return aporteMontoNeto(a);
}

function aporteUsd(a: AporteAccionista): number {
  if (a.moneda !== 'USD') return 0;
  return aporteMontoNeto(a);
}

/**
 * Calcula saldo esperado = apertura + flujos (PEN y USD por separado).
 */
export function computeCashFlowStatement(opts: {
  settings: CashOpeningSettings | null;
  ingresos: readonly Ingreso[];
  gastos: readonly Gasto[];
  aportes: readonly AporteAccionista[];
  period: CashPeriod;
  prestamosDetalle?: readonly PrestamoFinancieroDetalle[];
}): CashFlowStatement {
  const { settings, ingresos, gastos, aportes, period, prestamosDetalle } = opts;
  const prestamoBridge = prestamosDetalle?.length
    ? buildPrestamoCashBridge(prestamosDetalle, ingresos, gastos, period)
    : null;
  if (!settings?.effectiveOpeningDate) {
    return {
      pen: emptyTotals('PEN', 0),
      usd: emptyTotals('USD', 0),
      duplicateWarnings: [],
      garantias: {
        recibidasPen: 0,
        recibidasUsd: 0,
        devueltasPen: 0,
        devueltasUsd: 0,
        pendienteClasificar: false,
        disponibleNoCertificado: false,
        message: '',
      },
      movementsBeforeOpeningExcluded: 0,
      configured: false,
      prestamoBridge: null,
    };
  }

  const opening = settings.effectiveOpeningDate;
  const periodOpening =
    period.desde > opening
      ? openingBalanceAtPeriodStart(settings, ingresos, gastos, aportes, period.desde)
      : { pen: settings.openingBalancePen, usd: settings.openingBalanceUsd };
  const pen = emptyTotals('PEN', periodOpening.pen);
  const usd = emptyTotals('USD', periodOpening.usd);
  let excludedBeforeOpening = 0;
  let garantiaPendienteClasificar = false;

  for (const i of ingresos) {
    const d = toDateOnlyString(i.fecha);
    if (d && d < opening) {
      excludedBeforeOpening += 1;
      continue;
    }
    if (!inCashLedgerRange(i.fecha, opening, period)) continue;
    if (isGarantiaIngreso(i)) {
      pen.garantiasRecibidas += ingresoPenAmount(i);
      usd.garantiasRecibidas += ingresoUsd(i);
      garantiaPendienteClasificar = true;
      continue;
    }
    if (isExtraordinarioIngreso(i)) {
      pen.cobrosExtraordinarios += ingresoPenAmount(i);
      usd.cobrosExtraordinarios += ingresoUsd(i);
    } else {
      pen.cobrosOperativos += ingresoPenAmount(i);
      usd.cobrosOperativos += ingresoUsd(i);
    }
  }

  for (const g of gastos) {
    const d = toDateOnlyString(g.fecha);
    if (d && d < opening) {
      excludedBeforeOpening += 1;
      continue;
    }
    if (!inCashLedgerRange(g.fecha, opening, period)) continue;
    const outPen = (g.moneda ?? 'PEN') === 'PEN' ? Math.abs(g.monto) : 0;
    const outUsd = (g.moneda ?? 'PEN') === 'USD' ? Math.abs(g.monto) : 0;
    if (isGarantiaDevolucionGasto(g)) {
      pen.garantiasDevueltas += outPen;
      usd.garantiasDevueltas += outUsd;
      continue;
    }
    const canon = canonicalTipoGasto(g.tipo_gasto, g.vehicleId != null);
    if (canon === 'inversion_compra') {
      pen.flujoNetoInversion -= outPen;
      usd.flujoNetoInversion -= outUsd;
    } else if (canon === 'financiero_prestamo') {
      pen.flujoNetoFinanciacion -= outPen;
      usd.flujoNetoFinanciacion -= outUsd;
    } else if (canon === 'operativo_vehiculo' || canon === 'operativo_flota_general') {
      pen.pagosOperativos += outPen;
      usd.pagosOperativos += outUsd;
    } else {
      pen.otrosPagosEfectivos += outPen;
      usd.otrosPagosEfectivos += outUsd;
    }
  }

  for (const a of aportes) {
    const d = toDateOnlyString(a.fechaAporte);
    if (!d || d < opening) continue;
    if (d < period.desde || d > period.hasta) continue;
    const netPen = aportePen(a);
    const netUsd = aporteUsd(a);
    pen.flujoNetoFinanciacion += netPen;
    usd.flujoNetoFinanciacion += netUsd;
  }

  const finalize = (t: CashFlowTotals) => {
    t.variacionNeta =
      t.cobrosOperativos -
      t.pagosOperativos +
      t.cobrosExtraordinarios -
      t.otrosPagosEfectivos +
      (t.garantiasRecibidas - t.garantiasDevueltas) +
      t.flujoNetoInversion +
      t.flujoNetoFinanciacion;
    t.saldoFinalEsperado = t.openingBalance + t.variacionNeta;
    return t;
  };

  const transferWarning = detectTransferenciaInternaWarnings(ingresos, gastos, opening, period);
  const garMsg = garantiaPendienteClasificar
    ? 'Hay garantías en efectivo en el periodo (DEC-011): incrementan caja total pero no utilidad ni disponible libre hasta clasificar/devolver. No se reclasifica el histórico automáticamente.'
    : '';
  const messages = [garMsg, transferWarning.pairCount > 0 ? transferWarning.message : ''].filter(Boolean);
  const garantiasSummary: CashGarantiaSummary = {
    recibidasPen: pen.garantiasRecibidas,
    recibidasUsd: usd.garantiasRecibidas,
    devueltasPen: pen.garantiasDevueltas,
    devueltasUsd: usd.garantiasDevueltas,
    pendienteClasificar: garantiaPendienteClasificar,
    disponibleNoCertificado: garantiaPendienteClasificar,
    message: messages.join(' '),
  };

  return {
    pen: finalize(pen),
    usd: finalize(usd),
    duplicateWarnings: [
      detectDuplicateWarningsInPeriod(gastos, opening, period),
      transferWarning.pairCount > 0
        ? {
            rule: 'transferencia_interna_heuristica',
            groupCount: transferWarning.pairCount,
            rowsAffected: transferWarning.pairCount * 2,
            excessPen: 0,
            message: transferWarning.message,
          }
        : {
            rule: 'transferencia_interna_heuristica',
            groupCount: 0,
            rowsAffected: 0,
            excessPen: 0,
            message: transferWarning.message,
          },
    ],
    garantias: garantiasSummary,
    movementsBeforeOpeningExcluded: excludedBeforeOpening,
    configured: true,
    prestamoBridge,
  };
}

/** Efectivo sugerido libre tras garantías retenidas (no sustituye reservas declaradas en conciliación). */
export function suggestedDisponibleLibre(totals: CashFlowTotals): number {
  const retenido = Math.max(0, totals.garantiasRecibidas - totals.garantiasDevueltas);
  return totals.saldoFinalEsperado - retenido;
}

export function openingBalanceAtPeriodStart(
  settings: CashOpeningSettings,
  ingresos: readonly Ingreso[],
  gastos: readonly Gasto[],
  aportes: readonly AporteAccionista[],
  periodStart: string,
): { pen: number; usd: number } {
  if (periodStart <= settings.effectiveOpeningDate) {
    return { pen: settings.openingBalancePen, usd: settings.openingBalanceUsd };
  }
  const dayBefore = addDays(periodStart, -1);
  const stmt = computeCashFlowStatement({
    settings,
    ingresos,
    gastos,
    aportes,
    period: { desde: settings.effectiveOpeningDate, hasta: dayBefore },
  });
  return { pen: stmt.pen.saldoFinalEsperado, usd: stmt.usd.saldoFinalEsperado };
}

function addDays(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return todayStrFromDate(dt);
}

function todayStrFromDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveCashPeriod(
  mode: 'day' | 'month' | 'year' | 'custom',
  value: string,
): CashPeriod {
  if (mode === 'day') {
    const d = value || todayStr();
    return { desde: d, hasta: d };
  }
  if (mode === 'month') {
    const ym = /^\d{4}-\d{2}$/.test(value) ? value : todayStr().slice(0, 7);
    const [y, mo] = ym.split('-').map(Number);
    const last = new Date(y, mo, 0).getDate();
    return { desde: `${ym}-01`, hasta: `${ym}-${String(last).padStart(2, '0')}` };
  }
  if (mode === 'year') {
    const y = value?.slice(0, 4) || todayStr().slice(0, 4);
    return { desde: `${y}-01-01`, hasta: `${y}-12-31` };
  }
  const [desde, hasta] = value.split('|');
  return { desde: desde || todayStr(), hasta: hasta || todayStr() };
}
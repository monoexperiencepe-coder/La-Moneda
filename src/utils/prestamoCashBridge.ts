/**
 * Puente Préstamos ↔ ledger canónico (FINAL GATE).
 * Los tramos documentan deuda/capital; el efectivo solo cuenta si existe en ingresos/gastos
 * o vínculo confirmado. Nunca se inventan movimientos.
 */
import type { Gasto, Ingreso, Moneda, PrestamoFinancieroDetalle } from '../data/types';
import { toDateOnlyString } from './formatting';
import { buildTimelineFromDetalle } from './prestamoMovimientos';
import type { PrestamoMovimientoTipo } from './prestamoMovimientos';
import { ingresoMontoPEN } from './moneda';

export type PrestamoCashKind = 'desembolso' | 'devolucion_capital';

export type PrestamoCashMovement = {
  prestamoId: number;
  tramoId: number | null;
  fecha: string;
  kind: PrestamoCashKind;
  amount: number;
  currency: Moneda;
  eventoLabel: string;
};

export type PrestamoLedgerMatch = {
  movement: PrestamoCashMovement;
  ledger: 'ingreso' | 'gasto';
  ledgerId: string;
  matchRule: 'same_day_amount' | 'unique_candidate';
};

export type PrestamoCashBridgeResult = {
  movements: PrestamoCashMovement[];
  matched: PrestamoLedgerMatch[];
  unmatched: PrestamoCashMovement[];
  unmatchedDesembolsoPen: number;
  unmatchedDevolucionPen: number;
  unmatchedDesembolsoUsd: number;
  unmatchedDevolucionUsd: number;
  allMaterialCovered: boolean;
  ambiguousCount: number;
  message: string;
};

const CASH_IN_TIPOS: PrestamoMovimientoTipo[] = ['creacion', 'aumento_capital'];
const CASH_OUT_TIPOS: PrestamoMovimientoTipo[] = ['retiro_capital', 'amortizacion'];

export function extractPrestamoCashMovements(
  detalle: readonly PrestamoFinancieroDetalle[],
): PrestamoCashMovement[] {
  const out: PrestamoCashMovement[] = [];
  for (const { prestamo, tramos } of detalle) {
    if (prestamo.estado === 'cancelado') continue;
    const timeline = buildTimelineFromDetalle(prestamo, tramos);
    for (const e of timeline) {
      const delta = e.deltaCapital;
      if (delta == null || !Number.isFinite(delta) || Math.abs(delta) < 0.01) continue;
      const fecha = toDateOnlyString(e.fecha);
      if (!fecha) continue;
      if (CASH_IN_TIPOS.includes(e.tipo) && delta > 0) {
        out.push({
          prestamoId: prestamo.id,
          tramoId: e.tramoId ?? null,
          fecha,
          kind: 'desembolso',
          amount: delta,
          currency: e.monedaCapital,
          eventoLabel: e.tipo,
        });
      } else if (CASH_OUT_TIPOS.includes(e.tipo) && delta < 0) {
        out.push({
          prestamoId: prestamo.id,
          tramoId: e.tramoId ?? null,
          fecha,
          kind: 'devolucion_capital',
          amount: Math.abs(delta),
          currency: e.monedaCapital,
          eventoLabel: e.tipo,
        });
      }
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

function amountClose(a: number, b: number, tol = 0.02): boolean {
  return Math.abs(a - b) <= tol;
}

function datesClose(a: string, b: string, slackDays = 1): boolean {
  const da = toDateOnlyString(a);
  const db = toDateOnlyString(b);
  if (!da || !db) return false;
  if (da === db) return true;
  const [y1, m1, d1] = da.split('-').map(Number);
  const [y2, m2, d2] = db.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  const diff = Math.abs(t1 - t2) / 86400000;
  return diff <= slackDays;
}

function isFinancieroGasto(g: Gasto): boolean {
  const t = String(g.tipo_gasto ?? '').trim();
  return t === 'financiero' || t === 'financiero_prestamo';
}

function isGarantiaIngreso(i: Ingreso): boolean {
  return String(i.tipo ?? '').toUpperCase().includes('GARANT');
}

/** Solo movimientos de capital; intereses/renegociaciones sin delta no generan efectivo. */
function candidatesIngresoDesembolso(
  m: PrestamoCashMovement,
  ingresos: readonly Ingreso[],
  usedIngreso: ReadonlySet<string>,
): Ingreso[] {
  const out: Ingreso[] = [];
  for (const i of ingresos) {
    if (usedIngreso.has(i.id)) continue;
    if (isGarantiaIngreso(i)) continue;
    const cur = (i.moneda ?? 'PEN') as Moneda;
    if (cur !== m.currency) continue;
    const amt = cur === 'PEN' ? ingresoMontoPEN(i) : Number(i.monto);
    if (datesClose(i.fecha, m.fecha) && amountClose(amt, m.amount)) out.push(i);
  }
  return out;
}

function candidatesGastoDevolucion(
  m: PrestamoCashMovement,
  gastos: readonly Gasto[],
  usedGasto: ReadonlySet<string>,
): Gasto[] {
  const out: Gasto[] = [];
  for (const g of gastos) {
    if (usedGasto.has(g.id)) continue;
    const cur = (g.moneda ?? 'PEN') as Moneda;
    if (cur !== m.currency) continue;
    if (!isFinancieroGasto(g) && !String(g.motivo ?? '').toLowerCase().includes('prestamo')) continue;
    const amt = Math.abs(g.monto);
    if (datesClose(g.fecha, m.fecha) && amountClose(amt, m.amount)) out.push(g);
  }
  return out;
}

export function matchPrestamoMovementsToLedger(
  movements: readonly PrestamoCashMovement[],
  ingresos: readonly Ingreso[],
  gastos: readonly Gasto[],
  period?: { desde: string; hasta: string },
): PrestamoCashBridgeResult {
  const matched: PrestamoLedgerMatch[] = [];
  const unmatched: PrestamoCashMovement[] = [];
  const ambiguous: PrestamoCashMovement[] = [];
  const usedIngreso = new Set<string>();
  const usedGasto = new Set<string>();

  const scoped = period
    ? movements.filter((m) => m.fecha >= period.desde && m.fecha <= period.hasta)
    : [...movements];

  for (const m of scoped) {
    let hit: PrestamoLedgerMatch | null = null;
    if (m.kind === 'desembolso') {
      const candidates = candidatesIngresoDesembolso(m, ingresos, usedIngreso);
      if (candidates.length > 1) {
        ambiguous.push(m);
        continue;
      }
      if (candidates.length === 1) {
        const i = candidates[0];
        hit = { movement: m, ledger: 'ingreso', ledgerId: i.id, matchRule: 'unique_candidate' };
        usedIngreso.add(i.id);
      }
    } else {
      const candidates = candidatesGastoDevolucion(m, gastos, usedGasto);
      if (candidates.length > 1) {
        ambiguous.push(m);
        continue;
      }
      if (candidates.length === 1) {
        const g = candidates[0];
        hit = { movement: m, ledger: 'gasto', ledgerId: g.id, matchRule: 'unique_candidate' };
        usedGasto.add(g.id);
      }
    }
    if (hit) matched.push(hit);
    else if (!ambiguous.includes(m)) unmatched.push(m);
  }

  let unmatchedDesembolsoPen = 0;
  let unmatchedDevolucionPen = 0;
  let unmatchedDesembolsoUsd = 0;
  let unmatchedDevolucionUsd = 0;
  for (const u of unmatched) {
    if (u.currency === 'USD') {
      if (u.kind === 'desembolso') unmatchedDesembolsoUsd += u.amount;
      else unmatchedDevolucionUsd += u.amount;
    } else {
      if (u.kind === 'desembolso') unmatchedDesembolsoPen += u.amount;
      else unmatchedDevolucionPen += u.amount;
    }
  }

  const ambiguousInPeriod = ambiguous.length;
  const allMaterialCovered =
    scoped.length === 0
      ? true
      : unmatched.length === 0 && ambiguousInPeriod === 0 && matched.length === scoped.length;

  let message = 'Sin movimientos de capital de préstamos en el alcance.';
  if (scoped.length > 0 && allMaterialCovered) {
    message =
      'Movimientos de capital en préstamos con cobertura inequívoca en ingresos/gastos (sin doble conteo en caja).';
  } else if (ambiguousInPeriod > 0) {
    message = `${ambiguousInPeriod} movimiento(s) con coincidencias ambiguas (misma fecha/monto); no se certifica vínculo automático.`;
  } else if (unmatched.length > 0) {
    message = `${unmatched.length} movimiento(s) de capital sin par en ingresos/gastos; caja no certificada hasta registrar con fecha/monto únicos.`;
  }

  return {
    movements: [...movements],
    matched,
    unmatched,
    unmatchedDesembolsoPen,
    unmatchedDevolucionPen,
    unmatchedDesembolsoUsd,
    unmatchedDevolucionUsd,
    allMaterialCovered,
    ambiguousCount: ambiguousInPeriod,
    message,
  };
}

export function buildPrestamoCashBridge(
  detalle: readonly PrestamoFinancieroDetalle[],
  ingresos: readonly Ingreso[],
  gastos: readonly Gasto[],
  period: { desde: string; hasta: string },
): PrestamoCashBridgeResult {
  const movements = extractPrestamoCashMovements(detalle);
  return matchPrestamoMovementsToLedger(movements, ingresos, gastos, period);
}
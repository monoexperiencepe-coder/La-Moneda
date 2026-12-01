import type { Moneda, PrestamoFinancieroDetalle } from '../data/types';
import { calcularPrestamoFinancieroInfo } from './prestamosFinancierosCalc';
import { buildTimelineFromDetalle, type PrestamoMovimientoTipo } from './prestamoMovimientos';

export type TotalesPorMoneda = { pen: number; usd: number };

export type PrestamosResumenFiltrado = {
  /** Préstamos encontrados en el conjunto filtrado (todos los estados visibles). */
  cantidad: number;
  /** Solo préstamos `activo`; moneda de capital. */
  capitalPendiente: TotalesPorMoneda;
  /** Solo préstamos `activo`; moneda de pago (cuotas mensuales de interés). */
  cuotasMensuales: TotalesPorMoneda;
  /** Intereses pagados estimados (historial vía tramos/calendario); todos los estados del filtro. */
  historicoIntereses: TotalesPorMoneda;
  /** Devoluciones de capital registradas en tramos; todos los estados del filtro. */
  historicoCapitalDevuelto: TotalesPorMoneda;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function addMontoPorMoneda(bucket: TotalesPorMoneda, moneda: Moneda, monto: number): void {
  if (!Number.isFinite(monto) || monto === 0) return;
  if (moneda === 'USD') bucket.usd = round2(bucket.usd + monto);
  else bucket.pen = round2(bucket.pen + monto);
}

const TIPOS_DEVOLUCION_CAPITAL: PrestamoMovimientoTipo[] = ['retiro_capital', 'amortizacion'];

function sumDevolucionesCapitalRow(row: PrestamoFinancieroDetalle): TotalesPorMoneda {
  const out: TotalesPorMoneda = { pen: 0, usd: 0 };
  const timeline = buildTimelineFromDetalle(row.prestamo, row.tramos);
  for (const e of timeline) {
    if (!TIPOS_DEVOLUCION_CAPITAL.includes(e.tipo)) continue;
    if (e.capitalAnterior == null || e.capitalNuevo == null) continue;
    const devuelto = round2(e.capitalAnterior - e.capitalNuevo);
    if (devuelto <= 0) continue;
    addMontoPorMoneda(out, e.monedaCapital, devuelto);
  }
  return out;
}

function mergeTotales(a: TotalesPorMoneda, b: TotalesPorMoneda): TotalesPorMoneda {
  return {
    pen: round2(a.pen + b.pen),
    usd: round2(a.usd + b.usd),
  };
}

/**
 * Agrega totales del conjunto filtrado (sin paginación: toda la lista filtrada).
 * Las cuotas ordinarias son interés; no amortizan capital.
 */
export function calcularPrestamosResumenFiltrado(
  filas: PrestamoFinancieroDetalle[],
): PrestamosResumenFiltrado {
  const capitalPendiente: TotalesPorMoneda = { pen: 0, usd: 0 };
  const cuotasMensuales: TotalesPorMoneda = { pen: 0, usd: 0 };
  const historicoIntereses: TotalesPorMoneda = { pen: 0, usd: 0 };
  let historicoCapitalDevuelto: TotalesPorMoneda = { pen: 0, usd: 0 };

  for (const row of filas) {
    const { prestamo: p, tramos } = row;
    const calc = calcularPrestamoFinancieroInfo(p, tramos);
    addMontoPorMoneda(historicoIntereses, p.monedaPago, calc.totalInteresPagadoEstimado);
    historicoCapitalDevuelto = mergeTotales(historicoCapitalDevuelto, sumDevolucionesCapitalRow(row));

    if (p.estado !== 'activo') continue;
    addMontoPorMoneda(capitalPendiente, p.monedaCapital, p.capitalActualEstimado);
    addMontoPorMoneda(cuotasMensuales, p.monedaPago, p.interesMensualActual);
  }

  return {
    cantidad: filas.length,
    capitalPendiente,
    cuotasMensuales,
    historicoIntereses,
    historicoCapitalDevuelto,
  };
}
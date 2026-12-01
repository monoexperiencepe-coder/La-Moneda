import type { Moneda, PrestamoFinancieroDetalle } from '../data/types';
import { calcularPrestamoFinancieroInfo } from './prestamosFinancierosCalc';

export type TotalesPorMoneda = { pen: number; usd: number };

export type PrestamosHistorialColumnTotals = {
  count: number;
  capitalOriginal: TotalesPorMoneda;
  capitalActual: TotalesPorMoneda;
  cuotaMensual: TotalesPorMoneda;
  totalPagadoEst: TotalesPorMoneda;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function emptyBucket(): TotalesPorMoneda {
  return { pen: 0, usd: 0 };
}

function addMonto(bucket: TotalesPorMoneda, moneda: Moneda, monto: number): void {
  if (!Number.isFinite(monto)) return;
  if (moneda === 'USD') bucket.usd = round2(bucket.usd + monto);
  else bucket.pen = round2(bucket.pen + monto);
}

/** Suma las mismas magnitudes que muestra cada fila de `PrestamosRegistroTable` (conjunto filtrado completo). */
export function sumPrestamosHistorialColumnTotals(
  rows: PrestamoFinancieroDetalle[],
): PrestamosHistorialColumnTotals {
  const totals: PrestamosHistorialColumnTotals = {
    count: rows.length,
    capitalOriginal: emptyBucket(),
    capitalActual: emptyBucket(),
    cuotaMensual: emptyBucket(),
    totalPagadoEst: emptyBucket(),
  };

  for (const { prestamo: p, tramos } of rows) {
    const calc = calcularPrestamoFinancieroInfo(p, tramos);
    addMonto(totals.capitalOriginal, p.monedaCapital, p.montoOriginal);
    addMonto(totals.capitalActual, p.monedaCapital, calc.capitalActualEstimado);
    addMonto(totals.cuotaMensual, p.monedaPago, p.interesMensualActual);
    addMonto(totals.totalPagadoEst, p.monedaPago, calc.totalInteresPagadoEstimado);
  }

  return totals;
}
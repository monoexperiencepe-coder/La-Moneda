/**
 * Agregación de gastos inversion_compra (Inversión con utilidad).
 * Sin mezclar con inversiones_generales_vehiculo.
 */
import type { Gasto } from '../data/types';
import { toDateOnlyString } from './formatting';

function canonicalInversionTipo(raw: string | null | undefined, hasVehicle: boolean): string {
  const t = (raw ?? '').trim();
  if (t === 'inversion') return 'inversion_compra';
  if (!t) return hasVehicle ? 'operativo_vehiculo' : 'gastos_globales';
  return t;
}

export function sumInversionCompraGastos(
  gastos: readonly Gasto[],
  opts?: { since?: string; until?: string },
): { pen: number; usd: number; count: number } {
  let pen = 0;
  let usd = 0;
  let count = 0;
  for (const g of gastos) {
    if (canonicalInversionTipo(g.tipo_gasto, g.vehicleId != null) !== 'inversion_compra') continue;
    const d = toDateOnlyString(g.fecha);
    if (opts?.since && (!d || d < opts.since)) continue;
    if (opts?.until && (!d || d > opts.until)) continue;
    const m = Math.abs(g.monto);
    if ((g.moneda ?? 'PEN') === 'USD') usd += m;
    else pen += m;
    count += 1;
  }
  return { pen, usd, count };
}
/**
 * XIRR / XNPV sin dependencias externas (B05).
 * Convención: amount > 0 entrada de caja al evaluador del flujo; amount < 0 salida.
 */

export type DatedCashFlow = {
  date: string;
  amount: number;
  label?: string;
};

export type XirrFailReason =
  | 'no_flows'
  | 'invalid_amount'
  | 'no_sign_change'
  | 'non_convergence'
  | 'multiple_candidate_rates'
  | 'out_of_bounds';

export type XirrResult =
  | { ok: true; rate: number; iterations: number; xnpvAtRate: number }
  | { ok: false; reason: XirrFailReason; detail: string };

const MS_PER_DAY = 86_400_000;
const DAYS_PER_YEAR = 365;

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function yearFraction(later: Date, base: Date): number {
  return (later.getTime() - base.getTime()) / (MS_PER_DAY * DAYS_PER_YEAR);
}

export function sortCashFlows(flows: readonly DatedCashFlow[]): DatedCashFlow[] {
  return [...flows].sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
}

export function xnpv(rate: number, flows: readonly DatedCashFlow[]): number {
  if (!flows.length) return 0;
  if (!Number.isFinite(rate) || rate <= -1) return Number.NaN;
  const sorted = sortCashFlows(flows);
  const t0 = parseYmd(sorted[0].date);
  let sum = 0;
  for (const f of sorted) {
    if (!Number.isFinite(f.amount)) return Number.NaN;
    const t = yearFraction(parseYmd(f.date), t0);
    sum += f.amount / (1 + rate) ** t;
  }
  return sum;
}

function hasSignChange(flows: readonly DatedCashFlow[]): boolean {
  let hasPos = false;
  let hasNeg = false;
  for (const f of flows) {
    if (f.amount > 1e-9) hasPos = true;
    if (f.amount < -1e-9) hasNeg = true;
  }
  return hasPos && hasNeg;
}

function countRateSignChanges(flows: readonly DatedCashFlow[]): number {
  const rates = [-0.9, -0.5, -0.2, 0, 0.05, 0.1, 0.25, 0.5, 1, 2, 5];
  let flips = 0;
  let prevSign = 0;
  for (const r of rates) {
    const v = xnpv(r, flows);
    if (!Number.isFinite(v) || Math.abs(v) < 1e-7) continue;
    const sign = v > 0 ? 1 : -1;
    if (prevSign !== 0 && sign !== prevSign) flips += 1;
    prevSign = sign;
  }
  return flips;
}

const DEFAULT_LOW = -0.999;
const DEFAULT_HIGH = 10;
const TOLERANCE = 1e-7;
const MAX_ITER = 128;

/**
 * Resuelve XNPV(r)=0 por bisección; falla si no hay cambio de signo en el rango.
 */
export function computeXirr(
  flows: readonly DatedCashFlow[],
  opts?: { low?: number; high?: number; tolerance?: number },
): XirrResult {
  const sorted = sortCashFlows(flows);
  if (!sorted.length) {
    return { ok: false, reason: 'no_flows', detail: 'Sin flujos con fecha.' };
  }
  for (const f of sorted) {
    if (!Number.isFinite(f.amount)) {
      return { ok: false, reason: 'invalid_amount', detail: `Importe inválido en ${f.date}.` };
    }
  }
  if (!hasSignChange(sorted)) {
    return { ok: false, reason: 'no_sign_change', detail: 'Se requiere al menos un flujo positivo y uno negativo.' };
  }

  const low = opts?.low ?? DEFAULT_LOW;
  const high = opts?.high ?? DEFAULT_HIGH;
  const tol = opts?.tolerance ?? TOLERANCE;

  const npvLow = xnpv(low, sorted);
  const npvHigh = xnpv(high, sorted);
  if (!Number.isFinite(npvLow) || !Number.isFinite(npvHigh)) {
    return { ok: false, reason: 'out_of_bounds', detail: 'NPV no finito en extremos del rango.' };
  }
  if (npvLow * npvHigh > 0) {
    const flips = countRateSignChanges(sorted);
    if (flips > 1) {
      return {
        ok: false,
        reason: 'multiple_candidate_rates',
        detail: 'Posibles múltiples raíces; no se certifica una TIR única.',
      };
    }
    return {
      ok: false,
      reason: 'no_sign_change',
      detail: 'NPV no cambia de signo entre límites; sin solución verificable.',
    };
  }

  let lo = low;
  let hi = high;
  let mid = (lo + hi) / 2;
  let iter = 0;
  for (; iter < MAX_ITER; iter += 1) {
    mid = (lo + hi) / 2;
    const npvMid = xnpv(mid, sorted);
    if (!Number.isFinite(npvMid)) {
      return { ok: false, reason: 'non_convergence', detail: 'NPV dejó de ser finito durante la bisección.' };
    }
    if (Math.abs(npvMid) < tol) {
      return { ok: true, rate: mid, iterations: iter + 1, xnpvAtRate: npvMid };
    }
    if (npvLow * npvMid <= 0) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  const finalNpv = xnpv(mid, sorted);
  if (Math.abs(finalNpv) < tol * 100) {
    return { ok: true, rate: mid, iterations: iter, xnpvAtRate: finalNpv };
  }
  return {
    ok: false,
    reason: 'non_convergence',
    detail: `Sin convergencia en ${MAX_ITER} iteraciones (NPV residual ${finalNpv.toFixed(6)}).`,
  };
}

export function formatRatePct(rate: number, digits = 2): string {
  if (!Number.isFinite(rate)) return '—';
  return `${(rate * 100).toFixed(digits)}%`;
}
import type { CashFlowStatement } from './cashFlowEngine';

export type CashReliabilityBlocker = {
  id: string;
  message: string;
  impactsCertification: boolean;
};

/** Bloqueos CP-004A aplicables al saldo certificado (B06). */
export function assessCashReliability(opts: {
  statement: CashFlowStatement | null;
  prestamoSoloModulo: boolean;
  openingConfigured: boolean;
  latestReconPen: boolean;
  prestamoBridgeUnmatchedPen?: number;
  prestamoBridgeUnmatchedUsd?: number;
  prestamoBridgeAmbiguous?: number;
}): CashReliabilityBlocker[] {
  const blockers: CashReliabilityBlocker[] = [];
  if (!opts.openingConfigured) {
    blockers.push({
      id: 'sin_apertura',
      message: 'Sin apertura de caja configurada (DEC-008).',
      impactsCertification: true,
    });
  }
  if ((opts.prestamoBridgeAmbiguous ?? 0) > 0) {
    blockers.push({
      id: 'prestamo_match_ambiguo',
      message: 'Hay préstamos con más de un ingreso/gasto candidato; aclare el registro contable.',
      impactsCertification: true,
    });
  }
  if ((opts.prestamoBridgeUnmatchedPen ?? 0) > 0.01) {
    blockers.push({
      id: 'prestamo_capital_sin_ledger_pen',
      message: `Desembolsos/devoluciones de préstamos sin par en ingresos/gastos (≈ S/ ${(opts.prestamoBridgeUnmatchedPen ?? 0).toFixed(2)} en periodo).`,
      impactsCertification: true,
    });
  }
  if ((opts.prestamoBridgeUnmatchedUsd ?? 0) > 0.01) {
    blockers.push({
      id: 'prestamo_capital_sin_ledger_usd',
      message: `Capital de préstamos USD sin par en ledger (≈ $ ${(opts.prestamoBridgeUnmatchedUsd ?? 0).toFixed(2)}).`,
      impactsCertification: true,
    });
  }
  if (
    (opts.prestamoBridgeUnmatchedPen ?? 0) <= 0.01 &&
    (opts.prestamoBridgeUnmatchedUsd ?? 0) <= 0.01 &&
    opts.prestamoSoloModulo
  ) {
    blockers.push({
      id: 'prestamo_modulo_sin_ledger',
      message: 'Hay préstamos vigentes; verifique desembolsos en ingresos y devoluciones en gastos financieros.',
      impactsCertification: false,
    });
  }
  const st = opts.statement;
  if (st?.duplicateWarnings.some((w) => w.groupCount > 0)) {
    blockers.push({
      id: 'duplicados_periodo',
      message: 'Posibles duplicados en el periodo de caja (DEC-010).',
      impactsCertification: true,
    });
  }
  if (st?.garantias.pendienteClasificar) {
    blockers.push({
      id: 'garantia_pendiente',
      message: 'Garantías sin clasificación definitiva (DEC-011).',
      impactsCertification: true,
    });
  }
  if (!opts.latestReconPen) {
    blockers.push({
      id: 'sin_conciliacion',
      message: 'Sin cierre de conciliación PEN reciente.',
      impactsCertification: false,
    });
  }
  return blockers;
}

export function saldoCertificado(
  blockers: CashReliabilityBlocker[],
): 'CERTIFIED' | 'CONDITIONAL' | 'BLOCKED' {
  if (blockers.some((b) => b.impactsCertification)) return 'BLOCKED';
  if (blockers.length > 0) return 'CONDITIONAL';
  return 'CERTIFIED';
}
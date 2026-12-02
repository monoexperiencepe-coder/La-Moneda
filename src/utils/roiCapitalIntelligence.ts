/**
 * ROI / inteligencia de capital empresarial (B05).
 * Fuentes: ingresos, gastos, aportes_accionistas; valor terminal opcional (manual).
 * No usa devengos ni totales estimados del módulo Préstamos.
 */
import type { AporteAccionista, Gasto, Ingreso } from '../data/types';
import { TIPO_INGRESO_EXTRAORDINARIO } from '../data/ingresoAlcanceCatalog';
import { ingresoMontoPEN } from './moneda';
import { toDateOnlyString } from './formatting';
import { aporteMontoNeto, APORTE_TIPO_RETIRO } from '../services/aportesAccionistasService';
import { isGarantiaDevolucionGasto } from './cashFlowEngine';
import { computeXirr, type DatedCashFlow, type XirrResult } from './xirrEngine';
import type { InversionHistoricaCanonica } from './vehicleInversionDisplay';

export type IndicatorStatus =
  | 'AVAILABLE'
  | 'ESTIMATED'
  | 'CONDITIONAL'
  | 'INSUFFICIENT_DATA'
  | 'NOT_CALCULABLE';

export type MetricResult<T = number> = {
  status: IndicatorStatus;
  value: T | null;
  currency: 'PEN' | 'USD';
  formula: string;
  meaning: string;
  reason: string | null;
};

export type TerminalValuationInput = {
  valuationDate: string;
  amount: number;
  currency: 'PEN' | 'USD';
  kind: 'declared' | 'registered' | 'estimated';
  notes?: string | null;
};

export type RoiCapitalSnapshot = {
  currency: 'PEN' | 'USD';
  capitalExternoAportado: MetricResult;
  /** Cuadro `inversiones_generales_vehiculo` (capital histórico flota). */
  inversionesGeneralesHistoricas: MetricResult;
  /** Gastos `inversion_compra` (Inversión con utilidad); no certifica origen del fondo. */
  inversionConUtilidad: MetricResult;
  /** @deprecated use inversionesGeneralesHistoricas */
  inversionNegocioAcumulada: MetricResult;
  /** @deprecated use inversionConUtilidad */
  reinversionAcumulada: MetricResult;
  financiamientoPendienteNota: MetricResult<null>;
  retirosDistribuciones: MetricResult;
  resultadoOperativoAcumulado: MetricResult;
  roiSobreCapitalAportado: MetricResult;
  roiSobreCapitalInvertido: MetricResult;
  tirNegocio: MetricResult & { xirr: XirrResult | null };
  tirPropietario: MetricResult & { xirr: XirrResult | null };
  valoracionCorte: MetricResult;
  paybackMeses: MetricResult;
  dataQuality: {
    duplicatePENWarning: boolean;
    garantiaPendiente: boolean;
    prestamoSoloModulo: boolean;
  };
};

function canonicalTipoGasto(raw: string | null | undefined, hasVehicle: boolean): string {
  const t = (raw ?? '').trim();
  if (!t) return hasVehicle ? 'operativo_vehiculo' : 'gastos_globales';
  if (t === 'financiero') return 'financiero_prestamo';
  if (t === 'inversion') return 'inversion_compra';
  if (t === 'operativo_flota_global') return 'gastos_globales';
  return t;
}

function isExtraordinario(i: Ingreso): boolean {
  const t = String(i.tipo ?? '').trim().toUpperCase();
  return t === TIPO_INGRESO_EXTRAORDINARIO || t === 'EXTRAORDINARIO' || Boolean(i.esExtraordinario);
}

function isGarantiaIngreso(i: Ingreso): boolean {
  return String(i.tipo ?? '').toUpperCase().includes('GARANT');
}

function ymKey(fecha: string): string {
  return toDateOnlyString(fecha).slice(0, 7);
}

function aporteInCurrency(a: AporteAccionista, currency: 'PEN' | 'USD'): number {
  if (a.moneda !== currency) return 0;
  return aporteMontoNeto(a);
}

export function buildBusinessUnleveredFlows(
  ingresos: readonly Ingreso[],
  gastos: readonly Gasto[],
  currency: 'PEN' | 'USD',
  since: string,
  until: string,
): DatedCashFlow[] {
  const flows: DatedCashFlow[] = [];
  const monthlyOps = new Map<string, number>();

  for (const g of gastos) {
    const d = toDateOnlyString(g.fecha);
    if (!d || d < since || d > until) continue;
    if (isGarantiaDevolucionGasto(g)) continue;
    const out =
      currency === 'USD'
        ? (g.moneda ?? 'PEN') === 'USD'
          ? Math.abs(g.monto)
          : 0
        : (g.moneda ?? 'PEN') === 'PEN'
          ? Math.abs(g.monto)
          : 0;
    const canon = canonicalTipoGasto(g.tipo_gasto, g.vehicleId != null);
    if (canon === 'inversion_compra') {
      flows.push({ date: d, amount: -out, label: 'inversion' });
    } else if (canon === 'financiero_prestamo') {
      continue;
    } else if (canon === 'operativo_vehiculo' || canon === 'operativo_flota_general') {
      const k = ymKey(d);
      monthlyOps.set(k, (monthlyOps.get(k) ?? 0) - out);
    } else if (!isGarantiaDevolucionGasto(g)) {
      const k = ymKey(d);
      monthlyOps.set(k, (monthlyOps.get(k) ?? 0) - out);
    }
  }

  for (const i of ingresos) {
    const d = toDateOnlyString(i.fecha);
    if (!d || d < since || d > until) continue;
    if (isGarantiaIngreso(i)) continue;
    const amt =
      currency === 'USD'
        ? (i.moneda ?? 'PEN') === 'USD'
          ? Number(i.monto)
          : 0
        : (i.moneda ?? 'PEN') === 'PEN'
          ? ingresoMontoPEN(i)
          : 0;
    if (isExtraordinario(i)) {
      flows.push({ date: d, amount: amt, label: 'extraordinario' });
    } else {
      const k = ymKey(d);
      monthlyOps.set(k, (monthlyOps.get(k) ?? 0) + amt);
    }
  }

  for (const [ym, net] of monthlyOps) {
    if (Math.abs(net) < 1e-9) continue;
    flows.push({ date: `${ym}-28`, amount: net, label: 'operativo_mes' });
  }

  return flows.sort((a, b) => a.date.localeCompare(b.date));
}

export function buildOwnerEquityFlows(
  aportes: readonly AporteAccionista[],
  currency: 'PEN' | 'USD',
  since: string,
  until: string,
  terminal?: TerminalValuationInput | null,
): DatedCashFlow[] {
  const flows: DatedCashFlow[] = [];
  for (const a of aportes) {
    const d = toDateOnlyString(a.fechaAporte);
    if (!d || d < since || d > until) continue;
    const businessNet = aporteInCurrency(a, currency);
    if (Math.abs(businessNet) < 1e-9) continue;
    flows.push({
      date: d,
      amount: -businessNet,
      label: String(a.tipo ?? '').trim() === APORTE_TIPO_RETIRO ? 'retiro' : 'aporte',
    });
  }
  if (terminal && terminal.currency === currency && terminal.amount > 0) {
    const vd = toDateOnlyString(terminal.valuationDate);
    if (vd && vd >= since && vd <= until) {
      flows.push({
        date: vd,
        amount: terminal.amount,
        label: `terminal_${terminal.kind}`,
      });
    }
  }
  return flows;
}

function metric(
  status: IndicatorStatus,
  value: number | null,
  currency: 'PEN' | 'USD',
  formula: string,
  meaning: string,
  reason: string | null,
): MetricResult {
  return { status, value, currency, formula, meaning, reason };
}

function tirMetric(
  label: string,
  xirr: XirrResult | null,
  currency: 'PEN' | 'USD',
  formula: string,
  meaning: string,
  insufficientReason: string | null,
): MetricResult & { xirr: XirrResult | null } {
  if (!xirr) {
    return {
      status: 'INSUFFICIENT_DATA',
      value: null,
      currency,
      formula,
      meaning,
      reason: insufficientReason,
      xirr: null,
    };
  }
  if (xirr.ok) {
    return {
      status: 'AVAILABLE',
      value: xirr.rate,
      currency,
      formula,
      meaning,
      reason: null,
      xirr,
    };
  }
  return {
    status: 'NOT_CALCULABLE',
    value: null,
    currency,
    formula,
    meaning,
    reason: xirr.detail,
    xirr,
  };
}

export function computeRoiCapitalSnapshot(opts: {
  ingresos: readonly Ingreso[];
  gastos: readonly Gasto[];
  aportes: readonly AporteAccionista[];
  currency: 'PEN' | 'USD';
  since: string;
  until: string;
  terminal?: TerminalValuationInput | null;
  prestamoSoloModuloHint?: boolean;
  reliabilityDowngrade?: boolean;
  /** Misma agregación que Finanzas → Inversiones → Cuadro general (`sumInversionGeneralesByMoneda`). */
  inversionHistoricaCanonica?: InversionHistoricaCanonica | null;
  /** Totales históricos inversion_compra (p. ej. resolveInversionCompraKpi / RPC). */
  inversionCompraHistorica?: { pen: number; usd: number; count: number } | null;
}): RoiCapitalSnapshot {
  const {
    ingresos,
    gastos,
    aportes,
    currency,
    since,
    until,
    terminal,
    prestamoSoloModuloHint,
    reliabilityDowngrade,
    inversionHistoricaCanonica,
    inversionCompraHistorica,
  } = opts;

  let capitalAportado = 0;
  let retiros = 0;
  for (const a of aportes) {
    const d = toDateOnlyString(a.fechaAporte);
    if (!d || d < since || d > until) continue;
    const net = aporteInCurrency(a, currency);
    if (net > 0) capitalAportado += net;
    if (net < 0) retiros += Math.abs(net);
  }

  let capexDesembolsadoAcum = 0;
  let opAcum = 0;
  for (const g of gastos) {
    const d = toDateOnlyString(g.fecha);
    if (!d || d < since || d > until) continue;
    const out =
      currency === 'USD'
        ? (g.moneda ?? 'PEN') === 'USD'
          ? Math.abs(g.monto)
          : 0
        : (g.moneda ?? 'PEN') === 'PEN'
          ? Math.abs(g.monto)
          : 0;
    if (canonicalTipoGasto(g.tipo_gasto, g.vehicleId != null) === 'inversion_compra') {
      capexDesembolsadoAcum += out;
    }
  }

  let inversionHistValue: number | null = null;
  let inversionHistStatus: IndicatorStatus = 'INSUFFICIENT_DATA';
  let inversionHistReason: string | null = null;
  const inversionHistFormula = 'Σ monto_total · inversiones_generales_vehiculo (Cuadro Inversiones generales)';
  const inversionHistMeaning =
    'Capital histórico invertido en la flota según el cuadro que el propietario ya usa en Finanzas → Inversiones.';

  if (inversionHistoricaCanonica) {
    const direct = currency === 'USD' ? inversionHistoricaCanonica.usdSum : inversionHistoricaCanonica.penSum;
    if (direct > 0) {
      inversionHistValue = direct;
      inversionHistStatus = 'AVAILABLE';
    } else if (currency === 'PEN' && inversionHistoricaCanonica.usdSum > 0) {
      inversionHistStatus = 'CONDITIONAL';
      inversionHistReason =
        'El cuadro general consolida la inversión histórica principalmente en USD; consulte Finanzas → Inversiones generales.';
    } else if (currency === 'USD' && inversionHistoricaCanonica.penSum > 0) {
      inversionHistStatus = 'CONDITIONAL';
      inversionHistReason = 'Hay montos PEN en el cuadro; el total USD puede no reflejar toda la historia en esta moneda.';
    }
    if (
      capexDesembolsadoAcum > 0 &&
      (inversionHistValue == null || Math.abs((inversionHistValue ?? 0) - capexDesembolsadoAcum) > 1)
    ) {
      inversionHistReason = [
        inversionHistReason,
        `Desembolsos CAPEX (gastos inversion_compra en el periodo: ${capexDesembolsadoAcum.toFixed(2)} ${currency}) no sustituyen el capital histórico del cuadro.`,
      ]
        .filter(Boolean)
        .join(' ');
    }
  }

  let utilidadValue: number | null = null;
  let utilidadStatus: IndicatorStatus = 'INSUFFICIENT_DATA';
  let utilidadReason: string | null =
    'Suma de movimientos en categoría Inversión con utilidad; el sistema no certifica el origen del fondo por adquisición.';
  if (inversionCompraHistorica) {
    const direct =
      currency === 'USD' ? inversionCompraHistorica.usd : inversionCompraHistorica.pen;
    if (direct > 0) {
      utilidadValue = direct;
      utilidadStatus = 'CONDITIONAL';
    } else if (currency === 'PEN' && inversionCompraHistorica.pen <= 0) {
      utilidadStatus = 'INSUFFICIENT_DATA';
    }
  } else if (capexDesembolsadoAcum > 0) {
    utilidadValue = capexDesembolsadoAcum;
    utilidadStatus = 'CONDITIONAL';
    utilidadReason =
      'Desembolsos inversion_compra en el rango de fechas seleccionado (no histórico global).';
  }

  const businessFlows = buildBusinessUnleveredFlows(ingresos, gastos, currency, since, until);
  for (const f of businessFlows) {
    if (f.label === 'operativo_mes' || f.label === 'extraordinario') opAcum += f.amount;
  }

  const ownerFlows = buildOwnerEquityFlows(aportes, currency, since, until, terminal);
  const ownerXirr = ownerFlows.length >= 2 ? computeXirr(ownerFlows) : null;

  const businessForTir = [...businessFlows];
  if (terminal && terminal.currency === currency && terminal.amount > 0) {
    businessForTir.push({
      date: terminal.valuationDate,
      amount: terminal.amount,
      label: 'terminal_negocio',
    });
  }
  const businessXirr = businessForTir.length >= 2 ? computeXirr(businessForTir) : null;

  const terminalAmount = terminal?.currency === currency ? terminal.amount : null;
  const gananciaSimple =
    capitalAportado > 0 && terminalAmount != null
      ? terminalAmount + retiros - capitalAportado
      : opAcum + retiros - capitalAportado;

  const roiCapAportado =
    capitalAportado > 1e-6
      ? gananciaSimple / capitalAportado
      : null;

  const roiCapInvertido =
    capexDesembolsadoAcum > 1e-6 ? opAcum / capexDesembolsadoAcum : null;

  const garantiaPendiente = ingresos.some(
    (i) => isGarantiaIngreso(i) && toDateOnlyString(i.fecha) >= since && toDateOnlyString(i.fecha) <= until,
  );

  const valuationStatus: IndicatorStatus = !terminal
    ? 'INSUFFICIENT_DATA'
    : terminal.kind === 'declared'
      ? 'CONDITIONAL'
      : terminal.kind === 'estimated'
        ? 'ESTIMATED'
        : 'AVAILABLE';

  const payback =
    capitalAportado > 0 && opAcum > 0
      ? Math.ceil((capitalAportado / (opAcum / Math.max(1, monthsBetween(since, until)))) * 1)
      : null;

  const downgradeTir = <T extends MetricResult & { xirr?: unknown }>(m: T): T => {
    if (!reliabilityDowngrade || m.status !== 'AVAILABLE') return m;
    return {
      ...m,
      status: 'CONDITIONAL',
      reason: m.reason ?? 'Confiabilidad de caja/datos condicional (B06).',
    };
  };

  const snap: RoiCapitalSnapshot = {
    currency,
    capitalExternoAportado: metric(
      capitalAportado > 0 ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      capitalAportado || null,
      currency,
      'Σ aportes externos (excl. reinversión contable)',
      'Capital que entró por aportes de accionistas en el periodo.',
      capitalAportado > 0 ? null : 'Sin aportes externos en el rango.',
    ),
    inversionesGeneralesHistoricas: metric(
      inversionHistStatus,
      inversionHistValue,
      currency,
      inversionHistoricaCanonica ? inversionHistFormula : 'Sin cuadro cargado',
      inversionHistoricaCanonica
        ? inversionHistMeaning
        : 'Costo histórico de flota en inversiones_generales_vehiculo.',
      inversionHistReason ?? (inversionHistValue != null ? null : 'Sin capital histórico en el cuadro.'),
    ),
    inversionConUtilidad: metric(
      utilidadStatus,
      utilidadValue,
      currency,
      inversionCompraHistorica
        ? 'Σ gastos inversion_compra (histórico; KPI/RPC o memoria)'
        : 'Σ desembolsos inversion_compra en rango',
      'Inversión con utilidad: movimientos registrados bajo esa categoría (compras/activos).',
      utilidadReason,
    ),
    inversionNegocioAcumulada: metric(
      inversionHistStatus,
      inversionHistValue,
      currency,
      inversionHistoricaCanonica ? inversionHistFormula : 'Σ gastos inversion_compra (fallback)',
      inversionHistoricaCanonica ? inversionHistMeaning : 'Efectivo desembolsado en compras de activo/inversión.',
      inversionHistReason ?? (inversionHistValue != null ? null : 'Sin capital histórico en el cuadro.'),
    ),
    reinversionAcumulada: metric(
      utilidadStatus,
      utilidadValue,
      currency,
      'Σ gastos inversion_compra',
      'Inversión con utilidad (alias).',
      utilidadReason,
    ),
    financiamientoPendienteNota: {
      status: prestamoSoloModuloHint ? 'CONDITIONAL' : 'INSUFFICIENT_DATA',
      value: null,
      currency,
      formula: '—',
      meaning: 'Deuda pendiente requiere préstamos + gastos efectivos; no se estiman cuotas del módulo.',
      reason: prestamoSoloModuloHint
        ? 'Hay préstamos en el módulo sin registro automático en caja.'
        : 'No se cargó posición de deuda en esta vista.',
    },
    retirosDistribuciones: metric(
      retiros > 0 ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      retiros || null,
      currency,
      'Σ |retiros accionistas|',
      'Distribuciones efectivas al propietario (retiros registrados).',
      retiros > 0 ? null : 'Sin retiros en el periodo.',
    ),
    resultadoOperativoAcumulado: metric(
      Math.abs(opAcum) > 0 ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      opAcum || null,
      currency,
      'Flujo operativo acumulado (ingresos op + extraordinarios − gastos op, sin financiero)',
      'Caja operativa histórica del periodo; no es utilidad contable.',
      Math.abs(opAcum) > 0 ? null : 'Sin flujo operativo neto en el rango.',
    ),
    roiSobreCapitalAportado: metric(
      roiCapAportado != null ? (terminalAmount != null ? 'CONDITIONAL' : 'ESTIMATED') : 'NOT_CALCULABLE',
      roiCapAportado,
      currency,
      terminalAmount != null
        ? '(valor terminal + retiros − aportes) / aportes'
        : '(flujo operativo + retiros − aportes) / aportes',
      'Retorno simple sobre capital externo; requiere valor terminal o acepta proxy operativo.',
      roiCapAportado == null ? 'Denominador cero o datos insuficientes.' : null,
    ),
    roiSobreCapitalInvertido: metric(
      roiCapInvertido != null ? 'ESTIMATED' : 'NOT_CALCULABLE',
      roiCapInvertido,
      currency,
      'flujo operativo acumulado / Σ desembolsos inversion_compra (periodo)',
      'Retorno sobre CAPEX en gastos del rango; denominador distinto al capital histórico del cuadro de inversiones.',
      roiCapInvertido == null ? 'Sin desembolsos inversion_compra en el periodo.' : null,
    ),
    tirNegocio: downgradeTir(
      tirMetric(
        'TIR negocio',
        businessXirr,
        currency,
        'XIRR flujos inversión + operativo mensual (+ terminal opcional), sin financiero_prestamo',
        'Rentabilidad del negocio sin efectos de financiación apalancada.',
        businessForTir.length < 2 ? 'Menos de dos flujos fechados.' : null,
      ),
    ),
    tirPropietario: downgradeTir(
      tirMetric(
        'TIR propietario',
        ownerXirr,
        currency,
        'XIRR (−aportes, +retiros, +valor terminal neto declarado)',
        'Retorno del capital propio externo; no cuenta reinversión como distribución.',
        ownerFlows.length < 2 ? 'Aportes o valor terminal insuficientes.' : null,
      ),
    ),
    valoracionCorte: metric(
      valuationStatus,
      terminalAmount,
      currency,
      'manual / empresa_roi_terminal_valuations',
      'Valor patrimonial a fecha de corte (no es precio de mercado certificado).',
      !terminal ? 'Configure valor terminal si el negocio sigue operando.' : null,
    ),
    paybackMeses: metric(
      payback != null ? 'ESTIMATED' : 'NOT_CALCULABLE',
      payback,
      currency,
      'aportes / (flujo operativo mensual promedio)',
      'Meses aproximados para recuperar aportes con flujo operativo actual.',
      payback == null ? 'Sin aportes o sin flujo operativo positivo.' : null,
    ),
    dataQuality: {
      duplicatePENWarning: Boolean(reliabilityDowngrade),
      garantiaPendiente,
      prestamoSoloModulo: Boolean(prestamoSoloModuloHint),
    },
  };
  if (reliabilityDowngrade && snap.roiSobreCapitalAportado.status === 'AVAILABLE') {
    snap.roiSobreCapitalAportado = {
      ...snap.roiSobreCapitalAportado,
      status: 'CONDITIONAL',
      reason: snap.roiSobreCapitalAportado.reason ?? 'Datos de caja no certificados.',
    };
  }
  return snap;
}

function monthsBetween(desde: string, hasta: string): number {
  const y1 = Number(desde.slice(0, 4));
  const m1 = Number(desde.slice(5, 7));
  const y2 = Number(hasta.slice(0, 4));
  const m2 = Number(hasta.slice(5, 7));
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1);
}
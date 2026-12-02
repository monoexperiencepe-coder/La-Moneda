import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CascadaFinanciera } from '../../utils/businessResult';
import type { AporteAccionista, Gasto, Ingreso } from '../../data/types';
import { aporteMontoNeto } from '../../services/aportesAccionistasService';
import { fetchEmpresaCashSettings } from '../../services/cashSettingsService';
import {
  fetchLatestCashReconciliationForCurrency,
  type CashReconciliationRow,
} from '../../services/cashReconciliationService';
import { computeCashFlowStatement, suggestedDisponibleLibre, type CashFlowStatement } from '../../utils/cashFlowEngine';
import { assessCashReliability, saldoCertificado } from '../../utils/cashReliability';
import {
  computeRoiCapitalSnapshot,
  type IndicatorStatus,
  type RoiCapitalSnapshot,
} from '../../utils/roiCapitalIntelligence';
import { fetchLatestRoiTerminalValuation } from '../../services/roiValuationService';
import { fetchPrestamosFinancierosDetalle } from '../../services/prestamosFinancierosService';
import { sumPrestamosHistorialColumnTotals } from '../../utils/prestamosHistorialTableTotals';
import { formatRatePct } from '../../utils/xirrEngine';
import { formatDateLong } from '../../utils/formatting';
import type { InversionHistoricaCanonica } from '../../utils/vehicleInversionDisplay';
import type { InversionCompraKpi } from '../../utils/financialGlobalKpis';

const STATUS_SHORT: Record<IndicatorStatus, string> = {
  AVAILABLE: 'OK',
  ESTIMATED: 'Est.',
  CONDITIONAL: 'Cond.',
  INSUFFICIENT_DATA: 'Sin datos',
  NOT_CALCULABLE: 'N/C',
};

function ExecCell({
  label,
  pen,
  usd,
  href,
  status,
  reason,
  subtitle,
}: {
  label: string;
  pen: string;
  usd?: string | null;
  href: string;
  status?: IndicatorStatus | 'BLOCKED' | 'CONDITIONAL' | 'CERTIFIED' | 'READY';
  reason?: string | null;
  subtitle?: string;
}) {
  const badge =
    status && status !== 'READY'
      ? status === 'BLOCKED'
        ? 'bg-rose-50 text-rose-800'
        : status === 'CONDITIONAL' || status === 'CERTIFIED'
          ? 'bg-amber-50 text-amber-900'
          : 'bg-slate-100 text-slate-600'
      : null;
  return (
    <Link
      to={href}
      className="block rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm transition hover:border-violet-300 hover:ring-1 hover:ring-violet-100"
    >
      <div className="flex items-start justify-between gap-1">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
        {badge ? (
          <span className={`text-[9px] font-semibold px-1 rounded ${badge}`}>
            {typeof status === 'string' && status in STATUS_SHORT ? STATUS_SHORT[status as IndicatorStatus] : status}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">{pen}</p>
      {usd ? <p className="text-[11px] tabular-nums text-slate-600">{usd}</p> : null}
      {subtitle ? <p className="mt-0.5 text-[10px] text-slate-500">{subtitle}</p> : null}
      {reason ? <p className="mt-1 text-[10px] text-amber-800 line-clamp-2">{reason}</p> : null}
    </Link>
  );
}

type Props = {
  periodDesde: string;
  periodHasta: string;
  cascada: CascadaFinanciera | null;
  totalIngresosPeriod: number;
  ingresos: readonly Ingreso[];
  gastos: readonly Gasto[];
  aportes: readonly AporteAccionista[];
  inversionHistoricaPen: number | null;
  inversionCanonica: InversionHistoricaCanonica | null;
  inversionCompraKpi: InversionCompraKpi | null;
  inversionCompraPeriodoPen: number;
  empresaId: string | null;
  formatAmount: (n: number, cur?: 'PEN' | 'USD') => string;
};

const ResumenEjecutivoPanel: React.FC<Props> = ({
  periodDesde,
  periodHasta,
  cascada,
  totalIngresosPeriod,
  ingresos,
  gastos,
  aportes,
  inversionHistoricaPen,
  inversionCanonica,
  inversionCompraKpi,
  inversionCompraPeriodoPen,
  empresaId,
  formatAmount,
}) => {
  const [cashStmt, setCashStmt] = useState<CashFlowStatement | null>(null);
  const [openingOk, setOpeningOk] = useState(false);
  const [reconPen, setReconPen] = useState<CashReconciliationRow | null>(null);
  const [reconUsd, setReconUsd] = useState<CashReconciliationRow | null>(null);
  const [roiPen, setRoiPen] = useState<RoiCapitalSnapshot | null>(null);
  const [prestamoHint, setPrestamoHint] = useState(false);
  const [prestamoCapPen, setPrestamoCapPen] = useState<number | null>(null);
  const [prestamoCapUsd, setPrestamoCapUsd] = useState<number | null>(null);
  const [prestamoCuotaPen, setPrestamoCuotaPen] = useState<number | null>(null);
  const [prestamoCuotaUsd, setPrestamoCuotaUsd] = useState<number | null>(null);
  const [histSince, setHistSince] = useState('2019-01-01');

  useEffect(() => {
    if (!empresaId) return;
    let cancelled = false;
    void (async () => {
      const [settingsRes, terminalPen, reconP, reconU, detalle] = await Promise.all([
        fetchEmpresaCashSettings(empresaId),
        fetchLatestRoiTerminalValuation(empresaId, 'PEN'),
        fetchLatestCashReconciliationForCurrency(empresaId, 'PEN'),
        fetchLatestCashReconciliationForCurrency(empresaId, 'USD'),
        fetchPrestamosFinancierosDetalle(empresaId),
      ]);
      if (cancelled) return;
      const settings = settingsRes.settings;
      const opening = settings?.effectiveOpeningDate ?? '2019-01-01';
      setHistSince(opening);
      setOpeningOk(Boolean(settings));
      const stmt = computeCashFlowStatement({
        settings: settings
          ? {
              effectiveOpeningDate: settings.effectiveOpeningDate,
              openingBalancePen: settings.openingBalancePen,
              openingBalanceUsd: settings.openingBalanceUsd,
              balanceTiming: settings.balanceTiming,
            }
          : null,
        ingresos,
        gastos,
        aportes,
        period: { desde: periodDesde, hasta: periodHasta },
        prestamosDetalle: detalle.detalle,
      });
      setCashStmt(stmt);
      setReconPen(reconP.row);
      setReconUsd(reconU.row);
      const activos = detalle.detalle.filter((d) => d.prestamo.estado === 'activo');
      setPrestamoHint(detalle.detalle.length > 0);
      const tot = sumPrestamosHistorialColumnTotals(activos);
      setPrestamoCapPen(tot.capitalActual.pen || null);
      setPrestamoCapUsd(tot.capitalActual.usd || null);
      setPrestamoCuotaPen(tot.cuotaMensual.pen || null);
      setPrestamoCuotaUsd(tot.cuotaMensual.usd || null);
      const stmtForRel = stmt;
      const relBlockers = assessCashReliability({
        statement: stmtForRel,
        prestamoSoloModulo: detalle.detalle.length > 0,
        openingConfigured: Boolean(settings),
        latestReconPen: Boolean(reconP.row),
        prestamoBridgeUnmatchedPen:
          (stmtForRel.prestamoBridge?.unmatchedDesembolsoPen ?? 0) +
          (stmtForRel.prestamoBridge?.unmatchedDevolucionPen ?? 0),
        prestamoBridgeUnmatchedUsd:
          (stmtForRel.prestamoBridge?.unmatchedDesembolsoUsd ?? 0) +
          (stmtForRel.prestamoBridge?.unmatchedDevolucionUsd ?? 0),
        prestamoBridgeAmbiguous: stmtForRel.prestamoBridge?.ambiguousCount ?? 0,
      });
      const roi = computeRoiCapitalSnapshot({
        ingresos,
        gastos,
        aportes,
        currency: 'PEN',
        since: opening,
        until: periodHasta,
        inversionHistoricaCanonica: inversionCanonica,
        inversionCompraHistorica: inversionCompraKpi
          ? { pen: inversionCompraKpi.monto, usd: 0, count: inversionCompraKpi.count }
          : null,
        terminal: terminalPen.row
          ? {
              valuationDate: terminalPen.row.valuationDate,
              amount: terminalPen.row.amount,
              currency: 'PEN',
              kind: terminalPen.row.kind,
              notes: terminalPen.row.notes,
            }
          : null,
        prestamoSoloModuloHint:
          detalle.detalle.length > 0 && !stmtForRel.prestamoBridge?.allMaterialCovered,
        reliabilityDowngrade: saldoCertificado(relBlockers) !== 'CERTIFIED',
      });
      setRoiPen(roi);
    })();
    return () => {
      cancelled = true;
    };
  }, [empresaId, ingresos, gastos, aportes, periodDesde, periodHasta, inversionCanonica, inversionCompraKpi]);

  const capitalHistorico = useMemo(() => {
    let pen = 0;
    let usd = 0;
    for (const a of aportes) {
      const net = aporteMontoNeto(a);
      if (net <= 0) continue;
      if (a.moneda === 'USD') usd += net;
      else pen += net;
    }
    return { pen, usd };
  }, [aportes]);

  const blockers = useMemo(
    () =>
      assessCashReliability({
        statement: cashStmt,
        prestamoSoloModulo: prestamoHint,
        openingConfigured: openingOk,
        latestReconPen: Boolean(reconPen),
        prestamoBridgeUnmatchedPen:
          (cashStmt?.prestamoBridge?.unmatchedDesembolsoPen ?? 0) +
          (cashStmt?.prestamoBridge?.unmatchedDevolucionPen ?? 0),
        prestamoBridgeUnmatchedUsd:
          (cashStmt?.prestamoBridge?.unmatchedDesembolsoUsd ?? 0) +
          (cashStmt?.prestamoBridge?.unmatchedDevolucionUsd ?? 0),
        prestamoBridgeAmbiguous: cashStmt?.prestamoBridge?.ambiguousCount ?? 0,
      }),
    [cashStmt, prestamoHint, openingOk, reconPen],
  );
  const cert = saldoCertificado(blockers);

  const cashExpectedPen =
    cashStmt?.configured ? formatAmount(cashStmt.pen.saldoFinalEsperado) : '—';
  const cashExpectedUsd =
    cashStmt?.configured ? formatAmount(cashStmt.usd.saldoFinalEsperado, 'USD') : null;

  const disponiblePen = reconPen
    ? formatAmount(reconPen.availableBalance)
    : cashStmt?.configured
      ? `${formatAmount(suggestedDisponibleLibre(cashStmt.pen))} (estimado)`
      : '—';

  const roiDisplay =
    roiPen?.roiSobreCapitalAportado.value != null
      ? `${(roiPen.roiSobreCapitalAportado.value * 100).toFixed(1)}%`
      : '—';
  const tirNeg =
    roiPen?.tirNegocio.value != null ? formatRatePct(roiPen.tirNegocio.value) : '—';
  const tirProp =
    roiPen?.tirPropietario.value != null ? formatRatePct(roiPen.tirPropietario.value) : '—';

  return (
    <section className="rounded-2xl border border-violet-200/80 bg-gradient-to-br from-violet-50/50 to-white shadow-sm">
      <div className="border-b border-violet-100 px-4 py-3 sm:px-5">
        <h2 className="text-sm font-bold text-slate-900">Cuadro ejecutivo</h2>
        <p className="text-[11px] text-slate-600">
          Periodo {formatDateLong(periodDesde)} — {formatDateLong(periodHasta)} · rentabilidad acumulada desde{' '}
          {formatDateLong(histSince)}. Caja y TIR pueden quedar{' '}
          <strong>{cert === 'BLOCKED' ? 'bloqueadas' : cert === 'CONDITIONAL' ? 'condicionales' : 'listas'}</strong>.
        </p>
        {blockers.length > 0 ? (
          <ul className="mt-2 text-[10px] text-amber-900 list-disc pl-4 space-y-0.5">
            {blockers.map((b) => (
              <li key={b.id}>{b.message}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-4 sm:p-4">
        <ExecCell
          label="Capital aportado (hist.)"
          pen={capitalHistorico.pen > 0 ? formatAmount(capitalHistorico.pen) : '—'}
          usd={capitalHistorico.usd > 0 ? formatAmount(capitalHistorico.usd, 'USD') : null}
          href="/finanzas/financiamiento/aportes"
        />
        <ExecCell
          label="Inversiones generales (hist.)"
          pen={
            inversionCanonica && inversionCanonica.penSum > 0
              ? formatAmount(inversionCanonica.penSum)
              : '—'
          }
          usd={
            inversionCanonica && inversionCanonica.usdSum > 0
              ? formatAmount(inversionCanonica.usdSum, 'USD')
              : null
          }
          href="/finanzas/inversiones/generales"
          status={roiPen?.inversionesGeneralesHistoricas.status}
          reason={roiPen?.inversionesGeneralesHistoricas.reason}
          subtitle="Costo histórico flota · cuadro por unidad"
        />
        <ExecCell
          label="Inversión con utilidad (hist.)"
          pen={
            inversionCompraKpi && inversionCompraKpi.monto > 0
              ? formatAmount(inversionCompraKpi.monto)
              : '—'
          }
          href="/finanzas/inversiones/utilidad"
          status={roiPen?.inversionConUtilidad.status ?? 'CONDITIONAL'}
          reason={roiPen?.inversionConUtilidad.reason}
          subtitle={
            inversionCompraPeriodoPen > 0
              ? `Periodo: ${formatAmount(inversionCompraPeriodoPen)} · cat. inversion_compra`
              : 'Movimientos en categoría; origen del fondo no certificado'
          }
        />
        <ExecCell
          label="Ingresos (periodo)"
          pen={formatAmount(totalIngresosPeriod)}
          href="/finanzas/ingresos"
          status="READY"
        />
        <ExecCell
          label="Resultado operativo"
          pen={cascada ? formatAmount(cascada.resultadoOperativo) : '—'}
          href="/finanzas/resumen"
          subtitle="Del cuadro cascada (periodo)"
        />
        <ExecCell
          label="Resultado del negocio"
          pen={cascada ? formatAmount(cascada.resultadoNegocio) : '—'}
          href="/finanzas/resumen"
        />
        <ExecCell
          label="Post gastos financieros"
          pen={cascada ? formatAmount(cascada.resultadoPostFinanciero) : '—'}
          href="/finanzas/gastos"
          subtitle="Periodo · cascada"
        />
        <ExecCell
          label="Resultado después de inversiones"
          pen={cascada ? formatAmount(cascada.resultadoPostInversion) : '—'}
          href="/finanzas/inversiones/utilidad"
          subtitle="Periodo · capa inversion_compra en resultado"
          status="CONDITIONAL"
          reason="Distincto del flujo de caja (inversión no es OPEX)."
        />
        <ExecCell
          label="Saldo esperado caja"
          pen={cashExpectedPen}
          usd={cashExpectedUsd}
          href="/finanzas/caja"
          status={cashStmt?.configured ? (cert === 'BLOCKED' ? 'BLOCKED' : 'CONDITIONAL') : 'BLOCKED'}
          reason={!cashStmt?.configured ? 'Configure apertura en Caja.' : null}
        />
        <ExecCell
          label="Último conciliado PEN"
          pen={reconPen ? formatAmount(reconPen.declaredBalance) : '—'}
          href="/finanzas/caja"
          subtitle={reconPen ? formatDateLong(reconPen.periodTo) : 'Sin cierre'}
        />
        <ExecCell
          label="Diferencia conciliación"
          pen={reconPen ? formatAmount(reconPen.difference) : '—'}
          usd={reconUsd ? formatAmount(reconUsd.difference, 'USD') : null}
          href="/finanzas/caja"
        />
        <ExecCell
          label="Dinero disponible"
          pen={disponiblePen}
          href="/finanzas/caja"
          status={cert}
          reason={cert !== 'CERTIFIED' ? 'Véase bloqueos de caja arriba.' : null}
        />
        <ExecCell
          label="Capital préstamos vigente"
          pen={prestamoCapPen != null && prestamoCapPen > 0 ? formatAmount(prestamoCapPen) : '—'}
          usd={prestamoCapUsd != null && prestamoCapUsd > 0 ? formatAmount(prestamoCapUsd, 'USD') : null}
          href="/finanzas/financiamiento/prestamos"
          status="CONDITIONAL"
          reason="Estimado en módulo; no sustituye flujo de caja."
        />
        <ExecCell
          label="Cuota intereses (ref.)"
          pen={prestamoCuotaPen != null && prestamoCuotaPen > 0 ? formatAmount(prestamoCuotaPen) : '—'}
          usd={prestamoCuotaUsd != null && prestamoCuotaUsd > 0 ? formatAmount(prestamoCuotaUsd, 'USD') : null}
          href="/finanzas/prestamos"
          status="BLOCKED"
          reason="Referencia del módulo; no es pago efectivo."
        />
        <ExecCell
          label="ROI capital aportado"
          pen={roiDisplay}
          href="/finanzas/rentabilidad"
          status={roiPen?.roiSobreCapitalAportado.status}
          reason={roiPen?.roiSobreCapitalAportado.reason}
        />
        <ExecCell
          label="TIR negocio"
          pen={tirNeg}
          href="/finanzas/rentabilidad"
          status={roiPen?.tirNegocio.status}
          reason={roiPen?.tirNegocio.reason}
        />
        <ExecCell
          label="TIR propietario"
          pen={tirProp}
          href="/finanzas/rentabilidad"
          status={roiPen?.tirPropietario.status}
          reason={roiPen?.tirPropietario.reason}
        />
      </div>
    </section>
  );
};

export default ResumenEjecutivoPanel;
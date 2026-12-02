import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Info, Save, TrendingUp } from 'lucide-react';
import Card from '../../components/Common/Card';
import Input from '../../components/Common/Input';
import Select from '../../components/Common/Select';
import { useRegistrosContext } from '../../context/RegistrosContext';
import { resolveInversionCompraKpi } from '../../utils/financialGlobalKpis';
import { sumInversionCompraGastos } from '../../utils/inversionCompraAggregate';
import { useAuth } from '../../context/AuthContext';
import { useAmountDisplay } from '../../hooks/useAmountDisplay';
import { todayStr } from '../../utils/formatting';
import { fetchAportesAccionistas } from '../../services/aportesAccionistasService';
import { fetchPrestamosFinancierosDetalle } from '../../services/prestamosFinancierosService';
import {
  computeRoiCapitalSnapshot,
  type IndicatorStatus,
  type MetricResult,
  type RoiCapitalSnapshot,
} from '../../utils/roiCapitalIntelligence';
import {
  fetchLatestRoiTerminalValuation,
  saveRoiTerminalValuation,
  type RoiTerminalValuationRow,
} from '../../services/roiValuationService';
import { formatRatePct } from '../../utils/xirrEngine';
import { fetchInversionesGeneralesVehiculo } from '../../services/inversionesGeneralesVehiculoService';
import { sumInversionGeneralesByMoneda } from '../../utils/vehicleInversionDisplay';

const STATUS_LABEL: Record<IndicatorStatus, string> = {
  AVAILABLE: 'Disponible',
  ESTIMATED: 'Estimado',
  CONDITIONAL: 'Condicional',
  INSUFFICIENT_DATA: 'Datos insuficientes',
  NOT_CALCULABLE: 'No calculable',
};

const STATUS_CLASS: Record<IndicatorStatus, string> = {
  AVAILABLE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  ESTIMATED: 'bg-amber-50 text-amber-900 border-amber-200',
  CONDITIONAL: 'bg-sky-50 text-sky-900 border-sky-200',
  INSUFFICIENT_DATA: 'bg-slate-100 text-slate-600 border-slate-200',
  NOT_CALCULABLE: 'bg-rose-50 text-rose-800 border-rose-200',
};

function MetricBlock({
  title,
  metric,
  formatAmount,
}: {
  title: string;
  metric: MetricResult | (MetricResult & { xirr?: unknown });
  formatAmount: (n: number, cur: 'PEN' | 'USD') => string;
}) {
  const isTir = title.includes('TIR');
  const isRoi = title.includes('ROI');
  const isMonths = title.toLowerCase().includes('meses');
  const display =
    metric.value == null
      ? '—'
      : isMonths
        ? `${Math.round(metric.value)} meses`
        : isTir
          ? formatRatePct(metric.value)
          : isRoi
            ? `${(metric.value * 100).toFixed(2)}%`
            : formatAmount(metric.value, metric.currency);
  return (
    <SignatureCard title={title} metric={metric} display={display} />
  );
}

function SignatureCard({
  title,
  metric,
  display,
}: {
  title: string;
  metric: MetricResult;
  display: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${STATUS_CLASS[metric.status]}`}>
          {STATUS_LABEL[metric.status]}
        </span>
      </div>
      <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">{display}</p>
      <p className="mt-1 text-[11px] text-slate-500">{metric.formula}</p>
      <p className="mt-1 text-xs text-slate-600">{metric.meaning}</p>
      {metric.reason ? <p className="mt-2 text-xs text-amber-800">{metric.reason}</p> : null}
    </div>
  );
}

const RentabilidadEmpresarial: React.FC = () => {
  const { ingresos, gastos, gastosFinancialSummary, gastosLoadScope, isLoadingGastosSummary } =
    useRegistrosContext();
  const { profile, user, canEditFinances } = useAuth();
  const { formatGlobalAmount } = useAmountDisplay();
  const tenantId = profile?.empresa_id ?? '';
  const fmt = useCallback(
    (n: number, cur: 'PEN' | 'USD') => formatGlobalAmount(n, cur),
    [formatGlobalAmount],
  );

  const t = todayStr();
  const [desde, setDesde] = useState('2019-01-01');
  const [hasta, setHasta] = useState(t);
  const [currency, setCurrency] = useState<'PEN' | 'USD'>('PEN');
  const [aportes, setAportes] = useState<Awaited<ReturnType<typeof fetchAportesAccionistas>>['rows']>([]);
  const [prestamoHint, setPrestamoHint] = useState(false);
  const [terminal, setTerminal] = useState<RoiTerminalValuationRow | null>(null);
  const [valDate, setValDate] = useState(t);
  const [valAmount, setValAmount] = useState('');
  const [valKind, setValKind] = useState<'declared' | 'registered' | 'estimated'>('declared');
  const [valNotes, setValNotes] = useState('');
  const [valTableMissing, setValTableMissing] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [inversionCanonica, setInversionCanonica] = useState<ReturnType<typeof sumInversionGeneralesByMoneda> | null>(
    null,
  );

  useEffect(() => {
    if (!tenantId) return;
    void fetchInversionesGeneralesVehiculo(tenantId).then((rows) =>
      setInversionCanonica(rows.length > 0 ? sumInversionGeneralesByMoneda(rows) : null),
    );
  }, [tenantId]);

  useEffect(() => {
    if (!tenantId) return;
    void fetchAportesAccionistas(tenantId).then((r) => setAportes(r.rows));
    void fetchPrestamosFinancierosDetalle(tenantId).then((r) => setPrestamoHint(r.detalle.length > 0));
  }, [tenantId]);

  const reloadTerminal = useCallback(async () => {
    if (!tenantId) return;
    const { row, tableMissing } = await fetchLatestRoiTerminalValuation(tenantId, currency);
    setTerminal(row);
    setValTableMissing(tableMissing);
    if (row) {
      setValDate(row.valuationDate);
      setValAmount(String(row.amount));
      setValKind(row.kind);
      setValNotes(row.notes ?? '');
    }
  }, [tenantId, currency]);

  useEffect(() => {
    void reloadTerminal();
  }, [reloadTerminal]);

  const inversionCompraHist = useMemo(() => sumInversionCompraGastos(gastos), [gastos]);
  const inversionCompraKpi = useMemo(
    () =>
      resolveInversionCompraKpi(
        gastosFinancialSummary,
        { monto: inversionCompraHist.pen, count: inversionCompraHist.count },
        gastosLoadScope,
        isLoadingGastosSummary,
      ),
    [gastosFinancialSummary, inversionCompraHist, gastosLoadScope, isLoadingGastosSummary],
  );

  const snapshot: RoiCapitalSnapshot = useMemo(
    () =>
      computeRoiCapitalSnapshot({
        ingresos,
        gastos,
        aportes,
        currency,
        since: desde,
        until: hasta,
        terminal: terminal
          ? {
              valuationDate: terminal.valuationDate,
              amount: terminal.amount,
              currency: terminal.currency,
              kind: terminal.kind,
              notes: terminal.notes,
            }
          : null,
        prestamoSoloModuloHint: prestamoHint,
        inversionHistoricaCanonica: inversionCanonica,
        inversionCompraHistorica: {
          pen: inversionCompraKpi.monto,
          usd: inversionCompraHist.usd,
          count: inversionCompraKpi.count,
        },
      }),
    [
      ingresos,
      gastos,
      aportes,
      currency,
      desde,
      hasta,
      terminal,
      prestamoHint,
      inversionCanonica,
      inversionCompraKpi,
      inversionCompraHist.usd,
    ],
  );

  const handleSaveValuation = async () => {
    if (!tenantId || !user?.id || !canEditFinances) return;
    const amount = Number(valAmount.replace(/,/g, ''));
    if (!valDate || !Number.isFinite(amount) || amount < 0) {
      setSaveMsg('Indique fecha y monto de valoración válidos.');
      return;
    }
    const { row, error } = await saveRoiTerminalValuation(tenantId, user.id, {
      valuationDate: valDate,
      amount,
      currency,
      kind: valKind,
      notes: valNotes,
    });
    if (error) {
      setSaveMsg(error);
      return;
    }
    setTerminal(row);
    setSaveMsg('Valoración guardada (declarada; no certifica mercado).');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 animate-fade-in">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/finanzas" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600">
          <ChevronLeft className="h-4 w-4" />
          Finanzas
        </Link>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <TrendingUp className="h-6 w-6 text-violet-600" />
          Rentabilidad empresarial (ROI / TIR)
        </h1>
      </div>

      <p className="text-sm text-slate-600">
        Indicadores B05 por moneda, sin mezclar PEN/USD ni usar cuotas estimadas del módulo Préstamos. Las TIR pueden
        quedar bloqueadas hasta valor terminal y flujos verificables.
      </p>

      {(snapshot.dataQuality.duplicatePENWarning ||
        snapshot.dataQuality.garantiaPendiente ||
        snapshot.dataQuality.prestamoSoloModulo) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 space-y-1">
          <p className="font-semibold flex items-center gap-2">
            <Info className="h-4 w-4" /> Calidad de datos
          </p>
          {snapshot.dataQuality.duplicatePENWarning ? (
            <p>Posible excedente duplicado histórico (B02 ~426k PEN): no certificar como definitivo.</p>
          ) : null}
          {snapshot.dataQuality.garantiaPendiente ? (
            <p>Garantía pendiente de clasificación (DEC-011): puede afectar disponible y valor terminal.</p>
          ) : null}
          {snapshot.dataQuality.prestamoSoloModulo ? (
            <p>Préstamos en módulo propio sin puente automático a caja: financiamiento condicional.</p>
          ) : null}
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-xs font-semibold text-slate-600">
            Desde
            <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="mt-1" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Hasta
            <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="mt-1" />
          </label>
          <Select
            value={currency}
            onChange={(v) => setCurrency(v as 'PEN' | 'USD')}
            options={[
              { value: 'PEN', label: 'Soles (PEN)' },
              { value: 'USD', label: 'Dólares (USD)' },
            ]}
          />
        </div>
      </Card>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <MetricBlock title="Capital externo aportado" metric={snapshot.capitalExternoAportado} formatAmount={fmt} />
        <MetricBlock
          title="Inversiones generales (hist.)"
          metric={snapshot.inversionesGeneralesHistoricas}
          formatAmount={fmt}
        />
        <MetricBlock title="Inversión con utilidad (hist.)" metric={snapshot.inversionConUtilidad} formatAmount={fmt} />
        <MetricBlock title="Retiros / distribuciones" metric={snapshot.retirosDistribuciones} formatAmount={fmt} />
        <MetricBlock title="Flujo operativo acumulado" metric={snapshot.resultadoOperativoAcumulado} formatAmount={fmt} />
        <MetricBlock title="ROI sobre capital aportado" metric={snapshot.roiSobreCapitalAportado} formatAmount={fmt} />
        <MetricBlock title="ROI sobre capital invertido" metric={snapshot.roiSobreCapitalInvertido} formatAmount={fmt} />
        <MetricBlock title="TIR del negocio" metric={snapshot.tirNegocio} formatAmount={fmt} />
        <MetricBlock title="TIR del propietario" metric={snapshot.tirPropietario} formatAmount={fmt} />
        <MetricBlock title="Recuperación (meses aprox.)" metric={snapshot.paybackMeses} formatAmount={fmt} />
        <MetricBlock title="Valoración a corte" metric={snapshot.valoracionCorte} formatAmount={fmt} />
      </section>

      <Card className="p-5 border-violet-200/70">
        <h2 className="text-base font-bold text-slate-900 mb-2">Valor terminal a fecha de corte</h2>
        <p className="text-xs text-slate-600 mb-4">
          Necesario para TIR histórica con negocio en marcha. Declarado por el propietario — no es valor de mercado
          certificado.
        </p>
        {valTableMissing ? (
          <p className="text-sm text-amber-800">
            Tabla no aplicada: ejecute <code className="text-xs">supabase/migration_roi_b05.sql</code> en staging.
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input type="date" value={valDate} onChange={(e) => setValDate(e.target.value)} />
          <Input value={valAmount} onChange={(e) => setValAmount(e.target.value)} placeholder="Monto terminal" />
          <Select
            value={valKind}
            onChange={(v) => setValKind(v as typeof valKind)}
            options={[
              { value: 'declared', label: 'Declarado propietario' },
              { value: 'registered', label: 'Registrado interno' },
              { value: 'estimated', label: 'Estimado (no certificado)' },
            ]}
          />
          <Input value={valNotes} onChange={(e) => setValNotes(e.target.value)} placeholder="Observación" />
        </div>
        {saveMsg ? <p className="mt-2 text-sm text-slate-700">{saveMsg}</p> : null}
        <button
          type="button"
          disabled={!canEditFinances}
          onClick={() => void handleSaveValuation()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          Guardar valoración ({currency})
        </button>
      </Card>

      <Card className="p-4 bg-slate-50 border-slate-200">
        <h3 className="text-sm font-bold text-slate-800">TIR proyectada</h3>
        <p className="mt-1 text-sm text-slate-600">
          No implementada en B05: requiere supuestos explícitos del propietario. Se mostrará en un bloque separado cuando
          se autorice configuración de escenarios.
        </p>
      </Card>

      <p className="text-xs text-slate-500">
        <Link to="/finanzas/caja" className="text-indigo-600 hover:underline">
          Flujo de caja
        </Link>
        {' · '}
        <Link to="/finanzas/inversiones/generales" className="text-indigo-600 hover:underline">
          Inversiones generales
        </Link>
        {' · '}
        <Link to="/finanzas/inversiones/utilidad" className="text-indigo-600 hover:underline">
          Inversión con utilidad
        </Link>
      </p>
    </div>
  );
};

export default RentabilidadEmpresarial;
import React from 'react';
import type { TotalesPorMoneda } from '../../utils/prestamosFiltradosResumen';
import { useAmountDisplay } from '../../hooks/useAmountDisplay';

type Props = {
  cantidad: number;
  capitalPendiente: TotalesPorMoneda;
  cuotasMensuales: TotalesPorMoneda;
  historicoIntereses: TotalesPorMoneda;
  historicoCapitalDevuelto: TotalesPorMoneda;
};

function CeldaMonto({
  label,
  totales,
  formatGlobalAmount,
  highlight,
}: {
  label: string;
  totales: TotalesPorMoneda;
  formatGlobalAmount: (n: number, c?: 'PEN' | 'USD') => string;
  highlight?: boolean;
}) {
  const tienePen = totales.pen !== 0;
  const tieneUsd = totales.usd !== 0;
  const mostrarAmbas = tienePen && tieneUsd;
  return (
    <div
      className={[
        'rounded-md px-1.5 py-1 border border-slate-200/90',
        highlight ? 'bg-indigo-50/90 border-indigo-200/60' : 'bg-slate-50/80',
      ].join(' ')}
    >
      <p className="text-[8px] font-medium uppercase tracking-wide text-slate-500 mb-px leading-none">{label}</p>
      {mostrarAmbas || (!tienePen && !tieneUsd) ? (
        <>
          <p className="text-[10px] sm:text-[11px] font-semibold tabular-nums text-slate-900 leading-tight">
            {formatGlobalAmount(totales.pen)}
            <span className="text-[8px] font-normal text-slate-400 ml-0.5">PEN</span>
          </p>
          <p className="text-[10px] sm:text-[11px] font-semibold tabular-nums text-slate-900 leading-tight mt-px">
            {formatGlobalAmount(totales.usd, 'USD')}
            <span className="text-[8px] font-normal text-slate-400 ml-0.5">USD</span>
          </p>
        </>
      ) : tienePen ? (
        <p className="text-[10px] sm:text-[11px] font-semibold tabular-nums text-slate-900 leading-tight">
          {formatGlobalAmount(totales.pen)}
        </p>
      ) : (
        <p className="text-[10px] sm:text-[11px] font-semibold tabular-nums text-slate-900 leading-tight">
          {formatGlobalAmount(totales.usd, 'USD')}
        </p>
      )}
    </div>
  );
}

const PrestamosFiltradosResumen: React.FC<Props> = ({
  cantidad,
  capitalPendiente,
  cuotasMensuales,
  historicoIntereses,
  historicoCapitalDevuelto,
}) => {
  const { formatGlobalAmount } = useAmountDisplay();
  const histCap = historicoCapitalDevuelto.pen !== 0 || historicoCapitalDevuelto.usd !== 0;

  return (
    <div
      className="mt-1.5 rounded-lg border border-indigo-100/80 bg-gradient-to-br from-slate-50 via-white to-indigo-50/30 px-2 py-1.5 sm:px-2.5"
      role="region"
      aria-label="Resumen del conjunto filtrado"
    >
      <div
        className={`grid grid-cols-2 gap-1 sm:gap-1.5 ${histCap ? 'sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-2 lg:grid-cols-4'}`}
      >
        <CeldaMonto label="Capital pendiente" totales={capitalPendiente} formatGlobalAmount={formatGlobalAmount} />
        <CeldaMonto
          label="Cuotas mensuales"
          totales={cuotasMensuales}
          formatGlobalAmount={formatGlobalAmount}
          highlight
        />
        <CeldaMonto label="Total histórico pagado" totales={historicoIntereses} formatGlobalAmount={formatGlobalAmount} />
        {histCap ? (
          <CeldaMonto
            label="Devoluciones de capital"
            totales={historicoCapitalDevuelto}
            formatGlobalAmount={formatGlobalAmount}
          />
        ) : null}
        <div className="rounded-md px-1.5 py-1 border border-slate-200/90 bg-white col-span-2 sm:col-span-1">
          <p className="text-[8px] font-medium uppercase tracking-wide text-slate-500 mb-px leading-none">
            Préstamos encontrados
          </p>
          <p className="text-[10px] sm:text-[11px] font-bold tabular-nums text-slate-900 leading-tight">{cantidad}</p>
        </div>
      </div>
    </div>
  );
};

export default PrestamosFiltradosResumen;
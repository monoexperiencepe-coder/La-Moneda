import { useAmountDisplay } from '../../hooks/useAmountDisplay';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRegistrosContext } from '../../context/RegistrosContext';
import { fetchInversionesGeneralesVehiculo } from '../../services/inversionesGeneralesVehiculoService';
import { EMPRESA_ID } from '../../config/app';
import { canUseInversiones, permissionUserFromAuth } from '../../utils/permissions';
import { sumInversionGeneralesByMoneda } from '../../utils/vehicleInversionDisplay';
import { formatInversionCompraDisplay, resolveInversionCompraKpi } from '../../utils/financialGlobalKpis';
import { sumInversionCompraGastos } from '../../utils/inversionCompraAggregate';

type HubSubCard = {
  title: string;
  desc: string;
  emoji: string;
  path: string;
  gradient: string;
  border: string;
  statContent: React.ReactNode;
};

const Inversiones: React.FC = () => {
  const { formatGlobalAmount } = useAmountDisplay();
  const navigate = useNavigate();
  const { profile, user } = useAuth();
  const { gastos, gastosFinancialSummary, gastosLoadScope, isLoadingGastosSummary } = useRegistrosContext();
  const canLoadInversiones = useMemo(
    () => canUseInversiones(permissionUserFromAuth(user, profile?.email ?? null)),
    [user, profile?.email],
  );
  const tenantEmpresaId = profile?.empresa_id;

  const [genPen, setGenPen] = useState(0);
  const [genUsd, setGenUsd] = useState(0);
  const [genLoading, setGenLoading] = useState(true);

  const inversionCompraAll = useMemo(() => sumInversionCompraGastos(gastos), [gastos]);
  const utilidadKpi = useMemo(
    () =>
      resolveInversionCompraKpi(
        gastosFinancialSummary,
        { monto: inversionCompraAll.pen, count: inversionCompraAll.count },
        gastosLoadScope,
        isLoadingGastosSummary,
      ),
    [gastosFinancialSummary, inversionCompraAll, gastosLoadScope, isLoadingGastosSummary],
  );

  useEffect(() => {
    if (!canLoadInversiones) {
      setGenPen(0);
      setGenUsd(0);
      setGenLoading(false);
      return;
    }
    if (!tenantEmpresaId?.trim() && !EMPRESA_ID) {
      setGenPen(0);
      setGenUsd(0);
      setGenLoading(false);
      return;
    }
    let cancelled = false;
    setGenLoading(true);
    void fetchInversionesGeneralesVehiculo(tenantEmpresaId)
      .then((rows) => {
        if (cancelled) return;
        const t = sumInversionGeneralesByMoneda(rows);
        setGenPen(t.penSum);
        setGenUsd(t.usdSum);
      })
      .catch(() => {
        if (!cancelled) {
          setGenPen(0);
          setGenUsd(0);
        }
      })
      .finally(() => {
        if (!cancelled) setGenLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canLoadInversiones, tenantEmpresaId]);

  const statGenerales =
    genLoading ? (
      <span className="text-sm font-semibold text-slate-400">…</span>
    ) : genUsd <= 0 && genPen <= 0 ? (
      <span className="text-sm font-semibold text-slate-400">—</span>
    ) : (
      <div className="flex flex-col items-end gap-0.5 text-right">
        {genUsd > 0 ? (
          <span className="text-sm sm:text-base font-bold text-violet-800 leading-snug tabular-nums">
            {formatGlobalAmount(genUsd, 'USD')}
          </span>
        ) : null}
        {genPen > 0 ? (
          <span className="text-sm sm:text-base font-bold text-violet-700 leading-snug tabular-nums">
            {formatGlobalAmount(genPen)}
          </span>
        ) : null}
      </div>
    );

  const statUtilidad =
    utilidadKpi.source === 'loading' ? (
      <span className="text-sm font-semibold text-slate-400">…</span>
    ) : utilidadKpi.monto <= 0 ? (
      <span className="text-sm font-semibold text-slate-400">—</span>
    ) : (
      <span className="text-sm sm:text-base font-bold text-fuchsia-800 tabular-nums">
        {formatInversionCompraDisplay(utilidadKpi, formatGlobalAmount)}
      </span>
    );

  const options: HubSubCard[] = [
    {
      title: 'Inversiones generales',
      desc: 'Costo histórico por vehículo (cuadro VALOR DE INVERSIÓN)',
      emoji: '📦',
      path: '/finanzas/inversiones/generales',
      gradient: 'from-violet-500/10 to-fuchsia-500/10',
      border: 'border-violet-200 hover:border-violet-400',
      statContent: statGenerales,
    },
    {
      title: 'Inversión con utilidad',
      desc: 'Compras y activos registrados en gastos (inversion_compra). Origen del fondo no certificado automáticamente.',
      emoji: '💎',
      path: '/finanzas/inversiones/utilidad',
      gradient: 'from-fuchsia-500/10 to-pink-500/10',
      border: 'border-fuchsia-200 hover:border-fuchsia-400',
      statContent: statUtilidad,
    },
    {
      title: 'ROI y TIR empresarial',
      desc: 'Capital aportado, flujos y retorno (B05)',
      emoji: '📊',
      path: '/finanzas/rentabilidad',
      gradient: 'from-indigo-500/10 to-violet-500/10',
      border: 'border-indigo-200 hover:border-indigo-400',
      statContent: <span className="text-sm font-semibold text-indigo-700">B05</span>,
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl mx-auto">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/finanzas')}
          className="p-2 rounded-xl hover:bg-gray-100 text-gray-500"
          aria-label="Volver a Finanzas"
        >
          <ChevronLeft size={20} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">🚗 Inversiones</h1>
          <p className="text-sm text-gray-500">
            Flota (cuadro general) e Inversión con utilidad (gastos) son fuentes distintas; no se suman entre sí.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {options.map((o) => (
          <button
            key={o.path}
            type="button"
            onClick={() => navigate(o.path)}
            className={`mission-btn bg-gradient-to-br ${o.gradient} border-2 ${o.border} group text-left`}
          >
            <div className="flex items-start gap-2 mb-3 justify-between">
              <span className="text-4xl group-hover:scale-110 transition-transform shrink-0">{o.emoji}</span>
              <div className="min-w-0 max-w-[min(100%,14rem)] break-words">{o.statContent}</div>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">{o.title}</h3>
            <p className="text-sm text-gray-500">{o.desc}</p>
            <div className="mt-4 flex items-center gap-1 text-xs text-gray-400 group-hover:text-primary-500 font-semibold transition-colors">
              Entrar a {o.title} <ChevronRight size={14} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

export default Inversiones;
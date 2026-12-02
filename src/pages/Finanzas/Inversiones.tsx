import { useAmountDisplay } from '../../hooks/useAmountDisplay';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
;
import { fetchInversionesGeneralesVehiculo } from '../../services/inversionesGeneralesVehiculoService';
import { EMPRESA_ID } from '../../config/app';
import { canUseInversiones, permissionUserFromAuth } from '../../utils/permissions';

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
  const { formatGlobalAmount, formatRecordAmount } = useAmountDisplay();
  const navigate = useNavigate();
  const { profile, user } = useAuth();
  const canLoadInversiones = useMemo(
    () => canUseInversiones(permissionUserFromAuth(user, profile?.email ?? null)),
    [user, profile?.email],
  );
  const tenantEmpresaId = profile?.empresa_id;

  const [genPen, setGenPen] = useState(0);
  const [genUsd, setGenUsd] = useState(0);
  const [genLoading, setGenLoading] = useState(true);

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
        let pen = 0;
        let usd = 0;
        for (const r of rows) {
          if (r.moneda === 'USD') usd += r.montoTotal;
          else pen += r.montoTotal;
        }
        setGenPen(pen);
        setGenUsd(usd);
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
          <span className="text-sm sm:text-base font-bold text-violet-800 leading-snug tabular-nums">{formatGlobalAmount(genUsd, 'USD')}</span>
        ) : null}
        {genPen > 0 ? (
          <span className="text-sm sm:text-base font-bold text-violet-700 leading-snug tabular-nums">{formatGlobalAmount(genPen)}</span>
        ) : null}
      </div>
    );

  const options: HubSubCard[] = [
    {
      title: 'ROI y TIR empresarial',
      desc: 'Capital aportado, inversión, retorno y TIR del negocio y del propietario (B05)',
      emoji: '📊',
      path: '/finanzas/rentabilidad',
      gradient: 'from-indigo-500/10 to-violet-500/10',
      border: 'border-indigo-200 hover:border-indigo-400',
      statContent: <span className="text-sm font-semibold text-indigo-700">B05</span>,
    },
    {
      title: 'Inversiones generales',
      desc: 'Costo total inicial por vehículo (hoja VALOR DE INVERSION)',
      emoji: '📦',
      path: '/finanzas/inversiones/generales',
      gradient: 'from-violet-500/10 to-fuchsia-500/10',
      border: 'border-violet-200 hover:border-violet-400',
      statContent: statGenerales,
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
            Inversión con utilidad (inversion_compra) está en Finanzas → Gastos. Aquí: inversión inicial por vehículo.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

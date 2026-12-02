import React, { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Preloader from './components/Preloader/Preloader';
import MainLayout from './components/Layout/MainLayout';
import RoutePageSkeleton from './components/Loading/RoutePageSkeleton';
import { ToastContainer } from './components/Common/Toast';
import { RegistrosProvider, useRegistrosContext } from './context/RegistrosContext';
import { UndoManagerProvider } from './context/UndoManagerContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import SectionGuard from './components/Common/SectionGuard';
import CopilotAuditBootstrap from './modules/copilot/CopilotAuditBootstrap';
import { PaymentSettingsProvider } from './context/PaymentSettingsContext';

// Auth
const Login = lazy(() => import('./pages/Auth/Login'));

// Pages
const Inicio = lazy(() => import('./pages/Dashboard/Inicio'));
const FinanzasHub = lazy(() => import('./pages/Finanzas/FinanzasHub'));
const Ingresos = lazy(() => import('./pages/Finanzas/Ingresos'));
const Gastos = lazy(() => import('./pages/Finanzas/Gastos'));
const Inversiones = lazy(() => import('./pages/Finanzas/Inversiones'));
const InversionesUtilidad = lazy(() => import('./pages/Finanzas/InversionesUtilidad'));
const InversionesGenerales = lazy(() => import('./pages/Finanzas/InversionesGenerales'));
const GastosCaja = lazy(() => import('./pages/Finanzas/GastosCaja'));
const CajaNegocio = lazy(() => import('./pages/Finanzas/CajaNegocio'));
const UtilidadOperativa = lazy(() => import('./pages/Finanzas/UtilidadOperativa'));
const Descuentos = lazy(() => import('./pages/Finanzas/Descuentos'));
const Prestamos = lazy(() => import('./pages/Finanzas/Prestamos'));
const Financiamiento = lazy(() => import('./pages/Finanzas/Financiamiento'));
const FinanciamientoPrestamos = lazy(() => import('./pages/Finanzas/FinanciamientoPrestamos'));
const FinanciamientoAportes = lazy(() => import('./pages/Finanzas/FinanciamientoAportes'));
const ReportesHub = lazy(() => import('./pages/Reportes/ReportesHub'));
const Resumen = lazy(() => import('./pages/Finanzas/Resumen'));
const Caja = lazy(() => import('./pages/Finanzas/Caja'));
const RentabilidadEmpresarial = lazy(() => import('./pages/Finanzas/RentabilidadEmpresarial'));
const RevisionClasificacion = lazy(() => import('./pages/Finanzas/RevisionClasificacion'));
const IAClasificacionPage = lazy(() => import('./pages/Finanzas/IAClasificacionPage'));
const VehiculosHub = lazy(() => import('./pages/Vehiculos/VehiculosHub'));
const Inventario = lazy(() => import('./pages/Vehiculos/Inventario'));
const VehiculoDetalle = lazy(() => import('./pages/Vehiculos/VehiculoDetalle'));
const OperacionesHub = lazy(() => import('./pages/Operaciones/OperacionesHub'));
const Mantenimiento = lazy(() => import('./pages/Operaciones/Mantenimiento'));
const Documentacion = lazy(() => import('./pages/Operaciones/Documentacion'));
const ControlGlobal = lazy(() => import('./pages/Operaciones/ControlGlobal'));
const RegistroTiempo = lazy(() => import('./pages/Operaciones/RegistroTiempo'));
const Conductores = lazy(() => import('./pages/Operaciones/Conductores'));
const Pendientes = lazy(() => import('./pages/Operaciones/Pendientes'));
const DisponibilidadOperativa = lazy(() => import('./pages/Operaciones/DisponibilidadOperativa'));
const Garantias = lazy(() => import('./pages/Operaciones/Garantias'));
const GarantiaDetalle = lazy(() => import('./pages/Operaciones/GarantiaDetalle'));
const Metas = lazy(() => import('./pages/Metas/Metas'));
const Configuracion = lazy(() => import('./pages/Configuracion/Configuracion'));
const AIPage = lazy(() => import('./pages/AIPage'));
const HistorialSistema = lazy(() => import('./pages/Admin/HistorialSistema'));
const UsuariosPanel = lazy(() => import('./pages/Admin/UsuariosPanel'));
const CopilotDebug = lazy(() => import('./pages/Admin/CopilotDebug'));
const SubtipoConciliacion = lazy(() => import('./pages/Admin/SubtipoConciliacion'));
const DevolucionGarantiaPreview = lazy(() => import('./pages/Admin/DevolucionGarantiaPreview'));

/** Spinner mientras se verifica la sesión de Supabase. */
const AuthLoadingScreen: React.FC = () => (
  <div className="fixed inset-0 z-[150] flex flex-col items-center justify-center bg-slate-950">
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute -top-40 -left-40 w-[520px] h-[520px] rounded-full blur-[130px]"
        style={{ background: 'rgba(99,102,241,0.15)' }} />
      <div className="absolute -bottom-40 -right-20 w-[420px] h-[420px] rounded-full blur-[110px]"
        style={{ background: 'rgba(139,92,246,0.10)' }} />
    </div>
    <div className="relative z-10 flex flex-col items-center gap-4">
      <div className="w-10 h-10 rounded-full border-[3px] border-indigo-800 border-t-indigo-400 animate-spin" />
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
        Verificando sesión…
      </p>
    </div>
  </div>
);

/** Protege rutas: redirige a /login si no hay sesión. */
const PrivateRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <AuthLoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />;
  return <>{children}</>;
};

/** Solo accesible para admin. */
const AdminOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAdmin, isLoading, isAuthenticated } = useAuth();
  if (isLoading) return <RoutePageSkeleton />;
  if (!isAuthenticated || !isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
};

/** LM-03: solo administradores principales (gestión de roles). */
const RoleManagerOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { canManageUserRoles, isLoading, isAuthenticated } = useAuth();
  if (isLoading) return <RoutePageSkeleton />;
  if (!isAuthenticated || !canManageUserRoles) return <Navigate to="/configuracion" replace />;
  return <>{children}</>;
};

/** Inicio: operador restringido va directo a gastos permitidos. */
const HomeEntry: React.FC = () => {
  const { isFinancialOperador } = useAuth();
  if (isFinancialOperador) return <Navigate to="/finanzas/gastos" replace />;
  return (
    <SectionGuard section="inicio">
      <Inicio />
    </SectionGuard>
  );
};

const FinanzasHubEntry: React.FC = () => {
  const { isFinancialOperador } = useAuth();
  if (isFinancialOperador) return <Navigate to="/finanzas/gastos" replace />;
  return (
    <SectionGuard section="finanzas">
      <FinanzasHub />
    </SectionGuard>
  );
};

const AppContent: React.FC = () => {
  const { toasts, removeToast } = useRegistrosContext();

  return (
    <>
      <BrowserRouter>
        <Suspense fallback={<RoutePageSkeleton />}>
          <Routes>
            {/* Ruta pública */}
            <Route path="/login" element={<Login />} />

            {/* Rutas protegidas */}
            <Route
              path="/*"
              element={
                <PrivateRoute>
                  <MainLayout>
                    <Suspense fallback={<RoutePageSkeleton />}>
                      <Routes>
                        {/* Dashboard */}
                        <Route path="/" element={<HomeEntry />} />

                        {/* Finanzas */}
                        <Route path="/finanzas" element={<FinanzasHubEntry />} />
                        <Route path="/finanzas/ingresos" element={<SectionGuard section="finanzas_ingresos"><Ingresos /></SectionGuard>} />
                        <Route path="/finanzas/gastos" element={<SectionGuard section="finanzas_gastos"><Gastos /></SectionGuard>} />
                        <Route path="/finanzas/inversiones" element={<SectionGuard section="finanzas_inversiones"><Inversiones /></SectionGuard>} />
                        <Route path="/finanzas/inversiones/utilidad" element={<SectionGuard section="finanzas_inversiones"><InversionesUtilidad /></SectionGuard>} />
                        <Route path="/finanzas/inversiones/generales" element={<SectionGuard section="finanzas_inversiones"><InversionesGenerales /></SectionGuard>} />
                        <Route path="/finanzas/gastos-caja" element={<SectionGuard section="finanzas_caja"><GastosCaja /></SectionGuard>} />
                        <Route path="/finanzas/caja-negocio" element={<SectionGuard section="finanzas_caja"><CajaNegocio /></SectionGuard>} />
                        <Route path="/finanzas/descuentos" element={<SectionGuard section="finanzas"><Descuentos /></SectionGuard>} />
                        <Route path="/finanzas/financiamiento" element={<SectionGuard section="finanzas_financiamiento"><Financiamiento /></SectionGuard>} />
                        <Route path="/finanzas/financiamiento/prestamos" element={<SectionGuard section="finanzas_financiamiento"><FinanciamientoPrestamos /></SectionGuard>} />
                        <Route path="/finanzas/financiamiento/aportes" element={<SectionGuard section="finanzas_financiamiento"><FinanciamientoAportes /></SectionGuard>} />
                        <Route path="/finanzas/prestamos" element={<SectionGuard section="finanzas_financiamiento"><Prestamos /></SectionGuard>} />
                        <Route path="/finanzas/reportes" element={<SectionGuard section="finanzas_reportes"><ReportesHub /></SectionGuard>} />
                        <Route path="/finanzas/resumen" element={<SectionGuard section="finanzas_resumen"><Resumen /></SectionGuard>} />
                        <Route path="/finanzas/caja" element={<SectionGuard section="finanzas_resumen"><Caja /></SectionGuard>} />
                        <Route path="/finanzas/rentabilidad" element={<SectionGuard section="finanzas_inversiones"><RentabilidadEmpresarial /></SectionGuard>} />
                        <Route path="/finanzas/utilidad-operativa" element={<SectionGuard section="finanzas_resumen"><UtilidadOperativa /></SectionGuard>} />
                        <Route path="/finanzas/revision-clasificacion" element={<SectionGuard section="finanzas"><RevisionClasificacion /></SectionGuard>} />
                        <Route path="/finanzas/ia-clasificacion" element={<SectionGuard section="finanzas_ia_clasificacion"><IAClasificacionPage /></SectionGuard>} />

                        {/* Vehículos */}
                        <Route path="/vehiculos" element={<SectionGuard section="vehiculos"><VehiculosHub /></SectionGuard>} />
                        <Route path="/vehiculos/inventario" element={<SectionGuard section="vehiculos"><Inventario /></SectionGuard>} />
                        <Route path="/vehiculos/rentabilidad" element={<SectionGuard section="reportes"><ReportesHub /></SectionGuard>} />
                        <Route path="/vehiculos/:id" element={<SectionGuard section="vehiculos"><VehiculoDetalle /></SectionGuard>} />

                        {/* Operaciones */}
                        <Route path="/operaciones" element={<SectionGuard section="operaciones"><OperacionesHub /></SectionGuard>} />
                        <Route path="/operaciones/mantenimiento" element={<SectionGuard section="operaciones"><Mantenimiento /></SectionGuard>} />
                        <Route path="/operaciones/docs" element={<SectionGuard section="operaciones"><Documentacion /></SectionGuard>} />
                        <Route path="/operaciones/control-global" element={<SectionGuard section="operaciones"><ControlGlobal /></SectionGuard>} />
                        <Route path="/operaciones/tiempo" element={<SectionGuard section="operaciones"><RegistroTiempo /></SectionGuard>} />
                        <Route path="/operaciones/conductores" element={<SectionGuard section="operaciones"><Conductores /></SectionGuard>} />
                        <Route path="/operaciones/pendientes" element={<SectionGuard section="operaciones"><Pendientes /></SectionGuard>} />
                        <Route path="/operaciones/disponibilidad" element={<SectionGuard section="operaciones"><DisponibilidadOperativa /></SectionGuard>} />
                        <Route path="/operaciones/garantias" element={<SectionGuard section="operaciones_garantias"><Garantias /></SectionGuard>} />
                        <Route path="/operaciones/garantias/:id" element={<SectionGuard section="operaciones_garantias"><GarantiaDetalle /></SectionGuard>} />
                        <Route path="/admin/garantias" element={<Navigate to="/operaciones/garantias" replace />} />
                        <Route
                          path="/admin/garantias/:id"
                          element={<Navigate to="/operaciones/garantias" replace />}
                        />

                        {/* Reportes */}
                        <Route path="/reportes" element={<SectionGuard section="reportes"><ReportesHub /></SectionGuard>} />

                        {/* Metas */}
                        <Route path="/metas" element={<SectionGuard section="metas"><Metas /></SectionGuard>} />
                        <Route path="/logros" element={<Navigate to="/metas" replace />} />

                        <Route path="/asistente" element={<SectionGuard section="asistente"><AIPage /></SectionGuard>} />

                        {/* Config */}
                        <Route path="/configuracion" element={<SectionGuard section="configuracion"><Configuracion /></SectionGuard>} />
                        <Route
                          path="/admin/usuarios"
                          element={
                            <RoleManagerOnly>
                              <UsuariosPanel />
                            </RoleManagerOnly>
                          }
                        />
                        <Route
                          path="/admin/historial-sistema"
                          element={
                            <AdminOnly>
                              <HistorialSistema />
                            </AdminOnly>
                          }
                        />
                        <Route
                          path="/admin/conciliacion-subtipos"
                          element={<SubtipoConciliacion />}
                        />
                        <Route
                          path="/admin/devolucion-garantia-preview"
                          element={
                            <AdminOnly>
                              <DevolucionGarantiaPreview />
                            </AdminOnly>
                          }
                        />
                        <Route
                          path="/copilot-debug"
                          element={
                            <AdminOnly>
                              <CopilotDebug />
                            </AdminOnly>
                          }
                        />

                        {/* Catch all */}
                        <Route path="*" element={<Navigate to="/" replace />} />
                      </Routes>
                    </Suspense>
                  </MainLayout>
                </PrivateRoute>
              }
            />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </>
  );
};

const App: React.FC = () => {
  const [showPreloader, setShowPreloader] = useState(true);

  if (showPreloader) {
    return <Preloader onComplete={() => setShowPreloader(false)} />;
  }

  return (
    <AuthProvider>
      <PaymentSettingsProvider>
        <CopilotAuditBootstrap />
        <UndoManagerProvider>
          <RegistrosProvider>
            <AppContent />
          </RegistrosProvider>
        </UndoManagerProvider>
      </PaymentSettingsProvider>
    </AuthProvider>
  );
};

export default App;

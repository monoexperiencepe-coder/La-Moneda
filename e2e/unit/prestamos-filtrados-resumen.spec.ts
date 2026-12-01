import { test, expect } from '@playwright/test';
import type { PrestamoFinanciero, PrestamoFinancieroDetalle, PrestamoFinancieroTramo } from '../../src/data/types';
import { PRESTAMOS_FILTROS_VACIOS, filtrarPrestamosDetalle } from '../../src/utils/prestamosFiltro';
import { calcularPrestamosResumenFiltrado } from '../../src/utils/prestamosFiltradosResumen';
import { calcularPrestamoFinancieroInfo } from '../../src/utils/prestamosFinancierosCalc';

function mkPrestamo(overrides: Partial<PrestamoFinanciero> = {}): PrestamoFinanciero {
  return {
    id: 1,
    empresaId: 'test',
    codigo: 'P-1',
    prestamista: 'Acreedor Demo',
    moneda: 'PEN',
    monedaCapital: 'PEN',
    monedaPago: 'PEN',
    modalidadPago: 'cuota_fija',
    titulo: 'Ref A',
    montoOriginal: 50_000,
    capitalActualEstimado: 50_000,
    tasaAnual: null,
    cuotaFijaMensual: 1_500,
    interesMensualActual: 1_500,
    fechaInicio: '2024-01-01',
    estado: 'activo',
    fechaCancelacion: null,
    requiereTramos: false,
    notas: '',
    observaciones: '',
    createdAt: '',
    ...overrides,
  };
}

function mkDetalle(prestamo: PrestamoFinanciero, tramos: PrestamoFinancieroTramo[] = []): PrestamoFinancieroDetalle {
  return { prestamo, tramos };
}

function mkTramo(overrides: Partial<PrestamoFinancieroTramo> & { id: number }): PrestamoFinancieroTramo {
  const { id, ...rest } = overrides;
  return {
    id,
    prestamoFinancieroId: 1,
    moneda: 'PEN',
    monedaCapital: 'PEN',
    monedaPago: 'PEN',
    modalidadPago: 'cuota_fija',
    desde: '2024-01-01',
    hasta: null,
    capitalReferencial: 50_000,
    tasaAnual: null,
    cuotaFijaMensual: 1_500,
    interesMensual: 1_500,
    evento: 'inicio',
    nota: '',
    orden: 0,
    createdAt: '',
    ...rest,
  };
}

// ── Caso de referencia del propietario ───────────────────────────────────────

test('acreedor con dos préstamos vigentes: capital 80k y cuotas 2.4k', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, capitalActualEstimado: 50_000, interesMensualActual: 1_500 })),
    mkDetalle(
      mkPrestamo({
        id: 2,
        titulo: 'Ref B',
        capitalActualEstimado: 30_000,
        interesMensualActual: 900,
        montoOriginal: 30_000,
      }),
    ),
  ];
  const filtradas = filtrarPrestamosDetalle(detalle, {
    ...PRESTAMOS_FILTROS_VACIOS,
    busqueda: 'Acreedor',
  });
  const r = calcularPrestamosResumenFiltrado(filtradas);
  expect(r.cantidad).toBe(2);
  expect(r.capitalPendiente.pen).toBe(80_000);
  expect(r.capitalPendiente.usd).toBe(0);
  expect(r.cuotasMensuales.pen).toBe(2_400);
  expect(r.cuotasMensuales.usd).toBe(0);
});

test('intereses históricos estimados no reducen capital pendiente', () => {
  const prestamo = mkPrestamo({
    id: 10,
    capitalActualEstimado: 80_000,
    interesMensualActual: 2_400,
    fechaInicio: '2020-01-01',
  });
  const tramos = [mkTramo({ id: 100, interesMensual: 2_400, capitalReferencial: 80_000 })];
  const detalle = [mkDetalle(prestamo, tramos)];
  const calc = calcularPrestamoFinancieroInfo(prestamo, tramos);
  expect(calc.totalInteresPagadoEstimado).toBeGreaterThan(0);
  const r = calcularPrestamosResumenFiltrado(detalle);
  expect(r.capitalPendiente.pen).toBe(80_000);
  expect(r.historicoIntereses.pen).toBe(calc.totalInteresPagadoEstimado);
});

// ── Filtros y búsqueda ───────────────────────────────────────────────────────

test('totales generales sin filtro de búsqueda', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, capitalActualEstimado: 10_000, interesMensualActual: 100 })),
    mkDetalle(
      mkPrestamo({
        id: 2,
        monedaCapital: 'USD',
        monedaPago: 'USD',
        moneda: 'USD',
        capitalActualEstimado: 5_000,
        interesMensualActual: 50,
      }),
    ),
  ];
  const r = calcularPrestamosResumenFiltrado(filtrarPrestamosDetalle(detalle, PRESTAMOS_FILTROS_VACIOS));
  expect(r.cantidad).toBe(2);
  expect(r.capitalPendiente.pen).toBe(10_000);
  expect(r.capitalPendiente.usd).toBe(5_000);
  expect(r.cuotasMensuales.pen).toBe(100);
  expect(r.cuotasMensuales.usd).toBe(50);
});

test('búsqueda sin resultados devuelve ceros', () => {
  const detalle = [mkDetalle(mkPrestamo({ prestamista: 'Uno' }))];
  const filtradas = filtrarPrestamosDetalle(detalle, { ...PRESTAMOS_FILTROS_VACIOS, busqueda: 'ZZZ-inexistente' });
  expect(filtradas.length).toBe(0);
  const r = calcularPrestamosResumenFiltrado(filtradas);
  expect(r.cantidad).toBe(0);
  expect(r.capitalPendiente.pen).toBe(0);
  expect(r.cuotasMensuales.pen).toBe(0);
});

test('restablecer búsqueda recupera totales generales', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, prestamista: 'Alpha', capitalActualEstimado: 1_000, interesMensualActual: 10 })),
    mkDetalle(mkPrestamo({ id: 2, prestamista: 'Beta', capitalActualEstimado: 2_000, interesMensualActual: 20 })),
  ];
  const soloAlpha = filtrarPrestamosDetalle(detalle, { ...PRESTAMOS_FILTROS_VACIOS, busqueda: 'Alpha' });
  expect(calcularPrestamosResumenFiltrado(soloAlpha).capitalPendiente.pen).toBe(1_000);
  const todos = filtrarPrestamosDetalle(detalle, PRESTAMOS_FILTROS_VACIOS);
  expect(calcularPrestamosResumenFiltrado(todos).capitalPendiente.pen).toBe(3_000);
});

// ── Estados ───────────────────────────────────────────────────────────────────

test('cancelados excluidos de capital pendiente y cuotas mensuales', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, estado: 'activo', capitalActualEstimado: 10_000, interesMensualActual: 100 })),
    mkDetalle(
      mkPrestamo({
        id: 2,
        estado: 'cancelado',
        fechaCancelacion: '2024-06-01',
        capitalActualEstimado: 99_999,
        interesMensualActual: 999,
      }),
    ),
  ];
  const r = calcularPrestamosResumenFiltrado(detalle);
  expect(r.cantidad).toBe(2);
  expect(r.capitalPendiente.pen).toBe(10_000);
  expect(r.cuotasMensuales.pen).toBe(100);
  expect(r.historicoIntereses.pen).toBeGreaterThan(0);
});

// ── Devoluciones de capital ───────────────────────────────────────────────────

test('devoluciones de capital por retiro en tramos', () => {
  const prestamo = mkPrestamo({
    id: 3,
    montoOriginal: 50_000,
    capitalActualEstimado: 40_000,
    interesMensualActual: 1_200,
  });
  const tramos = [
    mkTramo({ id: 1, orden: 0, evento: 'inicio', capitalReferencial: 50_000, desde: '2024-01-01' }),
    mkTramo({
      id: 2,
      orden: 1,
      evento: 'retiro_capital',
      capitalReferencial: 40_000,
      desde: '2024-06-01',
      nota: 'Retiro parcial',
    }),
  ];
  const r = calcularPrestamosResumenFiltrado([mkDetalle(prestamo, tramos)]);
  expect(r.historicoCapitalDevuelto.pen).toBe(10_000);
  expect(r.capitalPendiente.pen).toBe(40_000);
});

// ── Precisión y doble conteo ──────────────────────────────────────────────────

test('decimales con redondeo a dos cifras en agregación', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, capitalActualEstimado: 100.333, interesMensualActual: 10.335 })),
    mkDetalle(mkPrestamo({ id: 2, capitalActualEstimado: 200.666, interesMensualActual: 10.334 })),
  ];
  const r = calcularPrestamosResumenFiltrado(detalle);
  expect(r.capitalPendiente.pen).toBe(301);
  expect(r.cuotasMensuales.pen).toBe(20.67);
});

test('sin duplicar por cantidad de tramos en capital pendiente', () => {
  const prestamo = mkPrestamo({ id: 5, capitalActualEstimado: 25_000, interesMensualActual: 500 });
  const tramos = [
    mkTramo({ id: 1, orden: 0, capitalReferencial: 30_000 }),
    mkTramo({ id: 2, orden: 1, capitalReferencial: 25_000, desde: '2024-03-01' }),
  ];
  const r = calcularPrestamosResumenFiltrado([mkDetalle(prestamo, tramos)]);
  expect(r.capitalPendiente.pen).toBe(25_000);
});

test('filtro por estado activo no suma cancelados en cuotas', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, estado: 'activo', interesMensualActual: 100 })),
    mkDetalle(mkPrestamo({ id: 2, estado: 'cancelado', interesMensualActual: 500 })),
  ];
  const activos = filtrarPrestamosDetalle(detalle, { ...PRESTAMOS_FILTROS_VACIOS, estado: 'activo' });
  expect(calcularPrestamosResumenFiltrado(activos).cuotasMensuales.pen).toBe(100);
  expect(calcularPrestamosResumenFiltrado(activos).cantidad).toBe(1);
});
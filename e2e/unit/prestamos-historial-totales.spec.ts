import { test, expect } from '@playwright/test';
import type { PrestamoFinanciero, PrestamoFinancieroDetalle } from '../../src/data/types';
import { PRESTAMOS_FILTROS_VACIOS, filtrarPrestamosDetalle } from '../../src/utils/prestamosFiltro';
import { sumPrestamosHistorialColumnTotals } from '../../src/utils/prestamosHistorialTableTotals';

function mkPrestamo(overrides: Partial<PrestamoFinanciero> = {}): PrestamoFinanciero {
  return {
    id: 1,
    empresaId: 'test',
    codigo: 'P-1',
    prestamista: 'ASB Capital',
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

function mkDetalle(prestamo: PrestamoFinanciero, tramos: PrestamoFinancieroDetalle['tramos'] = []): PrestamoFinancieroDetalle {
  return { prestamo, tramos };
}

test('todos los préstamos: suma columnas monetarias visibles', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, capitalActualEstimado: 50_000, interesMensualActual: 1_500, montoOriginal: 50_000 })),
    mkDetalle(
      mkPrestamo({
        id: 2,
        prestamista: 'Otro',
        capitalActualEstimado: 30_000,
        interesMensualActual: 900,
        montoOriginal: 30_000,
      }),
    ),
  ];
  const t = sumPrestamosHistorialColumnTotals(detalle);
  expect(t.count).toBe(2);
  expect(t.capitalOriginal.pen).toBe(80_000);
  expect(t.capitalActual.pen).toBe(80_000);
  expect(t.cuotaMensual.pen).toBe(2_400);
});

test('búsqueda por prestamista ASB solo suma sus filas', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, prestamista: 'ASB Capital', capitalActualEstimado: 40_000, interesMensualActual: 1_200 })),
    mkDetalle(mkPrestamo({ id: 2, prestamista: 'Banco X', capitalActualEstimado: 10_000, interesMensualActual: 300 })),
  ];
  const filtradas = filtrarPrestamosDetalle(detalle, { ...PRESTAMOS_FILTROS_VACIOS, busqueda: 'ASB' });
  const t = sumPrestamosHistorialColumnTotals(filtradas);
  expect(t.count).toBe(1);
  expect(t.capitalActual.pen).toBe(40_000);
  expect(t.cuotaMensual.pen).toBe(1_200);
});

test('PEN y USD no se mezclan', () => {
  const detalle = [
    mkDetalle(mkPrestamo({ id: 1, interesMensualActual: 100, capitalActualEstimado: 1_000 })),
    mkDetalle(
      mkPrestamo({
        id: 2,
        monedaCapital: 'USD',
        monedaPago: 'USD',
        moneda: 'USD',
        interesMensualActual: 50,
        capitalActualEstimado: 5_000,
        montoOriginal: 5_000,
      }),
    ),
  ];
  const t = sumPrestamosHistorialColumnTotals(detalle);
  expect(t.cuotaMensual.pen).toBe(100);
  expect(t.cuotaMensual.usd).toBe(50);
  expect(t.capitalActual.pen).toBe(1_000);
  expect(t.capitalActual.usd).toBe(5_000);
});

test('sin coincidencias: totales en cero', () => {
  const detalle = [mkDetalle(mkPrestamo({ prestamista: 'ASB' }))];
  const filtradas = filtrarPrestamosDetalle(detalle, { ...PRESTAMOS_FILTROS_VACIOS, busqueda: 'zzz' });
  const t = sumPrestamosHistorialColumnTotals(filtradas);
  expect(t.count).toBe(0);
  expect(t.capitalActual.pen).toBe(0);
  expect(t.cuotaMensual.usd).toBe(0);
});
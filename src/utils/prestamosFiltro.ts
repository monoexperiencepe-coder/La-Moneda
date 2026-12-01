import type {
  ModalidadPagoPrestamo,
  Moneda,
  PrestamoFinancieroDetalle,
  PrestamoFinancieroEstado,
} from '../data/types';
import { matchesSearchQuery } from './recordSearch';

export type PrestamosFiltros = {
  busqueda: string;
  estado: 'todos' | PrestamoFinancieroEstado;
  moneda: 'todos' | Moneda;
  modalidad: 'todos' | ModalidadPagoPrestamo;
};

export const PRESTAMOS_FILTROS_VACIOS: PrestamosFiltros = {
  busqueda: '',
  estado: 'todos',
  moneda: 'todos',
  modalidad: 'todos',
};

/** Coincide con la lógica de filas en `PrestamosRegistroTable` (sin ordenación). */
export function filtrarPrestamosDetalle(
  detalle: PrestamoFinancieroDetalle[],
  filtros: PrestamosFiltros,
): PrestamoFinancieroDetalle[] {
  const q = filtros.busqueda.trim();
  return detalle.filter(({ prestamo: p }) => {
    if (filtros.estado !== 'todos' && p.estado !== filtros.estado) return false;
    if (filtros.moneda !== 'todos' && p.monedaCapital !== filtros.moneda) return false;
    if (filtros.modalidad !== 'todos' && p.modalidadPago !== filtros.modalidad) return false;
    if (q) {
      if (
        !matchesSearchQuery(
          [
            p.id,
            p.codigo,
            p.prestamista,
            p.titulo,
            p.notas,
            p.observaciones,
            p.estado,
            p.monedaCapital,
            p.modalidadPago,
          ],
          q,
        )
      ) {
        return false;
      }
    }
    return true;
  });
}
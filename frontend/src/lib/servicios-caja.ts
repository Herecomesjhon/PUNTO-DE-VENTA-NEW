import { mejorCobro, redondearDinero, type CobroOferta, type Oferta } from '@/lib/ofertas'

/** Tipo de lavado, nivel de suciedad, tamaño… con un cargo extra opcional. */
export interface Variante {
  nombre: string
  extra: number
}

export const LEYENDA_TICKET = '¡Gracias por su compra!'

interface ProductoCaja {
  id: string
  precio: number
  ventaPorPeso?: boolean
  precioAbierto?: boolean
}

interface LineaCaja {
  productoId: string
  cantidad: number
  precio: number
  unidad?: 'pza' | 'kg'
  precioLista?: number
  extra?: number
  precioAcordado?: number
}

/** "Saco · Muy sucio (+$20)". La API arma el mismo texto en backend/src/negocio/servicios.ts. */
export function nombreConOpcion(linea: { nombre: string; opcion?: string; extra?: number; unidad?: string }) {
  const extra = linea.extra ?? 0
  if (!linea.opcion && !(extra > 0)) return linea.nombre
  const monto = Number.isInteger(extra) ? String(extra) : extra.toFixed(2)
  const cargo = extra > 0 ? ` (+$${monto}${linea.unidad === 'kg' ? '/kg' : ''})` : ''
  return `${linea.nombre} · ${linea.opcion || 'Extra'}${cargo}`
}

/** Las ofertas bajan el precio base; el cargo extra se cobra completo. El precio al momento no lleva oferta. */
export function cobrarLinea(
  producto: ProductoCaja | undefined,
  linea: LineaCaja,
  ofertas: Oferta[],
  sucursalId: string,
): CobroOferta {
  const extra = linea.extra ?? 0
  const base = producto?.precioAbierto
    ? (linea.precioAcordado ?? 0)
    : (producto?.precio ?? (linea.precioLista ?? linea.precio) - extra)
  const cobro = mejorCobro(
    linea.productoId,
    base,
    linea.cantidad,
    linea.unidad === 'kg' ? 'kg' : 'pza',
    producto?.precioAbierto ? [] : ofertas,
    sucursalId,
  )
  if (!(extra > 0)) return cobro
  return {
    ...cobro,
    precio: redondearDinero(cobro.precio + extra),
    precioLista: redondearDinero(cobro.precioLista + extra),
    importe: redondearDinero(cobro.importe + linea.cantidad * extra),
  }
}

import { query } from '../db.ts'
import { mejorCobro, type OfertaVenta } from './ofertas.ts'

export interface Variante {
  nombre: string
  extra: number
}

const MAX_VARIANTES = 30
const MAX_PRECIO = 999_999

let listo = false

/** Columnas de servicios, opciones, precio al momento y leyenda del ticket. */
export async function asegurarServicios() {
  if (listo) return
  await query(`
    ALTER TABLE productos
      ADD COLUMN IF NOT EXISTS es_servicio boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS precio_abierto boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS variantes text NOT NULL DEFAULT '[]'
  `)
  await query(`ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS leyenda_ticket text NOT NULL DEFAULT ''`)
  listo = true
}

const redondear = (n: number) => Math.round(n * 100) / 100

/** Monto de caja válido (0 a 999,999); cualquier otra cosa es null. */
export function montoCaja(v: unknown) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= MAX_PRECIO ? redondear(n) : null
}

/** Acepta el arreglo que manda el panel o el texto JSON guardado. */
export function leerVariantes(v: unknown): Variante[] {
  let lista = v
  if (typeof v === 'string') {
    try {
      lista = JSON.parse(v)
    } catch {
      return []
    }
  }
  if (!Array.isArray(lista)) return []
  return lista
    .map((x) => ({
      nombre: typeof x?.nombre === 'string' ? x.nombre.trim().slice(0, 60) : '',
      extra: montoCaja(x?.extra) ?? 0,
    }))
    .filter((x) => x.nombre)
    .slice(0, MAX_VARIANTES)
}

/** "Saco · Muy sucio (+$20)": así sale en ticket, historial y pedidos. */
export function nombreConOpcion(nombre: string, opcion: string, extra: number, unidad: 'pza' | 'kg') {
  if (!opcion && !(extra > 0)) return nombre
  const monto = Number.isInteger(extra) ? String(extra) : extra.toFixed(2)
  const cargo = extra > 0 ? ` (+$${monto}${unidad === 'kg' ? '/kg' : ''})` : ''
  return `${nombre} · ${opcion || 'Extra'}${cargo}`
}

/** Las ofertas bajan el precio base; el cargo extra se cobra completo. */
export function cobroConExtra(
  productoId: string,
  base: number,
  extra: number,
  cantidad: number,
  unidad: 'pza' | 'kg',
  ofertas: OfertaVenta[],
  sucursalId: string,
) {
  const cobro = mejorCobro(productoId, base, cantidad, unidad, ofertas, sucursalId)
  if (!(extra > 0)) return cobro
  return {
    ...cobro,
    precio: redondear(cobro.precio + extra),
    precioLista: redondear(cobro.precioLista + extra),
    importe: redondear(cobro.importe + cantidad * extra),
  }
}

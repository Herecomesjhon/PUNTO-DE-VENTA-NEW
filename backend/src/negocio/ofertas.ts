import { query } from '../db.ts'
import { importeLinea } from './venta-peso.ts'

export type TipoOferta = 'porcentaje' | 'precio' | 'nxm'

export interface OfertaVenta {
  id: string
  nombre: string
  tipo: TipoOferta
  valor: number
  lleva: number
  paga: number
  productoIds: string[]
  desde: string
  hasta: string
  activa: boolean
  sucursalId: string
}

let listo = false

const PERMISOS_OFERTAS = ['ofertas.ver', 'ofertas.crear', 'ofertas.editar', 'ofertas.eliminar']

export async function asegurarOfertas() {
  if (listo) return
  await query(`
    CREATE TABLE IF NOT EXISTS ofertas (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      cuenta_id uuid NOT NULL REFERENCES cuentas (id) ON DELETE CASCADE,
      sucursal_id uuid REFERENCES sucursales (id) ON DELETE CASCADE,
      nombre text NOT NULL,
      tipo text NOT NULL CHECK (tipo IN ('porcentaje', 'precio', 'nxm')),
      valor numeric(12, 2) NOT NULL DEFAULT 0,
      lleva integer NOT NULL DEFAULT 0,
      paga integer NOT NULL DEFAULT 0,
      desde date,
      hasta date,
      activa boolean NOT NULL DEFAULT true,
      creado_en timestamptz NOT NULL DEFAULT now(),
      actualizado_en timestamptz NOT NULL DEFAULT now()
    )
  `)
  await query(`
    CREATE TABLE IF NOT EXISTS oferta_productos (
      oferta_id uuid NOT NULL REFERENCES ofertas (id) ON DELETE CASCADE,
      producto_id uuid NOT NULL REFERENCES productos (id) ON DELETE CASCADE,
      PRIMARY KEY (oferta_id, producto_id)
    )
  `)
  await query(`CREATE INDEX IF NOT EXISTS ofertas_cuenta_idx ON ofertas (cuenta_id)`)
  await query(`ALTER TABLE venta_partidas ADD COLUMN IF NOT EXISTS importe numeric(12, 2)`)
  await query(`ALTER TABLE venta_partidas ADD COLUMN IF NOT EXISTS precio_lista numeric(12, 2)`)
  await query(`ALTER TABLE venta_partidas ADD COLUMN IF NOT EXISTS oferta_nombre text NOT NULL DEFAULT ''`)
  await query(
    `UPDATE usuarios
     SET permisos = ARRAY(SELECT DISTINCT unnest(permisos || $1::text[]))
     WHERE rol IN ('Administrador', 'Gerente')
       AND NOT (permisos @> $1::text[])`,
    [PERMISOS_OFERTAS],
  )
  await query(
    `UPDATE usuarios
     SET permisos = ARRAY(SELECT DISTINCT unnest(permisos || ARRAY['ofertas.ver']::text[]))
     WHERE rol = 'Cajero'
       AND NOT ('ofertas.ver' = ANY (permisos))`,
  )
  listo = true
}

export function fechaMexico(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(fecha)
}

function redondearDinero(n: number) {
  return Math.round(n * 100) / 100
}

function vigente(oferta: OfertaVenta, sucursalId: string, hoy: string) {
  if (!oferta.activa) return false
  if (oferta.sucursalId && oferta.sucursalId !== sucursalId) return false
  if (oferta.desde && hoy < oferta.desde) return false
  if (oferta.hasta && hoy > oferta.hasta) return false
  return true
}

function unidadesQueSePagan(cantidad: number, lleva: number, paga: number) {
  const piezas = Math.max(0, Math.floor(cantidad))
  if (lleva < 2 || paga < 1 || paga >= lleva) return piezas
  const grupos = Math.floor(piezas / lleva)
  return grupos * paga + (piezas % lleva)
}

export function cobroDeLinea(
  precioLista: number,
  cantidad: number,
  unidad: 'pza' | 'kg',
  oferta: OfertaVenta | null,
) {
  const lista = redondearDinero(precioLista)
  const sinOferta = {
    precio: lista,
    importe: importeLinea(cantidad, lista),
    ofertaNombre: '',
    precioLista: lista,
  }
  if (!oferta || !(cantidad > 0)) return sinOferta

  if (oferta.tipo === 'porcentaje') {
    const precio = redondearDinero(lista * (1 - oferta.valor / 100))
    if (!(precio >= 0) || precio >= lista) return sinOferta
    return { precio, importe: importeLinea(cantidad, precio), ofertaNombre: oferta.nombre, precioLista: lista }
  }

  if (oferta.tipo === 'precio') {
    const precio = redondearDinero(oferta.valor)
    if (!(precio > 0) || precio >= lista) return sinOferta
    return { precio, importe: importeLinea(cantidad, precio), ofertaNombre: oferta.nombre, precioLista: lista }
  }

  if (unidad === 'kg') return sinOferta
  const pagan = unidadesQueSePagan(cantidad, oferta.lleva, oferta.paga)
  const importe = redondearDinero(pagan * lista)
  if (importe >= sinOferta.importe) return sinOferta
  return { precio: lista, importe, ofertaNombre: oferta.nombre, precioLista: lista }
}

export function mejorCobro(
  productoId: string,
  precioLista: number,
  cantidad: number,
  unidad: 'pza' | 'kg',
  ofertas: OfertaVenta[],
  sucursalId: string,
) {
  const hoy = fechaMexico()
  let mejor = cobroDeLinea(precioLista, cantidad, unidad, null)
  for (const oferta of ofertas) {
    if (!vigente(oferta, sucursalId, hoy)) continue
    if (!oferta.productoIds.includes(productoId)) continue
    const cobro = cobroDeLinea(precioLista, cantidad, unidad, oferta)
    if (cobro.importe < mejor.importe) mejor = cobro
  }
  return mejor
}

export async function puedeOfertas(usuarioId: string, rol: string, accion: 'ver' | 'crear' | 'editar' | 'eliminar') {
  if (rol === 'Administrador') return true
  const q = await query<{ permisos: string[] }>(`SELECT permisos FROM usuarios WHERE id = $1`, [usuarioId])
  return Boolean(q.rows[0]?.permisos?.includes(`ofertas.${accion}`))
}

export async function ofertasDeCuenta(cuentaId: string): Promise<OfertaVenta[]> {
  await asegurarOfertas()
  const q = await query<{
    id: string
    nombre: string
    tipo: string
    valor: string
    lleva: number
    paga: number
    desde: string | null
    hasta: string | null
    activa: boolean
    sucursal_id: string | null
    producto_ids: string[] | null
  }>(
    `SELECT o.id, o.nombre, o.tipo, o.valor::text, o.lleva, o.paga,
            o.desde::text, o.hasta::text, o.activa, o.sucursal_id,
            COALESCE(array_agg(op.producto_id) FILTER (WHERE op.producto_id IS NOT NULL), '{}') AS producto_ids
     FROM ofertas o
     LEFT JOIN oferta_productos op ON op.oferta_id = o.id
     WHERE o.cuenta_id = $1
     GROUP BY o.id
     ORDER BY o.creado_en DESC`,
    [cuentaId],
  )
  return q.rows.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    tipo: fila.tipo === 'precio' || fila.tipo === 'nxm' ? fila.tipo : 'porcentaje',
    valor: Number(fila.valor),
    lleva: fila.lleva,
    paga: fila.paga,
    productoIds: fila.producto_ids ?? [],
    desde: fila.desde ?? '',
    hasta: fila.hasta ?? '',
    activa: fila.activa,
    sucursalId: fila.sucursal_id ?? '',
  }))
}

import { importePartida } from '@/lib/peso'

export type TipoOferta = 'porcentaje' | 'precio' | 'nxm'

export interface Oferta {
  id: string
  nombre: string
  tipo: TipoOferta
  /** Porcentaje 1–99, o precio especial. En nxm no se usa. */
  valor: number
  lleva: number
  paga: number
  productoIds: string[]
  /** YYYY-MM-DD. Vacío = sin límite. */
  desde: string
  hasta: string
  activa: boolean
  /** Vacío = todas las sucursales. */
  sucursalId: string
}

export interface CobroOferta {
  precio: number
  importe: number
  ofertaNombre: string
  precioLista: number
}

export function fechaMexico(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(fecha)
}

export function redondearDinero(n: number) {
  return Math.round(n * 100) / 100
}

export function ofertaVigente(oferta: Oferta, sucursalId: string, hoy = fechaMexico()) {
  if (!oferta.activa) return false
  if (oferta.sucursalId && oferta.sucursalId !== sucursalId) return false
  if (oferta.desde && hoy < oferta.desde) return false
  if (oferta.hasta && hoy > oferta.hasta) return false
  return true
}

export function textoOferta(oferta: Pick<Oferta, 'tipo' | 'valor' | 'lleva' | 'paga'>) {
  if (oferta.tipo === 'porcentaje') return `${oferta.valor}% de descuento`
  if (oferta.tipo === 'precio') return `Precio especial`
  return `Lleva ${oferta.lleva}, paga ${oferta.paga}`
}

export function estadoOferta(oferta: Oferta, sucursalId: string, hoy = fechaMexico()) {
  if (!oferta.activa) return 'pausada' as const
  if (oferta.sucursalId && sucursalId && oferta.sucursalId !== sucursalId) return 'otra' as const
  if (oferta.desde && hoy < oferta.desde) return 'programada' as const
  if (oferta.hasta && hoy > oferta.hasta) return 'vencida' as const
  return 'vigente' as const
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
  oferta: Oferta | null,
): CobroOferta {
  const lista = redondearDinero(precioLista)
  const sinOferta = {
    precio: lista,
    importe: importePartida(cantidad, lista),
    ofertaNombre: '',
    precioLista: lista,
  }
  if (!oferta || !(cantidad > 0)) return sinOferta

  if (oferta.tipo === 'porcentaje') {
    const precio = redondearDinero(lista * (1 - oferta.valor / 100))
    if (!(precio >= 0) || precio >= lista) return sinOferta
    return { precio, importe: importePartida(cantidad, precio), ofertaNombre: oferta.nombre, precioLista: lista }
  }

  if (oferta.tipo === 'precio') {
    const precio = redondearDinero(oferta.valor)
    if (!(precio > 0) || precio >= lista) return sinOferta
    return { precio, importe: importePartida(cantidad, precio), ofertaNombre: oferta.nombre, precioLista: lista }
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
  ofertas: Oferta[],
  sucursalId: string,
  hoy = fechaMexico(),
) {
  let mejor = cobroDeLinea(precioLista, cantidad, unidad, null)
  for (const oferta of ofertas) {
    if (!ofertaVigente(oferta, sucursalId, hoy)) continue
    if (!oferta.productoIds.includes(productoId)) continue
    const cobro = cobroDeLinea(precioLista, cantidad, unidad, oferta)
    if (cobro.importe < mejor.importe) mejor = cobro
  }
  return mejor
}

export function productoEnOferta(productoId: string, ofertas: Oferta[], sucursalId: string, hoy = fechaMexico()) {
  return ofertas.some(
    (oferta) => ofertaVigente(oferta, sucursalId, hoy) && oferta.productoIds.includes(productoId),
  )
}

export function cobroPartida(partida: { cantidad: number; precio: number; importe?: number }) {
  if (typeof partida.importe === 'number' && Number.isFinite(partida.importe)) return redondearDinero(partida.importe)
  return importePartida(partida.cantidad, partida.precio)
}

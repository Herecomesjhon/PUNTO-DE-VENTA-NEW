import { puede, type Permiso } from '@/stores/negocio'

export type Seccion =
  | 'inicio'
  | 'venta'
  | 'productos'
  | 'conceptos'
  | 'ofertas'
  | 'entradas'
  | 'caducados'
  | 'historial'
  | 'pedidos'
  | 'ganancias'
  | 'usuarios'
  | 'sucursales'
  | 'marca'
  | 'licencia'
  | 'suscripciones'
  | 'descargar'
  | 'nosotros'

const PERMISO_SECCION: Partial<Record<Seccion, Permiso>> = {
  venta: 'ventas.crear',
  productos: 'productos.ver',
  conceptos: 'productos.ver',
  ofertas: 'ofertas.ver',
  entradas: 'entradas.ver',
  caducados: 'perdidas.ver',
  historial: 'historial.ver',
  pedidos: 'historial.ver',
  ganancias: 'ganancias.ver',
  usuarios: 'usuarios.ver',
  sucursales: 'sucursales.ver',
  marca: 'licencia.editar',
  suscripciones: 'licencia.ver',
  licencia: 'licencia.ver',
}

/** Inicio y Nosotros están abiertos para todo el equipo. */
export function puedeVer(seccion: Seccion) {
  const permiso = PERMISO_SECCION[seccion]
  return !permiso || puede(permiso)
}

export function colorCategoria(categoria: string): 'blue' | 'gold' | 'green' {
  const texto = categoria.toLowerCase()
  if (texto.includes('aguas')) return 'green'
  if (texto.includes('agua')) return 'gold'
  return 'blue'
}

/**
 * Conceptos que crea cada negocio y las categorías de productos que agrupan.
 * Este archivo es idéntico en frontend/src/lib y backend/src/negocio: si cambias uno, copia el otro.
 * No importa nada para que sirva igual en ambos lados.
 *
 * Los productos siguen guardando el nombre de su categoría. Una categoría de productos que no está
 * en ningún concepto es "suelta" y desaparece cuando ya no la usa ningún producto.
 */

export interface ConceptoPropio {
  id: string
  nombre: string
  descripcion: string
  icono: string
  categorias: string[]
}

export type OperacionConceptos =
  | { accion: 'crear-concepto'; nombre: string; descripcion: string; icono: string; categorias: string[]; principal: boolean }
  | { accion: 'editar-concepto'; id: string; nombre: string; descripcion: string; icono: string; principal: boolean }
  | { accion: 'eliminar-concepto'; id: string }
  | { accion: 'crear-categoria'; conceptoId: string; nombre: string }
  | { accion: 'editar-categoria'; actual: string; nombre: string; conceptoId: string }
  | { accion: 'eliminar-categoria'; nombre: string; destino: string }

export type AccionConceptos = OperacionConceptos['accion']
export type PermisoConceptos = 'productos.crear' | 'productos.editar' | 'productos.eliminar' | 'licencia.editar'

export interface EstadoConceptos {
  conceptos: ConceptoPropio[]
  /** Concepto principal del negocio: el que se ve debajo de su nombre. */
  giro: string
  /** Una entrada por producto activo. */
  categoriasProductos: string[]
}

export interface ResultadoConceptos {
  conceptos: ConceptoPropio[]
  giro: string
  /** Valor exacto guardado en los productos → nombre nuevo. */
  cambios: { de: string; a: string }[]
}

export const MAX_CONCEPTOS = 30
export const MAX_CATEGORIAS = 60
export const MAX_NOMBRE = 60
const MAX_DESCRIPCION = 120
/** Como mucho lo que cabe en productos.categoria. */
const MAX_CATEGORIA_GUARDADA = 80

export class ErrorConceptos extends Error {
  readonly codigo: number
  constructor(mensaje: string, codigo = 400) {
    super(mensaje)
    this.codigo = codigo
  }
}

const CONTROLES = /[\u0000-\u001f\u007f]/g

export function limpiarNombre(valor: unknown, max = MAX_NOMBRE) {
  if (typeof valor !== 'string') return ''
  return valor.replace(CONTROLES, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()
}

export function claveNombre(nombre: string) {
  return limpiarNombre(nombre, MAX_CATEGORIA_GUARDADA).toLowerCase()
}

export const mismoNombre = (a: string, b: string) => claveNombre(a) === claveNombre(b)

/** Giros genéricos que usaban el registro y las versiones anteriores. */
export function esGiroGenerico(giro: string) {
  return ['', 'otro', 'otro giro', 'comercio'].includes(claveNombre(giro ?? ''))
}

function unicas(nombres: string[]) {
  const vistas = new Set<string>()
  const lista: string[] = []
  for (const n of nombres) {
    const limpio = limpiarNombre(n, MAX_CATEGORIA_GUARDADA)
    const clave = claveNombre(limpio)
    if (!clave || vistas.has(clave)) continue
    vistas.add(clave)
    lista.push(limpio)
  }
  return lista
}

const limpiarIcono = (v: unknown) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : 'caja')

const ICONO_POR_CONCEPTO: Record<string, string> = {
  abarrotes: 'carrito',
  comida: 'comida',
  belleza: 'tijeras',
  ropa: 'ropa',
  papeleria: 'lapiz',
  cafeteria: 'cafe',
  paleteria: 'helado',
  lavanderia: 'lavadora',
}

/**
 * Mientras el negocio no haya tocado sus conceptos (`guardados` null), su giro actual
 * aparece como primer concepto con las categorías que ya usa.
 */
export function conceptosEfectivos(
  guardados: ConceptoPropio[] | null | undefined,
  giro: string,
  categoriasProductos: string[],
  plantilla?: { id: string; descripcion: string } | null,
): ConceptoPropio[] {
  if (guardados) return guardados
  if (esGiroGenerico(giro)) return []
  return [
    {
      id: 'inicial',
      nombre: limpiarNombre(giro, MAX_CATEGORIA_GUARDADA),
      descripcion: plantilla?.descripcion ?? '',
      icono: (plantilla && ICONO_POR_CONCEPTO[plantilla.id]) || 'caja',
      categorias: unicas(categoriasProductos)
        .sort((a, b) => a.localeCompare(b, 'es'))
        .slice(0, MAX_CATEGORIAS),
    },
  ]
}

export function leerConceptos(textoGuardado: string | null | undefined): ConceptoPropio[] | null {
  if (textoGuardado == null) return null
  try {
    const lista: unknown = JSON.parse(textoGuardado)
    if (!Array.isArray(lista)) return []
    return lista
      .filter((c): c is ConceptoPropio => Boolean(c) && typeof c.id === 'string' && typeof c.nombre === 'string')
      .map((c) => ({
        id: c.id,
        nombre: c.nombre,
        descripcion: typeof c.descripcion === 'string' ? c.descripcion : '',
        icono: limpiarIcono(c.icono),
        categorias: Array.isArray(c.categorias) ? unicas(c.categorias.filter((x) => typeof x === 'string')) : [],
      }))
  } catch {
    return []
  }
}

export function conceptoDeCategoria(conceptos: ConceptoPropio[], categoria: string) {
  const clave = claveNombre(categoria)
  return conceptos.find((c) => c.categorias.some((x) => claveNombre(x) === clave))
}

export function categoriasSueltas(conceptos: ConceptoPropio[], categoriasProductos: string[]) {
  const asignadas = new Set(conceptos.flatMap((c) => c.categorias.map(claveNombre)))
  return unicas(categoriasProductos)
    .filter((c) => !asignadas.has(claveNombre(c)))
    .sort((a, b) => a.localeCompare(b, 'es'))
}

export function todasLasCategorias(conceptos: ConceptoPropio[], categoriasProductos: string[]) {
  return unicas([...conceptos.flatMap((c) => c.categorias), ...categoriasProductos])
}

/** Tres letras para los SKU: "Ferretería" → FER. */
export function prefijoDe(nombre: string) {
  const letras = nombre
    .normalize('NFD')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
  return letras.length >= 2 ? letras.slice(0, 3) : 'PRD'
}

export function permisoDe(accion: unknown): PermisoConceptos {
  switch (accion) {
    case 'crear-concepto':
    case 'crear-categoria':
      return 'productos.crear'
    case 'editar-concepto':
    case 'editar-categoria':
      return 'productos.editar'
    case 'eliminar-concepto':
    case 'eliminar-categoria':
      return 'productos.eliminar'
    default:
      throw new ErrorConceptos('No se reconoce ese cambio.')
  }
}

export function aplicarOperacion(
  previo: EstadoConceptos,
  operacion: OperacionConceptos,
  opciones: { nuevoId: () => string; puede: (permiso: PermisoConceptos) => boolean },
): ResultadoConceptos {
  const d = (operacion ?? {}) as unknown as Record<string, unknown>
  if (!opciones.puede(permisoDe(d.accion))) throw new ErrorConceptos('No tienes permiso para hacer este cambio.', 403)

  const conceptos = previo.conceptos.map((c) => ({ ...c, categorias: [...c.categorias] }))
  let giro = previo.giro ?? ''
  const cambios = new Map<string, string>()
  const existentes = todasLasCategorias(conceptos, previo.categoriasProductos)

  const texto = (v: unknown, max = MAX_CATEGORIA_GUARDADA) => limpiarNombre(v, max)
  const buscarCategoria = (nombre: string) => existentes.find((c) => mismoNombre(c, nombre))
  const enUso = (nombre: string) => previo.categoriasProductos.filter((c) => mismoNombre(c, nombre))
  const exigirPrincipal = () => {
    if (!opciones.puede('licencia.editar')) {
      throw new ErrorConceptos('Solo quien administra el negocio puede cambiar el concepto principal.', 403)
    }
  }
  const buscarConcepto = (id: unknown) => {
    const c = conceptos.find((x) => x.id === id)
    if (!c) throw new ErrorConceptos('Ese concepto ya no existe.', 404)
    return c
  }
  const reescribir = (de: string, a: string) => {
    for (const valor of enUso(de)) if (valor !== a) cambios.set(valor, a)
  }
  const agregar = (c: ConceptoPropio, nombre: string) => {
    if (c.categorias.some((x) => mismoNombre(x, nombre))) return
    if (c.categorias.length >= MAX_CATEGORIAS) {
      throw new ErrorConceptos(`Cada concepto admite hasta ${MAX_CATEGORIAS} categorías.`)
    }
    c.categorias.push(nombre)
    reescribir(nombre, nombre)
  }
  const exigirLibre = (nombre: string) => {
    const duenio = conceptoDeCategoria(conceptos, nombre)
    if (duenio) throw new ErrorConceptos(`La categoría "${nombre}" ya está en ${duenio.nombre}.`, 409)
    return buscarCategoria(nombre) ?? nombre
  }
  const nombreConcepto = (id = '') => {
    const nombre = texto(d.nombre, MAX_NOMBRE)
    if (nombre.length < 2) throw new ErrorConceptos('Escribe el nombre del concepto (al menos 2 letras).')
    if (conceptos.some((c) => c.id !== id && mismoNombre(c.nombre, nombre))) {
      throw new ErrorConceptos(`Ya tienes un concepto llamado "${nombre}".`, 409)
    }
    return nombre
  }
  const nombreCategoria = (v: unknown) => {
    const nombre = texto(v)
    if (!nombre) throw new ErrorConceptos('Escribe el nombre de la categoría.')
    return buscarCategoria(nombre) ?? texto(nombre, MAX_NOMBRE)
  }

  switch (d.accion as AccionConceptos) {
    case 'crear-concepto': {
      if (conceptos.length >= MAX_CONCEPTOS) throw new ErrorConceptos(`Puedes tener hasta ${MAX_CONCEPTOS} conceptos.`)
      const c: ConceptoPropio = {
        id: opciones.nuevoId(),
        nombre: nombreConcepto(),
        descripcion: texto(d.descripcion, MAX_DESCRIPCION),
        icono: limpiarIcono(d.icono),
        categorias: [],
      }
      const pedidas = Array.isArray(d.categorias) ? unicas(d.categorias.map((x) => texto(x))) : []
      for (const pedida of pedidas) agregar(c, exigirLibre(nombreCategoria(pedida)))
      conceptos.push(c)
      if (d.principal === true && !mismoNombre(giro, c.nombre)) {
        exigirPrincipal()
        giro = c.nombre
      }
      break
    }

    case 'editar-concepto': {
      const c = buscarConcepto(d.id)
      const eraPrincipal = mismoNombre(giro, c.nombre)
      if (texto(d.nombre) !== c.nombre) c.nombre = nombreConcepto(c.id)
      c.descripcion = texto(d.descripcion, MAX_DESCRIPCION)
      c.icono = limpiarIcono(d.icono)
      const seraPrincipal = typeof d.principal === 'boolean' ? d.principal : eraPrincipal
      if (seraPrincipal && c.nombre !== (eraPrincipal ? texto(giro) : '')) {
        exigirPrincipal()
        giro = c.nombre
      } else if (eraPrincipal && !seraPrincipal) {
        exigirPrincipal()
        giro = ''
      }
      break
    }

    case 'eliminar-concepto': {
      const c = buscarConcepto(d.id)
      if (mismoNombre(giro, c.nombre)) {
        exigirPrincipal()
        giro = ''
      }
      conceptos.splice(conceptos.indexOf(c), 1)
      break
    }

    case 'crear-categoria': {
      const c = buscarConcepto(d.conceptoId)
      agregar(c, exigirLibre(nombreCategoria(d.nombre)))
      break
    }

    case 'editar-categoria': {
      const actual = buscarCategoria(texto(d.actual))
      if (!actual) throw new ErrorConceptos('Esa categoría ya no existe.', 404)
      const pedida = texto(d.nombre)
      if (!pedida) throw new ErrorConceptos('Escribe el nombre de la categoría.')
      const choca = buscarCategoria(pedida)
      if (choca && !mismoNombre(choca, actual)) {
        throw new ErrorConceptos(`Ya existe la categoría "${choca}". Para juntarlas, elimina "${actual}" y mueve sus productos.`, 409)
      }
      const nombre = pedida === actual ? actual : texto(pedida, MAX_NOMBRE)
      const origen = conceptoDeCategoria(conceptos, actual)
      const destino = d.conceptoId ? buscarConcepto(d.conceptoId) : undefined
      if (!destino && !enUso(actual).length) {
        throw new ErrorConceptos('Una categoría sin productos tiene que estar en un concepto.')
      }
      if (origen && origen === destino) {
        origen.categorias = origen.categorias.map((x) => (mismoNombre(x, actual) ? nombre : x))
      } else {
        if (origen) origen.categorias = origen.categorias.filter((x) => !mismoNombre(x, actual))
        if (destino) agregar(destino, nombre)
      }
      reescribir(actual, nombre)
      break
    }

    case 'eliminar-categoria': {
      const actual = buscarCategoria(texto(d.nombre))
      if (!actual) throw new ErrorConceptos('Esa categoría ya no existe.', 404)
      if (enUso(actual).length) {
        const destino = buscarCategoria(texto(d.destino))
        if (!destino || mismoNombre(destino, actual)) {
          throw new ErrorConceptos('Elige a qué categoría pasan sus productos.')
        }
        reescribir(actual, destino)
      }
      const origen = conceptoDeCategoria(conceptos, actual)
      if (origen) origen.categorias = origen.categorias.filter((x) => !mismoNombre(x, actual))
      break
    }
  }

  return { conceptos, giro, cambios: [...cambios].map(([de, a]) => ({ de, a })) }
}

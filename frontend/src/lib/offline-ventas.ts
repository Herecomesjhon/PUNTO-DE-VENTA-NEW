/** Cola de ventas hechas sin red. IndexedDB si está; si no, localStorage. */

const DB = 'ipaletitas-offline'
const STORE = 'ventas'
const CLAVE_LS = 'ipaletitas:offline-ventas'
const VERSION = 1

export interface VentaOfflinePayload {
  partidas: {
    productoId: string
    nombre: string
    cantidad: number
    precio: number
    opcion?: string
    extra?: number
    precioAcordado?: number
  }[]
  metodoPago: string
  recibido: number
  anticipo?: { cliente: string; telefono: string; entrega: string; hora?: string; monto: number }
  pedido?: { cliente: string; telefono: string; entrega: string; hora: string }
  claveCliente?: string
  sucursalId?: string
}

export interface VentaOffline {
  id: string
  creado: string
  payload: VentaOfflinePayload
  intentos: number
  ultimoError?: string
}

function abrirDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('indexeddb'))
  })
}

function leerLs(): VentaOffline[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_LS) ?? '[]') as VentaOffline[]
  } catch {
    return []
  }
}

function guardarLs(lista: VentaOffline[]) {
  localStorage.setItem(CLAVE_LS, JSON.stringify(lista))
}

export async function encolarVentaOffline(payload: VentaOfflinePayload): Promise<VentaOffline> {
  const item: VentaOffline = {
    id: crypto.randomUUID(),
    creado: new Date().toISOString(),
    payload,
    intentos: 0,
  }
  try {
    const db = await abrirDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(item)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    guardarLs([...leerLs(), item])
  }
  return item
}

export async function listarVentasOffline(): Promise<VentaOffline[]> {
  try {
    const db = await abrirDb()
    const lista = await new Promise<VentaOffline[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).getAll()
      req.onsuccess = () => resolve((req.result as VentaOffline[]) ?? [])
      req.onerror = () => reject(req.error)
    })
    db.close()
    return lista.sort((a, b) => a.creado.localeCompare(b.creado))
  } catch {
    return leerLs().sort((a, b) => a.creado.localeCompare(b.creado))
  }
}

export async function quitarVentaOffline(id: string) {
  try {
    const db = await abrirDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    guardarLs(leerLs().filter((v) => v.id !== id))
  }
}

export async function marcarErrorVentaOffline(id: string, mensaje: string) {
  const lista = await listarVentasOffline()
  const item = lista.find((v) => v.id === id)
  if (!item) return
  item.intentos += 1
  item.ultimoError = mensaje
  try {
    const db = await abrirDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(item)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    guardarLs(lista)
  }
}

export function hayRed() {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

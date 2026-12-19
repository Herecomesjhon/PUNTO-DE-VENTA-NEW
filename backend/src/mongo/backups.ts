import { copyFile, mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pool, query } from '../db.ts'
import { mongo } from '../mongo.ts'

export type BackupTipo = 'cuenta' | 'aplicacion'

export interface BackupDoc {
  id: string
  tipo: BackupTipo
  cuentaId?: string
  negocio?: string
  archivo: string
  bytes: number
  estado: 'listo' | 'error'
  creadoEn: Date
  creadoPor: string
  detalle?: string
  offsite?: 'ok' | 'error' | 'omitido'
  offsiteDetalle?: string
}

function col() {
  return mongo().then((db) => db.collection<BackupDoc>('backups'))
}

export function dirBackups() {
  return process.env.BACKUPS_DIR || path.resolve(process.cwd(), 'backups')
}

/** Días que se conservan los JSON en disco y el listado en Mongo. */
export function diasRetencionBackups() {
  const n = Number(process.env.BACKUP_RETENER_DIAS ?? '3')
  return Number.isFinite(n) && n > 0 ? n : 3
}

async function borrarArchivoSiExiste(ruta: string) {
  try {
    await unlink(ruta)
  } catch (e) {
    const codigo = (e as { code?: string } | null)?.code
    if (codigo !== 'ENOENT') throw e
  }
}

/** Borra backups (archivo + meta) con más días que la retención. */
export async function purgarBackupsViejos() {
  const limite = new Date(Date.now() - diasRetencionBackups() * 24 * 60 * 60 * 1000)
  const collection = await col()
  const viejos = await collection.find({ creadoEn: { $lt: limite } }).toArray()
  const offsiteDir = process.env.BACKUP_OFFSITE_DIR?.trim()

  for (const doc of viejos) {
    try {
      await borrarArchivoSiExiste(rutaArchivoBackup(doc.archivo))
    } catch {
      /* archivo ya no está o ruta inválida */
    }
    if (offsiteDir) {
      try {
        await borrarArchivoSiExiste(path.join(offsiteDir, path.basename(doc.archivo)))
      } catch {
        /* offsite opcional */
      }
    }
    await collection.deleteOne({ id: doc.id })
  }

  // JSON huérfanos en la carpeta (sin registro en Mongo).
  const carpeta = dirBackups()
  try {
    const nombres = await readdir(carpeta)
    for (const nombre of nombres) {
      if (!nombre.endsWith('.json')) continue
      const ruta = rutaArchivoBackup(nombre)
      const info = await stat(ruta)
      if (info.mtime < limite) await borrarArchivoSiExiste(ruta)
    }
  } catch (e) {
    const codigo = (e as { code?: string } | null)?.code
    if (codigo !== 'ENOENT') console.error('No se pudieron limpiar archivos de backup:', e)
  }

  return { borrados: viejos.length, limite }
}

export async function obtenerBackup(id: string) {
  return (await col()).findOne({ id })
}

export function rutaArchivoBackup(nombre: string) {
  const base = path.resolve(dirBackups())
  const full = path.resolve(base, path.basename(nombre))
  if (!full.startsWith(base + path.sep) && full !== base) {
    throw new Error('ruta_invalida')
  }
  return full
}

async function exportarCuenta(cuentaId: string) {
  const cuenta = await query(`SELECT * FROM cuentas WHERE id = $1`, [cuentaId])
  if (!cuenta.rows[0]) throw new Error('cuenta_inexistente')

  const [
    medios,
    sucursales,
    usuarios,
    productos,
    existencias,
    entradas,
    perdidas,
    ventas,
    partidas,
    anticipos,
    cobros,
  ] = await Promise.all([
    query(`SELECT * FROM medios_pago WHERE cuenta_id = $1`, [cuentaId]),
    query(`SELECT * FROM sucursales WHERE cuenta_id = $1`, [cuentaId]),
    query(`SELECT * FROM usuarios WHERE cuenta_id = $1`, [cuentaId]),
    query(`SELECT * FROM productos WHERE cuenta_id = $1`, [cuentaId]),
    query(
      `SELECT e.* FROM existencias e
       JOIN productos p ON p.id = e.producto_id
       WHERE p.cuenta_id = $1`,
      [cuentaId],
    ),
    query(`SELECT * FROM entradas WHERE cuenta_id = $1`, [cuentaId]),
    query(`SELECT * FROM perdidas WHERE cuenta_id = $1`, [cuentaId]),
    query(`SELECT * FROM ventas WHERE cuenta_id = $1`, [cuentaId]),
    query(
      `SELECT vp.* FROM venta_partidas vp
       JOIN ventas v ON v.id = vp.venta_id
       WHERE v.cuenta_id = $1`,
      [cuentaId],
    ),
    query(
      `SELECT ap.* FROM anticipo_pagos ap
       JOIN ventas v ON v.id = ap.venta_id
       WHERE v.cuenta_id = $1`,
      [cuentaId],
    ),
    query(`SELECT * FROM cobros WHERE cuenta_id = $1`, [cuentaId]),
  ])

  return {
    version: 1,
    tipo: 'cuenta' as const,
    generadoEn: new Date().toISOString(),
    cuenta: cuenta.rows[0],
    medios_pago: medios.rows,
    sucursales: sucursales.rows,
    usuarios: usuarios.rows,
    productos: productos.rows,
    existencias: existencias.rows,
    entradas: entradas.rows,
    perdidas: perdidas.rows,
    ventas: ventas.rows,
    venta_partidas: partidas.rows,
    anticipo_pagos: anticipos.rows,
    cobros: cobros.rows,
  }
}

async function exportarAplicacion() {
  const tablas = [
    'planes',
    'cuentas',
    'medios_pago',
    'sucursales',
    'usuarios',
    'productos',
    'existencias',
    'entradas',
    'perdidas',
    'ventas',
    'venta_partidas',
    'anticipo_pagos',
    'staff',
    'cobros',
    'bitacora',
    'cupones',
  ]
  const cuerpo: Record<string, unknown> = {
    version: 1,
    tipo: 'aplicacion',
    generadoEn: new Date().toISOString(),
  }
  for (const tabla of tablas) {
    const r = await query(`SELECT * FROM ${tabla}`)
    cuerpo[tabla] = r.rows
  }
  return cuerpo
}

/** Copia a carpeta secundaria y/o POST a URL (offsite). */
export async function enviarOffsite(archivoAbs: string, nombre: string) {
  const resultado: { offsite: BackupDoc['offsite']; offsiteDetalle?: string } = {
    offsite: 'omitido',
  }
  const destDir = process.env.BACKUP_OFFSITE_DIR?.trim()
  const url = process.env.BACKUP_OFFSITE_URL?.trim()
  if (!destDir && !url) return resultado

  const hechos: string[] = []
  try {
    if (destDir) {
      await mkdir(destDir, { recursive: true })
      await copyFile(archivoAbs, path.join(destDir, nombre))
      hechos.push(`dir:${destDir}`)
    }
    if (url) {
      const cuerpo = await readFile(archivoAbs)
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Backup-Filename': nombre,
          ...(process.env.BACKUP_OFFSITE_TOKEN
            ? { Authorization: `Bearer ${process.env.BACKUP_OFFSITE_TOKEN}` }
            : {}),
        },
        body: cuerpo,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      hechos.push('url')
    }
    resultado.offsite = 'ok'
    resultado.offsiteDetalle = hechos.join('+')
  } catch (e) {
    resultado.offsite = 'error'
    resultado.offsiteDetalle = e instanceof Error ? e.message : 'error_offsite'
  }
  return resultado
}

export async function crearBackup(opts: {
  tipo: BackupTipo
  cuentaId?: string
  creadoPor: string
}) {
  const id = crypto.randomUUID()
  const carpeta = dirBackups()
  await mkdir(carpeta, { recursive: true })

  let payload: unknown
  let negocio: string | undefined
  if (opts.tipo === 'cuenta') {
    if (!opts.cuentaId) throw new Error('cuenta_requerida')
    payload = await exportarCuenta(opts.cuentaId)
    negocio = String((payload as { cuenta?: { negocio?: string } }).cuenta?.negocio ?? '')
  } else {
    payload = await exportarAplicacion()
  }

  const nombre = `${opts.tipo}-${opts.cuentaId ?? 'global'}-${id}.json`
  const archivo = path.join(carpeta, nombre)
  const texto = JSON.stringify(payload, null, 2)
  await writeFile(archivo, texto, 'utf8')

  const offsite = await enviarOffsite(archivo, nombre)

  const doc: BackupDoc = {
    id,
    tipo: opts.tipo,
    cuentaId: opts.cuentaId,
    negocio,
    archivo: nombre,
    bytes: Buffer.byteLength(texto),
    estado: 'listo',
    creadoEn: new Date(),
    creadoPor: opts.creadoPor,
    ...offsite,
  }
  await (await col()).insertOne(doc)
  try {
    await purgarBackupsViejos()
  } catch (e) {
    console.error('Backup creado, pero no se pudieron borrar los vencidos:', e)
  }
  return doc
}

export async function listarBackups(cuentaId?: string) {
  await purgarBackupsViejos()
  const filtro = cuentaId ? { cuentaId } : {}
  return (await col()).find(filtro).sort({ creadoEn: -1 }).limit(100).toArray()
}

type Fila = Record<string, unknown>

function filas(payload: Record<string, unknown>, clave: string): Fila[] {
  const v = payload[clave]
  return Array.isArray(v) ? (v as Fila[]) : []
}

async function insertarFilas(
  client: { query: (text: string, params?: unknown[]) => Promise<unknown> },
  tabla: string,
  rows: Fila[],
) {
  for (const row of rows) {
    const cols = Object.keys(row)
    if (!cols.length) continue
    const vals = cols.map((c) => row[c])
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ')
    await client.query(
      `INSERT INTO ${tabla} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders})`,
      vals,
    )
  }
}

export async function restaurarBackup(id: string, opts: { forzarApp?: boolean } = {}) {
  const meta = await obtenerBackup(id)
  if (!meta) throw new Error('backup_inexistente')
  const texto = await readFile(rutaArchivoBackup(meta.archivo), 'utf8')
  const payload = JSON.parse(texto) as Record<string, unknown>
  const tipo = payload.tipo === 'aplicacion' || payload.tipo === 'cuenta' ? payload.tipo : meta.tipo

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    if (tipo === 'cuenta') {
      const cuenta = payload.cuenta as Fila | undefined
      const cuentaId = String(cuenta?.id ?? meta.cuentaId ?? '')
      if (!cuentaId || !cuenta) throw new Error('backup_cuenta_invalido')

      await client.query(`DELETE FROM cuentas WHERE id = $1`, [cuentaId])
      await insertarFilas(client, 'cuentas', [cuenta])
      await insertarFilas(client, 'medios_pago', filas(payload, 'medios_pago'))
      await insertarFilas(client, 'sucursales', filas(payload, 'sucursales'))
      await insertarFilas(client, 'usuarios', filas(payload, 'usuarios'))
      await insertarFilas(client, 'productos', filas(payload, 'productos'))
      await insertarFilas(client, 'existencias', filas(payload, 'existencias'))
      await insertarFilas(client, 'entradas', filas(payload, 'entradas'))
      await insertarFilas(client, 'perdidas', filas(payload, 'perdidas'))
      await insertarFilas(client, 'ventas', filas(payload, 'ventas'))
      await insertarFilas(client, 'venta_partidas', filas(payload, 'venta_partidas'))
      await insertarFilas(client, 'anticipo_pagos', filas(payload, 'anticipo_pagos'))
      await insertarFilas(client, 'cobros', filas(payload, 'cobros'))
    } else {
      if (!opts.forzarApp) throw new Error('restaurar_app_requiere_forzar')
      // Orden: hijos primero al borrar
      const borrar = [
        'anticipo_pagos',
        'venta_partidas',
        'ventas',
        'perdidas',
        'entradas',
        'existencias',
        'productos',
        'usuarios',
        'sucursales',
        'medios_pago',
        'cobros',
        'bitacora',
        'cuentas',
        'cupones',
        'staff',
        // planes se conservan / se reescriben
      ]
      for (const t of borrar) {
        await client.query(`DELETE FROM ${t}`)
      }
      await insertarFilas(client, 'planes', filas(payload, 'planes'))
      await insertarFilas(client, 'cupones', filas(payload, 'cupones'))
      await insertarFilas(client, 'staff', filas(payload, 'staff'))
      await insertarFilas(client, 'cuentas', filas(payload, 'cuentas'))
      await insertarFilas(client, 'medios_pago', filas(payload, 'medios_pago'))
      await insertarFilas(client, 'sucursales', filas(payload, 'sucursales'))
      await insertarFilas(client, 'usuarios', filas(payload, 'usuarios'))
      await insertarFilas(client, 'productos', filas(payload, 'productos'))
      await insertarFilas(client, 'existencias', filas(payload, 'existencias'))
      await insertarFilas(client, 'entradas', filas(payload, 'entradas'))
      await insertarFilas(client, 'perdidas', filas(payload, 'perdidas'))
      await insertarFilas(client, 'ventas', filas(payload, 'ventas'))
      await insertarFilas(client, 'venta_partidas', filas(payload, 'venta_partidas'))
      await insertarFilas(client, 'anticipo_pagos', filas(payload, 'anticipo_pagos'))
      await insertarFilas(client, 'cobros', filas(payload, 'cobros'))
      await insertarFilas(client, 'bitacora', filas(payload, 'bitacora'))
    }

    await client.query('COMMIT')
    return { ok: true as const, tipo, cuentaId: meta.cuentaId, archivo: meta.archivo }
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }
}

export function configBackups() {
  const horas = Number(process.env.BACKUP_AUTO_HORAS ?? '24')
  return {
    automatico: process.env.BACKUP_AUTO !== '0',
    cadaHoras: Number.isFinite(horas) && horas > 0 ? horas : 24,
    retenerDias: diasRetencionBackups(),
    offsiteDir: Boolean(process.env.BACKUP_OFFSITE_DIR?.trim()),
    offsiteUrl: Boolean(process.env.BACKUP_OFFSITE_URL?.trim()),
    dir: dirBackups(),
  }
}

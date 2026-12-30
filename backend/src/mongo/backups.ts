import { access, mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type pg from 'pg'
import { pool, query } from '../db.ts'
import { mongo } from '../mongo.ts'
import { asegurarOfertas } from '../negocio/ofertas.ts'
import { asegurarConceptos } from '../negocio/conceptos-cuenta.ts'
import { asegurarPedidoNota } from '../negocio/pedido-nota.ts'
import { asegurarServicios } from '../negocio/servicios.ts'
import { asegurarVentaPorPeso } from '../negocio/venta-peso.ts'
import { asegurarColumnasMercadoPago } from '../pagos/suscripcion.ts'
import {
  borrarContenido,
  borrarContenidoHuerfano,
  guardarContenido,
  leerContenido,
  prepararContenido,
  type ContenidoGuardado,
} from './backup-almacen.ts'

export type BackupTipo = 'cuenta' | 'aplicacion'

export const AUTOR_AUTOMATICO = 'sistema-auto'
export const AUTOR_ANTES_DE_RESTAURAR = 'antes-de-restaurar'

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
  version?: number
  /** Presente cuando el contenido vive en Mongo. Los backups viejos solo estaban en disco. */
  contenido?: ContenidoGuardado
}

const VERSION = 2

type Fila = Record<string, unknown>

/**
 * Tablas de un negocio, en orden de inserción (padres antes que hijos).
 * Toda tabla nueva que cuelgue de `cuentas` con ON DELETE CASCADE debe ir aquí,
 * o se perderá al restaurar.
 */
const TABLAS_CUENTA: { tabla: string; filtro: string }[] = [
  { tabla: 'medios_pago', filtro: 'cuenta_id = $1' },
  { tabla: 'sucursales', filtro: 'cuenta_id = $1' },
  { tabla: 'usuarios', filtro: 'cuenta_id = $1' },
  { tabla: 'productos', filtro: 'cuenta_id = $1' },
  { tabla: 'existencias', filtro: 'producto_id IN (SELECT id FROM productos WHERE cuenta_id = $1)' },
  { tabla: 'ofertas', filtro: 'cuenta_id = $1' },
  { tabla: 'oferta_productos', filtro: 'oferta_id IN (SELECT id FROM ofertas WHERE cuenta_id = $1)' },
  { tabla: 'entradas', filtro: 'cuenta_id = $1' },
  { tabla: 'perdidas', filtro: 'cuenta_id = $1' },
  { tabla: 'ventas', filtro: 'cuenta_id = $1' },
  { tabla: 'venta_partidas', filtro: 'venta_id IN (SELECT id FROM ventas WHERE cuenta_id = $1)' },
  { tabla: 'anticipo_pagos', filtro: 'venta_id IN (SELECT id FROM ventas WHERE cuenta_id = $1)' },
  { tabla: 'cobros', filtro: 'cuenta_id = $1' },
]

/** Orden de inserción de toda la aplicación. `password_tokens` queda fuera a propósito: son enlaces de un solo uso. */
const TABLAS_APP = [
  'planes',
  'cupones',
  'staff',
  'cuentas',
  ...TABLAS_CUENTA.map((t) => t.tabla),
  'bitacora',
  'codigos_regalo',
]

function col() {
  return mongo().then((db) => db.collection<BackupDoc>('backups'))
}

export function dirBackups() {
  return process.env.BACKUPS_DIR || path.resolve(process.cwd(), 'backups')
}

/** Días que se conservan los backups. */
export function diasRetencionBackups() {
  const n = Number(process.env.BACKUP_RETENER_DIAS ?? '3')
  return Number.isFinite(n) && n > 0 ? n : 3
}

/** Tope de espacio comprimido en Mongo. Atlas gratis da 512 MB y sin espacio no se puede iniciar sesión. */
function maxBytesBackups() {
  const n = Number(process.env.BACKUP_MAX_MB ?? '200')
  return (Number.isFinite(n) && n > 0 ? n : 200) * 1024 * 1024
}

async function borrarArchivoSiExiste(ruta: string) {
  try {
    await unlink(ruta)
  } catch (e) {
    const codigo = (e as { code?: string } | null)?.code
    if (codigo !== 'ENOENT') throw e
  }
}

async function existeArchivo(ruta: string) {
  try {
    await access(ruta)
    return true
  } catch {
    return false
  }
}

async function eliminarBackup(doc: BackupDoc) {
  try {
    await borrarArchivoSiExiste(rutaArchivoBackup(doc.archivo))
  } catch {
    /* archivo ya no está o ruta inválida */
  }
  const offsiteDir = process.env.BACKUP_OFFSITE_DIR?.trim()
  if (offsiteDir) {
    try {
      await borrarArchivoSiExiste(path.join(offsiteDir, path.basename(doc.archivo)))
    } catch {
      /* offsite opcional */
    }
  }
  await (await col()).deleteOne({ id: doc.id })
  await borrarContenido(doc.id)
}

/** Borra backups (contenido + meta) con más días que la retención. */
export async function purgarBackupsViejos(proteger?: string) {
  const limite = new Date(Date.now() - diasRetencionBackups() * 24 * 60 * 60 * 1000)
  const collection = await col()
  const viejos = (await collection.find({ creadoEn: { $lt: limite } }).toArray()).filter(
    (doc) => doc.id !== proteger,
  )
  for (const doc of viejos) await eliminarBackup(doc)

  const vigentes = await collection.find({}, { projection: { id: 1 } }).toArray()
  await borrarContenidoHuerfano(vigentes.map((v) => v.id))

  // JSON huérfanos en la carpeta (sin registro en Mongo).
  try {
    const nombres = await readdir(dirBackups())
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

/** Si no cabe, retira los backups automáticos más viejos. Los manuales no se tocan. */
async function abrirEspacio(necesarios: number, proteger?: string) {
  const max = maxBytesBackups()
  if (necesarios > max) throw new Error('backup_sin_espacio')
  const guardados = await (await col())
    .find({ contenido: { $exists: true } })
    .sort({ creadoEn: 1 })
    .toArray()
  let usados = guardados.reduce((suma, b) => suma + (b.contenido?.bytesComprimidos ?? 0), 0)
  if (usados + necesarios <= max) return

  const retirar: BackupDoc[] = []
  for (const b of guardados) {
    if (usados + necesarios <= max) break
    if (b.creadoPor !== AUTOR_AUTOMATICO || b.id === proteger) continue
    retirar.push(b)
    usados -= b.contenido?.bytesComprimidos ?? 0
  }
  if (usados + necesarios > max) throw new Error('backup_sin_espacio')
  for (const b of retirar) await eliminarBackup(b)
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

export async function backupDisponible(doc: BackupDoc) {
  return Boolean(doc.contenido) || (await existeArchivo(rutaArchivoBackup(doc.archivo)))
}

export async function leerBackup(doc: BackupDoc): Promise<Buffer> {
  if (doc.contenido) return leerContenido(doc.id, doc.contenido)
  try {
    return await readFile(rutaArchivoBackup(doc.archivo))
  } catch (e) {
    if ((e as { code?: string } | null)?.code === 'ENOENT') throw new Error('backup_sin_archivo')
    throw e
  }
}

/** Fecha del último backup automático que de verdad se puede restaurar. */
export async function ultimoBackupAutomatico() {
  const doc = await (await col()).findOne(
    { creadoPor: AUTOR_AUTOMATICO, contenido: { $exists: true } },
    { sort: { creadoEn: -1 } },
  )
  return doc?.creadoEn ?? null
}

async function asegurarEsquema() {
  await asegurarVentaPorPeso()
  await asegurarOfertas()
  await asegurarConceptos()
  await asegurarPedidoNota()
  await asegurarServicios()
  await asegurarColumnasMercadoPago()
  await query(`
    CREATE TABLE IF NOT EXISTS codigos_regalo (
      id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      codigo           text NOT NULL,
      plan_id          plan_id NOT NULL DEFAULT 'basica',
      dias             integer NOT NULL DEFAULT 14 CHECK (dias > 0 AND dias <= 365),
      nota             text NOT NULL DEFAULT '',
      creado_por       text NOT NULL,
      creado_en        timestamptz NOT NULL DEFAULT now(),
      usado_en         timestamptz,
      usado_cuenta_id  uuid REFERENCES cuentas (id) ON DELETE SET NULL,
      usado_correo     text
    )
  `)
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS codigos_regalo_codigo_uidx ON codigos_regalo (upper(codigo))`)
}

/** row_to_json conserva las fechas tipo date como YYYY-MM-DD, sin corrimientos por zona horaria. */
async function leerFilas(client: pg.PoolClient, tabla: string, filtro = 'true', params: unknown[] = []) {
  const r = await client.query<{ fila: Fila }>(
    `SELECT row_to_json(t) AS fila FROM ${tabla} t WHERE ${filtro}`,
    params,
  )
  return r.rows.map((x) => x.fila)
}

/** Lee todas las tablas en una misma foto de la base, aunque entren ventas mientras tanto. */
async function exportar(tipo: BackupTipo, cuentaId?: string) {
  await asegurarEsquema()
  const client = await pool.connect()
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const cuerpo: Record<string, unknown> = { version: VERSION, tipo, generadoEn: new Date().toISOString() }
    if (tipo === 'cuenta') {
      const [cuenta] = await leerFilas(client, 'cuentas', 'id = $1', [cuentaId])
      if (!cuenta) throw new Error('cuenta_inexistente')
      cuerpo.cuenta = cuenta
      for (const { tabla, filtro } of TABLAS_CUENTA) {
        cuerpo[tabla] = await leerFilas(client, tabla, filtro, [cuentaId])
      }
    } else {
      for (const tabla of TABLAS_APP) cuerpo[tabla] = await leerFilas(client, tabla)
    }
    await client.query('COMMIT')
    return cuerpo
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }
}

/** Copia a carpeta secundaria y/o POST a URL (offsite). */
export async function enviarOffsite(cuerpo: Buffer, nombre: string) {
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
      await writeFile(path.join(destDir, path.basename(nombre)), cuerpo)
      hechos.push(`dir:${destDir}`)
    }
    if (url) {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Backup-Filename': nombre,
          ...(process.env.BACKUP_OFFSITE_TOKEN
            ? { Authorization: `Bearer ${process.env.BACKUP_OFFSITE_TOKEN}` }
            : {}),
        },
        body: new Uint8Array(cuerpo),
        signal: AbortSignal.timeout(60_000),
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
  /** Backup que no debe borrarse para hacer espacio (el que se va a restaurar). */
  proteger?: string
}) {
  if (opts.tipo === 'cuenta' && !opts.cuentaId) throw new Error('cuenta_requerida')
  const id = crypto.randomUUID()
  const payload = await exportar(opts.tipo, opts.cuentaId)
  const negocio =
    opts.tipo === 'cuenta' ? String((payload.cuenta as { negocio?: string }).negocio ?? '') : undefined

  const nombre = `${opts.tipo}-${opts.cuentaId ?? 'global'}-${id}.json`
  const texto = JSON.stringify(payload, null, 2)
  const archivo = Buffer.from(texto, 'utf8')
  const { datos, info } = await prepararContenido(texto)

  await purgarBackupsViejos(opts.proteger)
  await abrirEspacio(info.bytesComprimidos, opts.proteger)
  await guardarContenido(id, datos, info)

  // Copia local opcional: solo cuando hay una carpeta configurada, como el volumen de Docker.
  if (process.env.BACKUPS_DIR) {
    try {
      await mkdir(dirBackups(), { recursive: true })
      await writeFile(rutaArchivoBackup(nombre), archivo)
    } catch (e) {
      console.error('Backup guardado en Mongo, pero no se pudo copiar al disco:', e)
    }
  }

  const offsite = await enviarOffsite(archivo, nombre)

  const doc: BackupDoc = {
    id,
    tipo: opts.tipo,
    cuentaId: opts.cuentaId,
    negocio,
    archivo: nombre,
    bytes: archivo.length,
    estado: 'listo',
    creadoEn: new Date(),
    creadoPor: opts.creadoPor,
    version: VERSION,
    contenido: info,
    ...offsite,
  }
  try {
    await (await col()).insertOne(doc)
  } catch (e) {
    await borrarContenido(id).catch(() => undefined)
    throw e
  }
  return doc
}

export async function listarBackups(cuentaId?: string) {
  await purgarBackupsViejos()
  const filtro = cuentaId ? { cuentaId } : {}
  return (await col()).find(filtro).sort({ creadoEn: -1 }).limit(100).toArray()
}

function filas(payload: Record<string, unknown>, clave: string): Fila[] {
  const v = payload[clave]
  return Array.isArray(v) ? (v as Fila[]) : []
}

const q = (columna: string) => `"${columna.replaceAll('"', '""')}"`

/**
 * Inserta en lotes con json_populate_recordset, que convierte bien arreglos, jsonb y fechas.
 * Solo inserta las columnas presentes: las que falten en un backup viejo toman su valor por defecto.
 */
async function insertarFilas(client: pg.PoolClient, tabla: string, rows: Fila[], actualizarPor?: string) {
  if (!rows.length) return
  const existentes = new Set(
    (
      await client.query<{ attname: string }>(
        `SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped`,
        [tabla],
      )
    ).rows.map((c) => c.attname),
  )

  const grupos = new Map<string, { cols: string[]; rows: Fila[] }>()
  for (const row of rows) {
    const cols = Object.keys(row).sort()
    if (!cols.length) continue
    const desconocida = cols.find((c) => !existentes.has(c))
    if (desconocida) throw new Error(`backup_columna_desconocida: ${tabla}.${desconocida}`)
    const clave = cols.join(',')
    const grupo = grupos.get(clave) ?? { cols, rows: [] }
    grupo.rows.push(row)
    grupos.set(clave, grupo)
  }

  for (const { cols, rows: grupo } of grupos.values()) {
    const lista = cols.map(q).join(', ')
    const cambios = cols.filter((c) => c !== actualizarPor).map((c) => `${q(c)} = EXCLUDED.${q(c)}`)
    const conflicto = !actualizarPor
      ? ''
      : ` ON CONFLICT (${q(actualizarPor)}) DO ${cambios.length ? `UPDATE SET ${cambios.join(', ')}` : 'NOTHING'}`
    const tamano = actualizarPor ? grupo.length : 1000
    for (let i = 0; i < grupo.length; i += tamano) {
      await client.query(
        `INSERT INTO ${tabla} (${lista})
         SELECT ${lista} FROM json_populate_recordset(NULL::${tabla}, $1::json)${conflicto}`,
        [JSON.stringify(grupo.slice(i, i + tamano))],
      )
    }
  }
}

/** Un backup v1 no trae ofertas: se conservan las que hay hoy en lugar de borrarlas. */
async function ofertasActuales(client: pg.PoolClient, cuentaId?: string) {
  const filtro = cuentaId ? 'cuenta_id = $1' : 'true'
  const params = cuentaId ? [cuentaId] : []
  return {
    ofertas: await leerFilas(client, 'ofertas', filtro, params),
    oferta_productos: await leerFilas(
      client,
      'oferta_productos',
      `oferta_id IN (SELECT id FROM ofertas WHERE ${filtro})`,
      params,
    ),
  }
}

async function insertarOfertasConservadas(client: pg.PoolClient, datos: Awaited<ReturnType<typeof ofertasActuales>>) {
  for (const o of datos.ofertas) {
    await client.query(
      `INSERT INTO ofertas
       SELECT r.* FROM json_populate_record(NULL::ofertas, $1::json) r
       WHERE EXISTS (SELECT 1 FROM cuentas c WHERE c.id = r.cuenta_id)
         AND (r.sucursal_id IS NULL OR EXISTS (SELECT 1 FROM sucursales s WHERE s.id = r.sucursal_id))`,
      [JSON.stringify(o)],
    )
  }
  await client.query(
    `INSERT INTO oferta_productos (oferta_id, producto_id)
     SELECT r.oferta_id, r.producto_id FROM json_populate_recordset(NULL::oferta_productos, $1::json) r
     WHERE EXISTS (SELECT 1 FROM ofertas o WHERE o.id = r.oferta_id)
       AND EXISTS (SELECT 1 FROM productos p WHERE p.id = r.producto_id)`,
    [JSON.stringify(datos.oferta_productos)],
  )
}

async function insertarDatosCuenta(
  client: pg.PoolClient,
  payload: Record<string, unknown>,
  conservadas: Awaited<ReturnType<typeof ofertasActuales>> | null,
) {
  for (const { tabla } of TABLAS_CUENTA) {
    if (conservadas && (tabla === 'ofertas' || tabla === 'oferta_productos')) continue
    await insertarFilas(client, tabla, filas(payload, tabla))
  }
  if (conservadas) await insertarOfertasConservadas(client, conservadas)
}

/**
 * Los códigos de regalo se combinan: al borrar cuentas su referencia quedó en NULL.
 * Un código ya canjeado nunca vuelve a quedar disponible.
 */
async function restaurarCodigos(
  client: pg.PoolClient,
  actuales: Fila[],
  delBackup: Fila[],
) {
  const ids = new Set(actuales.map((c) => c.id))
  const codigos = new Set(actuales.map((c) => String(c.codigo).toUpperCase()))
  const faltantes = delBackup
    .filter((c) => !ids.has(c.id) && !codigos.has(String(c.codigo).toUpperCase()))
    .map((c) => ({ ...c, usado_cuenta_id: null }))
  await insertarFilas(client, 'codigos_regalo', faltantes)

  for (const c of [...actuales, ...delBackup]) {
    if (!c.usado_en) continue
    await client.query(
      `UPDATE codigos_regalo SET
         usado_en = COALESCE(usado_en, $2::timestamptz),
         usado_correo = COALESCE(usado_correo, $3),
         usado_cuenta_id = COALESCE(usado_cuenta_id, (SELECT id FROM cuentas WHERE id = $4::uuid))
       WHERE id = $1`,
      [c.id, c.usado_en, c.usado_correo ?? null, c.usado_cuenta_id ?? null],
    )
  }
}

async function restaurar(client: pg.PoolClient, tipo: BackupTipo, payload: Record<string, unknown>, cuentaId: string) {
  const traeOfertas = Array.isArray(payload.ofertas)

  if (tipo === 'cuenta') {
    const conservadas = traeOfertas ? null : await ofertasActuales(client, cuentaId)
    const codigos = await leerFilas(client, 'codigos_regalo', 'usado_cuenta_id = $1', [cuentaId])
    const bitacora = await client.query<{ id: string }>(`SELECT id FROM bitacora WHERE cuenta_id = $1`, [cuentaId])

    await client.query(`DELETE FROM cuentas WHERE id = $1`, [cuentaId])
    await insertarFilas(client, 'cuentas', [payload.cuenta as Fila])
    await insertarDatosCuenta(client, payload, conservadas)
    await restaurarCodigos(client, codigos, [])
    // Borrar la cuenta deja en NULL su referencia en la bitácora de admin.
    await client.query(`UPDATE bitacora SET cuenta_id = $1 WHERE id = ANY($2::uuid[])`, [
      cuentaId,
      bitacora.rows.map((x) => x.id),
    ])
    return
  }

  const conservadas = traeOfertas ? null : await ofertasActuales(client)
  const codigos = await leerFilas(client, 'codigos_regalo')

  // Hijos primero. Los planes se actualizan y los códigos de regalo se combinan.
  for (const tabla of [...TABLAS_APP].reverse()) {
    if (tabla === 'planes' || tabla === 'codigos_regalo') continue
    await client.query(`DELETE FROM ${tabla}`)
  }
  await insertarFilas(client, 'planes', filas(payload, 'planes'), 'id')
  for (const tabla of ['cupones', 'staff', 'cuentas']) await insertarFilas(client, tabla, filas(payload, tabla))
  await insertarDatosCuenta(client, payload, conservadas)
  await insertarFilas(client, 'bitacora', filas(payload, 'bitacora'))
  await restaurarCodigos(client, codigos, filas(payload, 'codigos_regalo'))
}

let restaurando = false

export async function restaurarBackup(id: string, opts: { forzarApp?: boolean } = {}) {
  if (restaurando) throw new Error('restauracion_en_curso')
  restaurando = true
  try {
    const meta = await obtenerBackup(id)
    if (!meta) throw new Error('backup_inexistente')
    const tipo = meta.tipo
    if (tipo === 'aplicacion' && !opts.forzarApp) throw new Error('restaurar_app_requiere_forzar')

    const payload = JSON.parse((await leerBackup(meta)).toString('utf8')) as Record<string, unknown>
    const cuenta = payload.cuenta as Fila | undefined
    const cuentaId = String(cuenta?.id ?? '')
    if (payload.tipo !== tipo) throw new Error('backup_invalido')
    if (tipo === 'cuenta' && (!cuentaId || (meta.cuentaId && meta.cuentaId !== cuentaId))) {
      throw new Error('backup_invalido')
    }
    if (tipo === 'aplicacion' && (!Array.isArray(payload.cuentas) || !filas(payload, 'staff').length)) {
      throw new Error('backup_invalido')
    }

    await asegurarEsquema()

    // Copia del estado actual para poder deshacer. Si no se puede crear, no se restaura.
    const hayQueGuardar =
      tipo === 'aplicacion' || (await query(`SELECT 1 FROM cuentas WHERE id = $1`, [cuentaId])).rowCount
    const previo = hayQueGuardar
      ? await crearBackup({
          tipo,
          cuentaId: tipo === 'cuenta' ? cuentaId : undefined,
          creadoPor: AUTOR_ANTES_DE_RESTAURAR,
          proteger: id,
        })
      : null

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('ipaletitas:restaurar'))`)
      await restaurar(client, tipo, payload, cuentaId)
      await client.query('COMMIT')
    } catch (e) {
      await client.query('ROLLBACK')
      throw e
    } finally {
      client.release()
    }
    return {
      ok: true as const,
      tipo,
      cuentaId: meta.cuentaId,
      archivo: meta.archivo,
      respaldoPrevio: previo?.archivo ?? null,
    }
  } finally {
    restaurando = false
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
    almacenamiento: 'mongo',
    maxMb: maxBytesBackups() / (1024 * 1024),
    dir: dirBackups(),
  }
}

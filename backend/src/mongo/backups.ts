import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { query } from '../db.ts'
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
}

function col() {
  return mongo().then((db) => db.collection<BackupDoc>('backups'))
}

function dirBackups() {
  return process.env.BACKUPS_DIR || path.resolve(process.cwd(), 'backups')
}

async function exportarCuenta(cuentaId: string) {
  const cuenta = await query(`SELECT * FROM cuentas WHERE id = $1`, [cuentaId])
  if (!cuenta.rows[0]) throw new Error('cuenta_inexistente')

  const [
    sucursales,
    usuarios,
    productos,
    existencias,
    entradas,
    perdidas,
    ventas,
    partidas,
    anticipos,
  ] = await Promise.all([
    query(`SELECT * FROM sucursales WHERE cuenta_id = $1`, [cuentaId]),
    query(
      `SELECT id, cuenta_id, sucursal_id, nombre, correo, telefono, puesto, fecha_ingreso, rol, activo, permisos, creado_en, actualizado_en
       FROM usuarios WHERE cuenta_id = $1`,
      [cuentaId],
    ),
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
  ])

  return {
    version: 1,
    tipo: 'cuenta' as const,
    generadoEn: new Date().toISOString(),
    cuenta: cuenta.rows[0],
    sucursales: sucursales.rows,
    usuarios: usuarios.rows,
    productos: productos.rows,
    existencias: existencias.rows,
    entradas: entradas.rows,
    perdidas: perdidas.rows,
    ventas: ventas.rows,
    venta_partidas: partidas.rows,
    anticipo_pagos: anticipos.rows,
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
    // Tablas del esquema conocido; no interpolamos entrada de usuario libre.
    const r = await query(`SELECT * FROM ${tabla}`)
    if (tabla === 'usuarios' || tabla === 'staff') {
      cuerpo[tabla] = r.rows.map((row) => {
        const copia = { ...row } as Record<string, unknown>
        delete copia.password_hash
        return copia
      })
    } else {
      cuerpo[tabla] = r.rows
    }
  }
  return cuerpo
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
  }
  await (await col()).insertOne(doc)
  return doc
}

export async function listarBackups(cuentaId?: string) {
  const filtro = cuentaId ? { cuentaId } : {}
  return (await col()).find(filtro).sort({ creadoEn: -1 }).limit(100).toArray()
}

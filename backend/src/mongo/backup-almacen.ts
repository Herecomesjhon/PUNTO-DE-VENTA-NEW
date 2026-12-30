import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import { Binary } from 'mongodb'
import { mongo } from '../mongo.ts'

/**
 * Contenido de los backups en Mongo, fuera del disco efímero de Render.
 * Va comprimido y en trozos para no chocar con el límite de 16 MB por documento.
 */
interface TrozoBackup {
  backupId: string
  n: number
  datos: Binary
  creadoEn: Date
}

export interface ContenidoGuardado {
  trozos: number
  bytesComprimidos: number
  sha256: string
}

const TAMANO_TROZO = 4 * 1024 * 1024

const comprimir = promisify(gzip)
const descomprimir = promisify(gunzip)
const huella = (datos: Buffer) => createHash('sha256').update(datos).digest('hex')

const coleccion = async () => (await mongo()).collection<TrozoBackup>('backups_contenido')

/** Prepara el contenido sin guardarlo todavía, para revisar el espacio antes. */
export async function prepararContenido(texto: string) {
  const datos = await comprimir(Buffer.from(texto, 'utf8'))
  const info: ContenidoGuardado = {
    trozos: Math.max(1, Math.ceil(datos.length / TAMANO_TROZO)),
    bytesComprimidos: datos.length,
    sha256: huella(datos),
  }
  return { datos, info }
}

export async function guardarContenido(backupId: string, datos: Buffer, info: ContenidoGuardado) {
  const col = await coleccion()
  const creadoEn = new Date()
  try {
    for (let n = 0; n < info.trozos; n++) {
      const parte = datos.subarray(n * TAMANO_TROZO, (n + 1) * TAMANO_TROZO)
      await col.insertOne({ backupId, n, datos: new Binary(parte), creadoEn })
    }
  } catch (e) {
    await col.deleteMany({ backupId }).catch(() => undefined)
    throw e
  }
}

export async function leerContenido(backupId: string, info: ContenidoGuardado): Promise<Buffer> {
  const filas = await (await coleccion()).find({ backupId }).sort({ n: 1 }).toArray()
  if (filas.length !== info.trozos) throw new Error('backup_sin_archivo')
  const datos = Buffer.concat(filas.map((f) => Buffer.from(f.datos.buffer.subarray(0, f.datos.length()))))
  if (huella(datos) !== info.sha256) throw new Error('backup_danado')
  return descomprimir(datos)
}

export async function borrarContenido(backupId: string) {
  await (await coleccion()).deleteMany({ backupId })
}

/** Trozos que quedaron sueltos si el proceso murió antes de registrar el backup. */
export async function borrarContenidoHuerfano(vigentes: string[]) {
  await (await coleccion()).deleteMany({
    backupId: { $nin: vigentes },
    creadoEn: { $lt: new Date(Date.now() - 60 * 60 * 1000) },
  })
}

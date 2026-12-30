import { randomUUID } from 'node:crypto'
import { pool, query } from '../db.ts'
import { conceptoDe } from './conceptos-negocio.ts'
import {
  ErrorConceptos,
  aplicarOperacion,
  conceptosEfectivos,
  leerConceptos,
  type OperacionConceptos,
} from './conceptos-propios.ts'

let listo = false

export async function asegurarConceptos() {
  if (listo) return
  await query(`ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS conceptos text`)
  listo = true
}

export function conceptosDeCuenta(guardados: string | null | undefined, giro: string, categorias: string[]) {
  return conceptosEfectivos(leerConceptos(guardados), giro ?? '', categorias, conceptoDe(giro))
}

export async function cambiarConceptos(
  sesion: { id: string; cuentaId: string; correo: string },
  operacion: unknown,
) {
  await asegurarConceptos()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // El candado sobre la cuenta evita que dos cambios simultáneos se pisen.
    const cuenta = (
      await client.query<{ negocio: string; giro: string; conceptos: string | null; titular_correo: string }>(
        `SELECT negocio, giro, conceptos, titular_correo FROM cuentas WHERE id = $1 FOR UPDATE`,
        [sesion.cuentaId],
      )
    ).rows[0]
    if (!cuenta?.negocio?.trim()) throw new ErrorConceptos('Primero activa tu cuenta.', 409)

    const permisos =
      (
        await client.query<{ permisos: string[] | null }>(
          `SELECT permisos FROM usuarios WHERE id = $1 AND cuenta_id = $2`,
          [sesion.id, sesion.cuentaId],
        )
      ).rows[0]?.permisos ?? []
    const esTitular = cuenta.titular_correo.toLowerCase() === sesion.correo.toLowerCase()

    const categorias = (
      await client.query<{ categoria: string }>(
        `SELECT categoria FROM productos WHERE cuenta_id = $1 AND activo`,
        [sesion.cuentaId],
      )
    ).rows.map((p) => p.categoria ?? '')

    const r = aplicarOperacion(
      {
        conceptos: conceptosDeCuenta(cuenta.conceptos, cuenta.giro, categorias),
        giro: cuenta.giro ?? '',
        categoriasProductos: categorias,
      },
      operacion as OperacionConceptos,
      { nuevoId: randomUUID, puede: (p) => esTitular || permisos.includes(p) },
    )

    for (const { de, a } of r.cambios) {
      await client.query(
        `UPDATE productos SET categoria = $3, actualizado_en = now()
         WHERE cuenta_id = $1 AND categoria = $2 AND activo`,
        [sesion.cuentaId, de, a],
      )
    }
    await client.query(`UPDATE cuentas SET conceptos = $2, giro = $3, actualizado_en = now() WHERE id = $1`, [
      sesion.cuentaId,
      JSON.stringify(r.conceptos),
      r.giro,
    ])
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }
}

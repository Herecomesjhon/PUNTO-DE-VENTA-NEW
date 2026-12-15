import { createHash, randomInt } from 'node:crypto'
import { query } from '../db.ts'
import { asegurarTablaPasswordTokens } from './password.ts'
import { enviarCodigoVerificacion } from './correo.ts'

const MINUTOS = 15

/** Por defecto off (registro sin código). Pon EXIGIR_VERIFICACION_CORREO=1 en Render cuando Resend esté listo. */
export function exigirVerificacionCorreo() {
  const v = process.env.EXIGIR_VERIFICACION_CORREO?.trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'on' || v === 'si' || v === 'sí'
}

function hashCodigo(codigo: string) {
  return createHash('sha256').update(codigo.trim()).digest('hex')
}

function generarCodigo6() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

let columnaLista = false

export async function asegurarCorreoVerificado() {
  if (columnaLista) return
  await query(
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS correo_verificado boolean NOT NULL DEFAULT true`,
  )
  await query(`ALTER TABLE usuarios ALTER COLUMN correo_verificado SET DEFAULT false`)
  // Amplía propósitos de password_tokens para códigos de verificación.
  await asegurarTablaPasswordTokens()
  await query(`ALTER TABLE password_tokens DROP CONSTRAINT IF EXISTS password_tokens_proposito_check`)
  await query(
    `ALTER TABLE password_tokens
     ADD CONSTRAINT password_tokens_proposito_check
     CHECK (proposito IN ('recuperar', 'invitar', 'verificar'))`,
  )
  columnaLista = true
}

export async function emitirCodigoVerificacion(usuarioId: string, correo: string) {
  await asegurarCorreoVerificado()
  const codigo = generarCodigo6()
  const vence = new Date(Date.now() + MINUTOS * 60_000)

  await query(
    `UPDATE password_tokens SET usado_en = now()
     WHERE usuario_id = $1 AND proposito = 'verificar' AND usado_en IS NULL`,
    [usuarioId],
  )
  await query(
    `INSERT INTO password_tokens (usuario_id, token_hash, proposito, vence)
     VALUES ($1, $2, 'verificar', $3)`,
    [usuarioId, hashCodigo(codigo), vence.toISOString()],
  )

  const envio = await enviarCodigoVerificacion(correo, codigo)
  return { codigo, envio, vence }
}

export async function consumirCodigoVerificacion(correo: string, codigoPlano: string) {
  await asegurarCorreoVerificado()
  const codigo = codigoPlano.trim().replace(/\s+/g, '')
  if (!/^\d{6}$/.test(codigo)) {
    return { ok: false as const, error: 'El código debe ser de 6 dígitos.' }
  }

  const usuario = await query<{ id: string; correo_verificado: boolean; nombre: string; correo: string }>(
    `SELECT id, correo_verificado, nombre, correo
     FROM usuarios
     WHERE lower(correo) = $1 AND activo
     LIMIT 1`,
    [correo.trim().toLowerCase()],
  )
  const u = usuario.rows[0]
  if (!u) return { ok: false as const, error: 'No encontramos esa cuenta.' }
  if (u.correo_verificado) return { ok: true as const, yaVerificado: true, usuario: u }

  const { rows } = await query<{ id: string; vence: Date; usado_en: Date | null }>(
    `SELECT id, vence, usado_en
     FROM password_tokens
     WHERE usuario_id = $1
       AND proposito = 'verificar'
       AND token_hash = $2
     ORDER BY creado_en DESC
     LIMIT 1`,
    [u.id, hashCodigo(codigo)],
  )
  const fila = rows[0]
  if (!fila || fila.usado_en) {
    return { ok: false as const, error: 'Código incorrecto o ya usado.' }
  }
  if (new Date(fila.vence).getTime() < Date.now()) {
    return { ok: false as const, error: 'El código ya venció. Pide uno nuevo.' }
  }

  await query(`UPDATE password_tokens SET usado_en = now() WHERE id = $1`, [fila.id])
  await query(`UPDATE usuarios SET correo_verificado = true, actualizado_en = now() WHERE id = $1`, [u.id])
  return { ok: true as const, yaVerificado: false, usuario: u }
}

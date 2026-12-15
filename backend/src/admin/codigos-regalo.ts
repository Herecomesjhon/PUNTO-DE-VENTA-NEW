import { query } from '../db.ts'
import { esPlanId, type PlanId } from '../pagos/precios.ts'

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function bloque() {
  return Array.from({ length: 4 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]!).join('')
}

/** Código de regalo: REGALO-XXXX-XXXX (distinto de la clave IPAL-…). */
export function generarCodigoRegalo() {
  return `REGALO-${bloque()}-${bloque()}`
}

export function normalizarCodigo(raw: string) {
  return raw.trim().toUpperCase().replace(/\s+/g, '').replace(/—/g, '-')
}

export async function listarCodigosRegalo(limite = 200) {
  const { rows } = await query<{
    id: string
    codigo: string
    plan_id: string
    dias: number
    nota: string
    creado_por: string
    creado_en: Date
    usado_en: Date | null
    usado_cuenta_id: string | null
    usado_correo: string | null
    negocio: string | null
  }>(
    `SELECT g.id, g.codigo, g.plan_id::text AS plan_id, g.dias, g.nota, g.creado_por, g.creado_en,
            g.usado_en, g.usado_cuenta_id, g.usado_correo, c.negocio
     FROM codigos_regalo g
     LEFT JOIN cuentas c ON c.id = g.usado_cuenta_id
     ORDER BY g.creado_en DESC
     LIMIT $1`,
    [limite],
  )
  return rows.map((r) => ({
    id: r.id,
    codigo: r.codigo,
    planId: r.plan_id,
    dias: r.dias,
    nota: r.nota,
    creadoPor: r.creado_por,
    creadoEn: r.creado_en.toISOString(),
    usadoEn: r.usado_en?.toISOString() ?? null,
    usadoCuentaId: r.usado_cuenta_id,
    usadoCorreo: r.usado_correo,
    usadoNegocio: r.negocio?.trim() || null,
    disponible: !r.usado_en,
  }))
}

export async function crearCodigoRegalo(opts: {
  planId: string
  dias: number
  nota: string
  creadoPor: string
}) {
  if (!esPlanId(opts.planId)) {
    throw new Error('plan_invalido')
  }
  const planId: PlanId = opts.planId
  const dias = Math.min(365, Math.max(1, Math.floor(opts.dias) || 14))
  const nota = opts.nota.trim().slice(0, 200)
  for (let i = 0; i < 8; i++) {
    const codigo = generarCodigoRegalo()
    try {
      const { rows } = await query<{ id: string; codigo: string; plan_id: string; dias: number; creado_en: Date }>(
        `INSERT INTO codigos_regalo (codigo, plan_id, dias, nota, creado_por)
         VALUES ($1, $2::plan_id, $3, $4, $5)
         RETURNING id, codigo, plan_id::text AS plan_id, dias, creado_en`,
        [codigo, planId, dias, nota, opts.creadoPor],
      )
      const r = rows[0]!
      return {
        id: r.id,
        codigo: r.codigo,
        planId: r.plan_id,
        dias: r.dias,
        nota,
        creadoPor: opts.creadoPor,
        creadoEn: r.creado_en.toISOString(),
        usadoEn: null,
        usadoCuentaId: null,
        usadoCorreo: null,
        usadoNegocio: null,
        disponible: true,
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      if (msg.includes('unique') || msg.includes('duplicate')) continue
      throw e
    }
  }
  throw new Error('no_se_pudo_generar_codigo')
}

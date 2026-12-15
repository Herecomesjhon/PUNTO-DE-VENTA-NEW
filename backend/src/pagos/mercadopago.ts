/** Cliente mínimo de Mercado Pago (REST) para suscripciones. */

const API = 'https://api.mercadopago.com'

export function mercadoPagoActivo() {
  return Boolean(process.env.MP_ACCESS_TOKEN?.trim())
}

export function accessToken() {
  const key = process.env.MP_ACCESS_TOKEN?.trim()
  if (!key) throw new Error('mp_no_configurado')
  return key
}

export function frontendUrl() {
  return (process.env.FRONTEND_URL ?? 'http://localhost:5173').replace(/\/+$/, '')
}

export async function mpFetch<T = Record<string, unknown>>(
  ruta: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${API}${ruta}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers ?? {}),
    },
  })
  const texto = await res.text()
  let cuerpo: unknown = {}
  try {
    cuerpo = texto ? JSON.parse(texto) : {}
  } catch {
    cuerpo = { message: texto }
  }
  if (!res.ok) {
    const msg =
      typeof cuerpo === 'object' && cuerpo && 'message' in cuerpo
        ? String((cuerpo as { message: unknown }).message)
        : `Mercado Pago ${res.status}`
    const err = new Error(msg) as Error & { status?: number; body?: unknown }
    err.status = res.status
    err.body = cuerpo
    throw err
  }
  return cuerpo as T
}

export type MpPreapproval = {
  id: string
  status?: string
  init_point?: string
  external_reference?: string
  payer_id?: number
  next_payment_date?: string
  auto_recurring?: {
    transaction_amount?: number | string
    frequency?: number
    frequency_type?: string
    currency_id?: string
  }
  summarized?: {
    charged_quantity?: number | null
    last_charged_date?: string | null
    last_charged_amount?: number | string | null
  }
}

export type MpPayment = {
  id: number | string
  status?: string
  transaction_amount?: number
  external_reference?: string
  metadata?: Record<string, unknown>
  point_of_interaction?: {
    transaction_data?: {
      subscription_id?: string
    }
  }
}

/**
 * WhatsApp de alertas.
 * - Sin claves: el cliente usa wa.me (modo enlace).
 * - Con WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID: Cloud API (Meta).
 */

export function whatsappApiActiva() {
  return Boolean(process.env.WHATSAPP_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim())
}

export function normalizarTelefonoWa(telefono: string): string | null {
  const digitos = telefono.replace(/\D/g, '')
  if (digitos.length === 10) return `52${digitos}`
  if (digitos.length >= 11 && digitos.length <= 15) return digitos
  return null
}

export function enlaceWhatsApp(telefono: string, texto: string): string | null {
  const num = normalizarTelefonoWa(telefono)
  if (!num) return null
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`
}

export async function enviarWhatsAppCloud(telefono: string, texto: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = process.env.WHATSAPP_TOKEN?.trim()
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  if (!token || !phoneId) return { ok: false, error: 'WhatsApp API no configurada.' }

  const to = normalizarTelefonoWa(telefono)
  if (!to) return { ok: false, error: 'Teléfono inválido.' }

  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: texto.slice(0, 4000), preview_url: false },
    }),
  })

  if (!res.ok) {
    const cuerpo = await res.text().catch(() => '')
    console.error('WhatsApp Cloud API:', res.status, cuerpo)
    return { ok: false, error: 'No se pudo enviar por WhatsApp API.' }
  }
  return { ok: true }
}

/** Planes que pueden usar enlace / automático. */
export function planPermiteWhatsAppEnlace(planId: string) {
  return planId === 'doble' || planId === 'doble-especial' || planId === 'especial-super'
}

export function planPermiteWhatsAppAuto(planId: string) {
  return planId === 'doble-especial' || planId === 'especial-super'
}

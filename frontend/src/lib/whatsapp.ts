/** WhatsApp: enlace wa.me y helpers de mensaje. La API oficial vive en el backend. */

/** Normaliza a dígitos con país MX (52) si viene a 10 dígitos. */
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

export function mensajeAlertaInventario(params: {
  negocio: string
  sucursal?: string
  items: { titulo: string; detalle: string }[]
}) {
  const lineas = params.items.slice(0, 8).map((i) => `• ${i.titulo}: ${i.detalle}`)
  const donde = params.sucursal ? ` (${params.sucursal})` : ''
  return [
    `Avisos de inventario — ${params.negocio}${donde}`,
    '',
    ...lineas,
    '',
    'Enviado desde iPaletitas.',
  ].join('\n')
}

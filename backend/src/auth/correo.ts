/** Envío de correo: SMTP si hay config; si no, solo consola (desarrollo / Render sin SMTP). */

export function correoConfigurado() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM)
}

export async function enviarCorreo(opts: {
  para: string
  asunto: string
  texto: string
  html?: string
}): Promise<{ ok: boolean; modo: 'smtp' | 'consola'; error?: string }> {
  if (!correoConfigurado()) {
    console.log(`[correo] (sin SMTP) Para: ${opts.para}`)
    console.log(`[correo] Asunto: ${opts.asunto}`)
    console.log(`[correo] ${opts.texto}`)
    return { ok: true, modo: 'consola' }
  }

  const host = process.env.SMTP_HOST!
  const port = Number(process.env.SMTP_PORT || 587)
  const user = process.env.SMTP_USER || ''
  const pass = process.env.SMTP_PASS || ''
  const from = process.env.SMTP_FROM!
  const secure = process.env.SMTP_SECURE === '1' || port === 465

  try {
    const nodemailer = await import('nodemailer')
    const transport = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass } : undefined,
    })
    await transport.sendMail({
      from,
      to: opts.para,
      subject: opts.asunto,
      text: opts.texto,
      html: opts.html ?? opts.texto.replace(/\n/g, '<br>'),
    })
    return { ok: true, modo: 'smtp' }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'error_smtp'
    console.error('[correo] Falló SMTP:', msg)
    console.log(`[correo] (fallback consola) Para: ${opts.para} · ${opts.texto}`)
    return { ok: false, modo: 'consola', error: msg }
  }
}

export async function enviarCodigoVerificacion(para: string, codigo: string) {
  return enviarCorreo({
    para,
    asunto: 'Tu código de verificación — iPaletitas',
    texto: `Tu código para verificar la cuenta es: ${codigo}\n\nCaduca en 15 minutos. Si no creaste una cuenta en iPaletitas, ignora este mensaje.`,
    html: `<p>Tu código para verificar la cuenta es:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:0.2em;font-family:monospace">${codigo}</p>
<p>Caduca en 15 minutos. Si no creaste una cuenta en iPaletitas, ignora este mensaje.</p>`,
  })
}

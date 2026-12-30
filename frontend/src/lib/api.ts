/** Cliente HTTP de la API. En desarrollo Vite reenvía /api al backend (8788). */

const CLAVE_TOKEN = 'ipaletitas:token'

export type TipoSesionApi = 'usuario' | 'staff'

export interface UsuarioApi {
  id: string
  nombre: string
  correo: string
  rol: string
}

export interface CuentaApi {
  id: string
  activada: boolean
  planId: string
  claveLicencia: string
  suspendida?: boolean
  cancelada?: boolean
}

export interface RespuestaAuth {
  token: string
  tipo: TipoSesionApi
  usuario: UsuarioApi
  cuenta?: CuentaApi
}

/** Estado del panel tal como lo devuelve GET /api/negocio */
export type SnapshotNegocio = Record<string, unknown>

export class ErrorApi extends Error {
  constructor(
    message: string,
    readonly codigo: number,
    readonly datos: Record<string, unknown> = {},
  ) {
    super(message)
    this.name = 'ErrorApi'
  }
}

export function guardarToken(token: string | null) {
  if (token) localStorage.setItem(CLAVE_TOKEN, token)
  else localStorage.removeItem(CLAVE_TOKEN)
}

export function leerToken() {
  return localStorage.getItem(CLAVE_TOKEN)
}

/** Lee el claim `tipo` del JWT sin verificar (solo para enrutar UI). */
export function tipoToken(): 'usuario' | 'staff' | null {
  const token = leerToken()
  if (!token) return null
  try {
    const parte = token.split('.')[1]
    if (!parte) return null
    const json = atob(parte.replace(/-/g, '+').replace(/_/g, '/'))
    const payload = JSON.parse(json) as { tipo?: string }
    if (payload.tipo === 'staff' || payload.tipo === 'usuario') return payload.tipo
  } catch {
    /* token malformado */
  }
  return null
}

type EscuchaSesion = () => void
const escuchasSesionCerrada = new Set<EscuchaSesion>()

/** El panel se suscribe para mandar al login cuando admin expulsa la sesión. */
export function alSesionCerrada(fn: EscuchaSesion) {
  escuchasSesionCerrada.add(fn)
  return () => escuchasSesionCerrada.delete(fn)
}

function avisarSesionCerrada() {
  for (const fn of [...escuchasSesionCerrada]) {
    try {
      fn()
    } catch {
      /* no tumbar el flujo de la petición */
    }
  }
}

function esErrorSesionCerrada(codigo: number, mensaje: string) {
  if (codigo !== 401) return false
  return /sesión|sesion|iniciar sesión|cerrada|vencida|no es válida|no valida/i.test(mensaje)
}

async function pedir<T>(ruta: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const token = leerToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let respuesta: Response
  try {
    respuesta = await fetch(ruta, { ...init, headers })
  } catch {
    throw new ErrorApi(
      'No se pudo conectar con el servidor. ¿Está corriendo la API? (cd backend && npm run dev)',
      0,
    )
  }

  const cuerpo = (await respuesta.json().catch(() => ({}))) as {
    error?: string
    pendienteVerificacion?: boolean
    correo?: string
  }
  if (!respuesta.ok) {
    const mensaje = cuerpo.error || 'Algo salió mal. Intenta de nuevo.'
    if (esErrorSesionCerrada(respuesta.status, mensaje)) {
      guardarToken(null)
      avisarSesionCerrada()
    }
    throw new ErrorApi(mensaje, respuesta.status, cuerpo as Record<string, unknown>)
  }
  return cuerpo as T
}

export type RespuestaRegistro =
  | RespuestaAuth
  | {
      pendienteVerificacion: true
      correo: string
      mensaje: string
      correoEnviado?: boolean
    }

export function registrarApi(correo: string, password: string, nombre?: string, giro?: string) {
  return pedir<RespuestaRegistro>('/api/auth/registro', {
    method: 'POST',
    body: JSON.stringify({ correo, password, nombre: nombre?.trim() || undefined, giro: giro || undefined }),
  })
}

export function verificarCorreoApi(correo: string, codigo: string) {
  return pedir<RespuestaAuth>('/api/auth/verificar-correo', {
    method: 'POST',
    body: JSON.stringify({ correo, codigo }),
  })
}

export function reenviarCodigoApi(correo: string) {
  return pedir<{ ok: boolean; mensaje: string }>('/api/auth/reenviar-codigo', {
    method: 'POST',
    body: JSON.stringify({ correo }),
  })
}

export function loginApi(correo: string, password: string) {
  return pedir<RespuestaAuth>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ correo, password }),
  })
}

export function yoApi() {
  return pedir<Omit<RespuestaAuth, 'token'>>('/api/auth/yo')
}

export function logoutApi() {
  return pedir<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })
}

export function heartbeatApi() {
  return pedir<{ ok: boolean; ahora: string }>('/api/auth/heartbeat', { method: 'POST' })
}

export interface SesionAdminApi {
  jti: string
  tipo: 'usuario' | 'staff'
  usuarioId: string
  correo: string
  nombre: string
  cuentaId: string | null
  negocio: string | null
  ip: string | null
  userAgent: string | null
  creadaEn: string
  ultimoVisto: string
  conectado: boolean
  revocada: boolean
}

export function presenciaAdminApi() {
  return pedir<{
    conectadosAhora: number
    sesionesActivas: number
    porTipo: { usuario: number; staff: number }
    conectados: SesionAdminApi[]
  }>('/api/admin/presencia')
}

export function sesionesAdminApi() {
  return pedir<{ sesiones: SesionAdminApi[] }>('/api/admin/sesiones')
}

export interface CuentaAdminApi {
  id: string
  negocio: string
  titular: string
  correo: string
  telefono: string
  giro: string
  ciudad: string
  planId: string
  ciclo: string
  clave: string
  alta: string
  vence: string
  enPrueba: boolean
  suspendida: boolean
  cancelada: boolean
  garantiaHasta: string | null
  tarjeta: string | null
  tarjetaVence: string | null
  medioPago: string | null
  uso: { sucursales: number; usuarios: number; productos: number }
  ventasMes: number
  ultimoAcceso: string
}

export interface CobroAdminApi {
  id: string
  folio: number
  cuentaId: string
  negocio: string
  concepto: string
  monto: number
  emitido: string
  limite: string
  estado: string
  periodo: string | null
  metodo: string | null
  referencia: string | null
  pagadoEl: string | null
}

export function cuentasAdminApi() {
  return pedir<{ cuentas: CuentaAdminApi[] }>('/api/admin/cuentas')
}

export function cobrosAdminApi() {
  return pedir<{ cobros: CobroAdminApi[] }>('/api/admin/cobros')
}

export interface CodigoRegaloApi {
  id: string
  codigo: string
  planId: string
  dias: number
  nota: string
  creadoPor: string
  creadoEn: string
  usadoEn: string | null
  usadoCuentaId: string | null
  usadoCorreo: string | null
  usadoNegocio: string | null
  disponible: boolean
}

export function codigosRegaloAdminApi() {
  return pedir<{ codigos: CodigoRegaloApi[] }>('/api/admin/codigos-regalo')
}

export function crearCodigoRegaloAdminApi(datos: { planId: string; dias: number; nota?: string }) {
  return pedir<{ codigo: CodigoRegaloApi }>('/api/admin/codigos-regalo', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function revocarSesionAdminApi(jti: string) {
  return pedir<{ ok: boolean }>('/api/admin/sesiones/revocar', {
    method: 'POST',
    body: JSON.stringify({ jti }),
  })
}

export function bajaUsuarioAdminApi(usuarioId: string) {
  return pedir<{ ok: boolean; cerradas: number }>('/api/admin/usuarios/baja', {
    method: 'POST',
    body: JSON.stringify({ usuarioId }),
  })
}

export interface BackupAdminApi {
  id: string
  tipo: 'cuenta' | 'aplicacion'
  cuentaId: string | null
  negocio: string | null
  archivo: string
  bytes: number
  estado: string
  creadoEn: string
  creadoPor: string
  offsite?: 'ok' | 'error' | 'omitido'
  offsiteDetalle?: string | null
  /** false en backups viejos cuyo archivo se perdió al reiniciar el servidor. */
  disponible?: boolean
  enMongo?: boolean
}

export function backupsAdminApi(cuentaId?: string) {
  const q = cuentaId ? `?cuentaId=${encodeURIComponent(cuentaId)}` : ''
  return pedir<{ backups: BackupAdminApi[] }>(`/api/admin/backups${q}`)
}

export function backupsConfigAdminApi() {
  return pedir<{
    config: {
      automatico: boolean
      cadaHoras: number
      retenerDias?: number
      offsiteDir: boolean
      offsiteUrl: boolean
      maxMb?: number
      dir: string
    }
  }>('/api/admin/backups/config')
}

export function crearBackupAdminApi(tipo: 'cuenta' | 'aplicacion', cuentaId?: string) {
  return pedir<{ backup: BackupAdminApi }>('/api/admin/backups', {
    method: 'POST',
    body: JSON.stringify({ tipo, cuentaId }),
  })
}

export async function descargarBackupAdminApi(id: string, nombre: string) {
  const token = leerToken()
  const res = await fetch(`/api/admin/backups/${encodeURIComponent(id)}/descargar`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) {
    const cuerpo = (await res.json().catch(() => ({}))) as { error?: string }
    throw new ErrorApi(cuerpo.error || 'No se pudo descargar el backup.', res.status)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre || `backup-${id}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export function restaurarBackupAdminApi(id: string, forzar = false) {
  return pedir<{ ok: boolean; tipo: string; archivo: string; respaldoPrevio?: string | null }>(
    `/api/admin/backups/${encodeURIComponent(id)}/restaurar`,
    {
      method: 'POST',
      body: JSON.stringify({ forzar }),
    },
  )
}

export function obtenerNegocioApi() {
  return pedir<SnapshotNegocio>('/api/negocio')
}

export function activarLicenciaApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/activar', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function canjearRegaloApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/canjear-regalo', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function terminarTutorialApi() {
  return pedir<SnapshotNegocio>('/api/negocio/tutorial/terminar', { method: 'POST' })
}

export function guardarMarcaApi(marca: {
  logo: string | null
  color: string | null
  iconos?: 'paleta' | 'genericos'
  ambiente?: 'clasico' | 'tinte' | 'vivo'
  mascota?: 'ninguna' | 'pali' | 'cafe'
  leyenda?: string
  negocio?: string
}) {
  return pedir<SnapshotNegocio>('/api/negocio/marca', {
    method: 'PUT',
    body: JSON.stringify(marca),
  })
}

export function quitarMarcaApi() {
  return pedir<SnapshotNegocio>('/api/negocio/marca', { method: 'DELETE' })
}

export function cambiarPlanApi(planId: string, ciclo: string) {
  return pedir<SnapshotNegocio>('/api/negocio/plan', {
    method: 'PUT',
    body: JSON.stringify({ planId, ciclo }),
  })
}

export function cambiarSucursalApi(id: string) {
  return pedir<SnapshotNegocio>('/api/negocio/sucursal-activa', {
    method: 'PUT',
    body: JSON.stringify({ id }),
  })
}

export function crearProductoApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/productos', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function actualizarProductoApi(id: string, datos: unknown) {
  return pedir<SnapshotNegocio>(`/api/negocio/productos/${id}`, {
    method: 'PUT',
    body: JSON.stringify(datos),
  })
}

export function eliminarProductoApi(id: string) {
  return pedir<SnapshotNegocio>(`/api/negocio/productos/${id}`, { method: 'DELETE' })
}

export function registrarEntradaApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/entradas', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function registrarPerdidaApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/perdidas', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function cambiarConceptosApi(operacion: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/conceptos', {
    method: 'POST',
    body: JSON.stringify(operacion),
  })
}

export function crearOfertaApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/ofertas', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function actualizarOfertaApi(id: string, datos: unknown) {
  return pedir<SnapshotNegocio>(`/api/negocio/ofertas/${id}`, {
    method: 'PUT',
    body: JSON.stringify(datos),
  })
}

export function eliminarOfertaApi(id: string) {
  return pedir<SnapshotNegocio>(`/api/negocio/ofertas/${id}`, { method: 'DELETE' })
}

export function registrarVentaApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/ventas', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function guardarWhatsappApi(datos: { avisos: boolean; numero: string }) {
  return pedir<SnapshotNegocio>('/api/negocio/whatsapp', {
    method: 'PUT',
    body: JSON.stringify(datos),
  })
}

export function alertaWhatsappApi(datos: { mensaje: string; telefono?: string }) {
  return pedir<{
    ok: boolean
    modo: 'enviado' | 'enlace' | 'desactivado'
    url?: string
    error?: string
  }>('/api/negocio/whatsapp/alerta', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function cambiarEstadoPedidoApi(ventaId: string, estado: string) {
  return pedir<SnapshotNegocio>(`/api/negocio/ventas/${ventaId}/estado`, {
    method: 'PUT',
    body: JSON.stringify({ estado }),
  })
}

export function abonarAnticipoApi(ventaId: string, datos: unknown) {
  return pedir<SnapshotNegocio>(`/api/negocio/ventas/${ventaId}/abonar`, {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function crearUsuarioApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/usuarios', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function actualizarUsuarioApi(id: string, datos: unknown) {
  return pedir<SnapshotNegocio>(`/api/negocio/usuarios/${id}`, {
    method: 'PUT',
    body: JSON.stringify(datos),
  })
}

export function eliminarUsuarioApi(id: string) {
  return pedir<SnapshotNegocio>(`/api/negocio/usuarios/${id}`, { method: 'DELETE' })
}

export function reactivarUsuarioApi(id: string) {
  return pedir<SnapshotNegocio>(`/api/negocio/usuarios/${id}/reactivar`, { method: 'POST' })
}

export function crearSucursalApi(datos: unknown) {
  return pedir<SnapshotNegocio>('/api/negocio/sucursales', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function invitarUsuarioApi(id: string) {
  return pedir<SnapshotNegocio & { enlaceInvitacion?: string }>(`/api/negocio/usuarios/${id}/invitar`, {
    method: 'POST',
  })
}

export function olvidarPasswordApi(correo: string) {
  return pedir<{ ok: boolean; mensaje: string; enlace?: string }>('/api/auth/olvidar', {
    method: 'POST',
    body: JSON.stringify({ correo }),
  })
}

export function definirPasswordApi(token: string, password: string) {
  return pedir<{ ok: boolean; mensaje: string }>('/api/auth/definir', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  })
}

export function cambiarPasswordApi(actual: string, nueva: string) {
  return pedir<{ ok: boolean }>('/api/auth/cambiar', {
    method: 'PUT',
    body: JSON.stringify({ actual, nueva }),
  })
}

export function estadoPagosApi() {
  return pedir<{ mercadoPago: boolean; stripe?: boolean }>('/api/pagos/estado')
}

export function crearCheckoutApi(datos: unknown) {
  return pedir<{ url: string; preapprovalId?: string; sessionId?: string }>('/api/pagos/checkout', {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}

export function confirmarPagoApi(preapprovalId?: string) {
  return pedir<SnapshotNegocio>('/api/pagos/confirmar', {
    method: 'POST',
    body: JSON.stringify(preapprovalId ? { preapprovalId, sessionId: preapprovalId } : {}),
  })
}

export function portalPagosApi() {
  return pedir<{ url: string }>('/api/pagos/portal', { method: 'POST' })
}

export function sincronizarPagosApi() {
  return pedir<SnapshotNegocio>('/api/pagos/sincronizar', { method: 'POST' })
}

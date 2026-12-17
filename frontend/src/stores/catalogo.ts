export type PlanId = 'basica' | 'doble' | 'doble-especial' | 'especial-super'
export type CicloPago = 'mensual' | 'anual'
export type Limite = 'sucursales' | 'usuarios' | 'productos'

export interface Plan {
  id: PlanId
  nombre: string
  lema: string
  precioMensual: number
  acento: string
  acentoOscuro?: string
  incluyeDe?: string
  destacado?: boolean
  limites: Record<Limite, number> & { historialMeses: number }
  incluye: string[]
}

/** Prueba de las cuentas creadas antes de que la suscripción se pagara al contratar. */
export const DIAS_PRUEBA = 14

/** Semana gratis: días después del primer pago en los que el cliente puede pedir la devolución completa. */
export const DIAS_GARANTIA = 7

/** Días que el cliente sigue entrando después de que vence su licencia (o su prueba) para pagarla. */
export const DIAS_COBRO = 3

/** Los precios de los planes ya incluyen este IVA; el resumen del pago lo desglosa. */
export const IVA = 0.16

/** Plazos a meses sin intereses con tarjeta de crédito, solo en planes anuales. */
export const MESES_SIN_INTERESES = [3, 6, 12] as const

/** Cupones vigentes: descuentan un porcentaje del primer pago; las renovaciones van a precio normal. */
export const CUPONES: Record<string, { porcentaje: number; descripcion: string }> = {
  PALETA10: { porcentaje: 10, descripcion: '10% en tu primer pago' },
  BIENVENIDA15: { porcentaje: 15, descripcion: '15% de bienvenida en tu primer pago' },
}

const DIA = 86_400_000

/** vigente: dentro de su periodo · cobro: venció y corre el plazo para pagar · suspendida: sin acceso. */
export type FaseLicencia = 'vigente' | 'cobro' | 'suspendida'

export function finDeCobro(vence: string) {
  return new Date(new Date(vence).getTime() + DIAS_COBRO * DIA).toISOString()
}

export function faseLicencia(licencia: { vence: string; suspendida?: boolean }, ahora = Date.now()): FaseLicencia {
  if (licencia.suspendida) return 'suspendida'
  if (ahora <= new Date(licencia.vence).getTime()) return 'vigente'
  return ahora < new Date(finDeCobro(licencia.vence)).getTime() ? 'cobro' : 'suspendida'
}

/** Días completos o parciales que le quedan para pagar antes de la suspensión. */
export function diasParaPagar(vence: string, ahora = Date.now()) {
  return Math.max(0, Math.ceil((new Date(finDeCobro(vence)).getTime() - ahora) / DIA))
}

/**
 * Nueva fecha de vencimiento al pagar un periodo. Si paga a tiempo (antes de vencer o dentro del
 * plazo de cobro) el periodo corre desde su vencimiento; si ya estaba suspendida, desde hoy.
 */
export function renovarVencimiento(vence: string, ciclo: CicloPago, ahora = Date.now()) {
  const desde = new Date(ahora >= new Date(finDeCobro(vence)).getTime() ? ahora : new Date(vence).getTime())
  desde.setMonth(desde.getMonth() + (ciclo === 'anual' ? 12 : 1))
  return desde.toISOString()
}

/**
 * Textos de cada plan = lo que la app ya hace + los techos de uso.
 * No se prometen módulos futuros (CFDI, recetario, lealtad, export Excel, etc.).
 */
export const PLANES: Plan[] = [
  {
    id: 'basica',
    nombre: 'Básica',
    lema: 'Para el mostrador que va empezando.',
    precioMensual: 199,
    acento: '#10b981',
    limites: { sucursales: 1, usuarios: 2, productos: 50, historialMeses: 3 },
    incluye: [
      '1 sucursal',
      'Hasta 2 usuarios',
      'Punto de venta (efectivo, tarjeta y transferencia)',
      'Catálogo de hasta 50 productos',
      'Inventario, entradas y caducados a pérdida',
      'Ofertas en el punto de venta',
      'Historial de ventas de los últimos 3 meses',
      'Soporte por correo',
    ],
  },
  {
    id: 'doble',
    nombre: 'Doble',
    lema: 'Para negocios con más movimiento.',
    precioMensual: 399,
    acento: '#3b82f6',
    incluyeDe: 'Básica',
    limites: { sucursales: 2, usuarios: 5, productos: 1000, historialMeses: 12 },
    incluye: [
      'Hasta 2 sucursales',
      'Hasta 5 usuarios',
      'Hasta 1,000 productos',
      'Anticipos en el punto de venta',
      'Alertas de stock bajo y por caducar',
      'Caja offline: cobras sin red y sincronizas después',
      'Avisos por WhatsApp (enlace al dueño)',
      'Historial de ventas de 12 meses',
      'Soporte por correo',
    ],
  },
  {
    id: 'doble-especial',
    nombre: 'Doble Especial',
    lema: 'Para varias sucursales y un equipo con roles.',
    precioMensual: 699,
    acento: '#7c3aed',
    incluyeDe: 'Doble',
    destacado: true,
    limites: { sucursales: 5, usuarios: 15, productos: 3000, historialMeses: 24 },
    incluye: [
      'Hasta 5 sucursales',
      'Hasta 15 usuarios',
      'Roles y permisos por empleado',
      'Marca blanca: logo y colores de tu negocio',
      'Gráficas de ventas en el panel',
      'WhatsApp automático de alertas (con API configurada)',
      'Historial de ventas de 24 meses',
      'Soporte prioritario por correo',
    ],
  },
  {
    id: 'especial-super',
    nombre: 'Especial Super',
    lema: 'El cupo más alto, cerrado para no dejar crecer la base sin tope.',
    precioMensual: 1199,
    acento: '#f59e0b',
    acentoOscuro: '#93c5fd',
    incluyeDe: 'Doble Especial',
    limites: {
      sucursales: 20,
      usuarios: 60,
      productos: 5000,
      historialMeses: 36,
    },
    incluye: [
      'Hasta 20 sucursales',
      'Hasta 60 usuarios',
      'Hasta 5,000 productos',
      'Historial de ventas de 36 meses',
      'Todo Doble Especial: offline, WhatsApp, marca blanca y gráficas',
      'Soporte prioritario por correo',
    ],
  },
]

export const PLAN_RECOMENDADO: PlanId = 'doble-especial'

// Planes de la versión anterior; cada uno pasa al nuevo que conserva sus límites.
const PLANES_ANTERIORES: Record<string, PlanId> = {
  emprendedor: 'basica',
  negocio: 'doble-especial',
  empresarial: 'especial-super',
}

export function migrarPlanId(id: string): PlanId {
  if (PLANES.some((p) => p.id === id)) return id as PlanId
  return PLANES_ANTERIORES[id] ?? 'basica'
}

export function planPorId(id: PlanId) {
  return PLANES.find((p) => p.id === id) ?? PLANES[0]!
}

// En modo oscuro no se usa amarillo: el plan puede definir un acento alterno
export function acentoPlan(plan: Plan, oscuro: boolean) {
  return (oscuro && plan.acentoOscuro) || plan.acento
}

export function precioPlan(plan: Plan, ciclo: CicloPago) {
  return ciclo === 'anual' ? plan.precioMensual * 10 : plan.precioMensual
}

const CLAVE_TOPES = 'ipaletitas:topes-planes'

function cupo(valor: number, uno: string, varios: string) {
  return `Hasta ${valor.toLocaleString('es-MX')} ${valor === 1 ? uno : varios}`
}

/** Reescribe las viñetas de cupo para que la tarjeta coincida con los números. */
export function aplicarTopes(
  plan: Plan,
  limites: Plan['limites'],
) {
  plan.limites = { ...limites }
  const lineas = [
    cupo(limites.sucursales, 'sucursal', 'sucursales'),
    cupo(limites.usuarios, 'usuario', 'usuarios'),
    cupo(limites.productos, 'producto', 'productos'),
    `Historial de ventas de ${limites.historialMeses.toLocaleString('es-MX')} meses`,
  ]
  const resto = plan.incluye.filter(
    (item) => !/sucursal|usuario|producto|historial|ilimitad|sin límite|sin cupo/i.test(item),
  )
  plan.incluye = [...lineas, ...resto]
}

export function guardarTopesPlan(id: PlanId, limites: Plan['limites']) {
  const plan = PLANES.find((p) => p.id === id)
  if (!plan) return
  aplicarTopes(plan, limites)
  const guardados = leerTopes()
  guardados[id] = limites
  localStorage.setItem(CLAVE_TOPES, JSON.stringify(guardados))
}

function leerTopes(): Partial<Record<PlanId, Plan['limites']>> {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_TOPES) ?? '{}')
  } catch {
    return {}
  }
}

for (const plan of PLANES) {
  const guardado = leerTopes()[plan.id]
  if (
    guardado &&
    [guardado.sucursales, guardado.usuarios, guardado.productos, guardado.historialMeses].every(
      (n) => Number.isFinite(n) && n >= 0,
    )
  ) {
    aplicarTopes(plan, guardado)
  }
}

export function generarClave() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bloque = () =>
    Array.from({ length: 4 }, () => letras[Math.floor(Math.random() * letras.length)]).join('')
  return `IPAL-${bloque()}-${bloque()}-${bloque()}`
}

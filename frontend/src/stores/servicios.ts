import type { PlanId } from './catalogo'

/**
 * Servicios del producto separados por plan.
 * Lo que está en false no se promete en marketing ni se habilita en UI.
 *
 * Fuera de alcance (a propósito, como Soft Restaurant sí vende):
 * CFDI, KDS/cocina, mesas/comanda, apps de reparto, reservaciones.
 */
export type ServicioId =
  | 'pos'
  | 'inventario'
  | 'caducados'
  | 'anticipos'
  | 'alertas_panel'
  | 'offline_caja'
  | 'whatsapp_enlace'
  | 'whatsapp_auto'
  | 'roles'
  | 'marca_blanca'
  | 'graficas'
  | 'soporte_prioridad'

export interface ServicioDef {
  id: ServicioId
  etiqueta: string
  detalle: string
}

export const SERVICIOS: ServicioDef[] = [
  { id: 'pos', etiqueta: 'Punto de venta', detalle: 'Cobro en mostrador con ticket' },
  { id: 'inventario', etiqueta: 'Inventario y entradas', detalle: 'Existencias y surtido' },
  { id: 'caducados', etiqueta: 'Caducados a pérdida', detalle: 'Baja por caducidad, daño o merma' },
  { id: 'anticipos', etiqueta: 'Anticipos', detalle: 'Apartados y abonos en caja' },
  { id: 'alertas_panel', etiqueta: 'Alertas en panel', detalle: 'Stock bajo y por caducar' },
  { id: 'offline_caja', etiqueta: 'Caja offline', detalle: 'Vender sin red y sincronizar después' },
  { id: 'whatsapp_enlace', etiqueta: 'WhatsApp (enlace)', detalle: 'Abrir aviso al dueño por WhatsApp' },
  { id: 'whatsapp_auto', etiqueta: 'WhatsApp automático', detalle: 'Envío por API cuando hay claves' },
  { id: 'roles', etiqueta: 'Roles y permisos', detalle: 'Permisos por empleado' },
  { id: 'marca_blanca', etiqueta: 'Marca blanca', detalle: 'Logo y colores del negocio' },
  { id: 'graficas', etiqueta: 'Gráficas de ventas', detalle: 'Tendencias en Inicio e Historial' },
  { id: 'soporte_prioridad', etiqueta: 'Soporte prioritario', detalle: 'Atención preferente por correo' },
]

/** true = incluido desde ese plan hacia arriba (se hereda). */
const DESDE: Record<ServicioId, PlanId> = {
  pos: 'basica',
  inventario: 'basica',
  caducados: 'basica',
  anticipos: 'doble',
  alertas_panel: 'doble',
  offline_caja: 'doble',
  whatsapp_enlace: 'doble',
  whatsapp_auto: 'doble-especial',
  roles: 'doble-especial',
  marca_blanca: 'doble-especial',
  graficas: 'doble-especial',
  soporte_prioridad: 'doble-especial',
}

const ORDEN: PlanId[] = ['basica', 'doble', 'doble-especial', 'especial-super']

function indice(plan: PlanId) {
  return ORDEN.indexOf(plan)
}

export function planTiene(planId: PlanId | null | undefined, servicio: ServicioId): boolean {
  if (!planId) return false
  const desde = DESDE[servicio]
  return indice(planId) >= indice(desde)
}

export function serviciosDelPlan(planId: PlanId): ServicioId[] {
  return SERVICIOS.map((s) => s.id).filter((id) => planTiene(planId, id))
}

/** Filas para la tabla comparativa de planes. */
export function filasComparativaServicios(): { etiqueta: string; valores: (string | boolean)[] }[] {
  return SERVICIOS.map((s) => ({
    etiqueta: s.etiqueta,
    valores: ORDEN.map((plan) => planTiene(plan, s.id)) as (string | boolean)[],
  }))
}

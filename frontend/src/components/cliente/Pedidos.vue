<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Eye, Phone, Plus, Search, ShoppingBag } from '@lucide/vue'
import UiButton from '../ui/Button.vue'
import Encabezado from '../ui/Encabezado.vue'
import Ticket from './Ticket.vue'
import { puedeVer, type Seccion } from './secciones'
import {
  ESTADOS_PEDIDO,
  cambiarEstadoPedido,
  estadoDePedido,
  nombreCliente,
  pedidosOrdenados,
  puede,
  saldoDe,
  type EstadoPedido,
  type Venta,
} from '@/stores/negocio'
import { dinero, fechaDia, fechaYHora, plural } from '@/lib/formato'
import { ahora } from '@/lib/reloj'
import { fechaMexico } from '@/lib/ofertas'

const emit = defineEmits<{ ir: [seccion: Seccion]; cambiarPlan: [] }>()

const NOMBRES: Record<EstadoPedido, { uno: string; varios: string }> = {
  recibida: { uno: 'Recibida', varios: 'Recibidas' },
  en_proceso: { uno: 'En proceso', varios: 'En proceso' },
  lista: { uno: 'Lista', varios: 'Listas' },
  entregada: { uno: 'Entregada', varios: 'Entregadas' },
}

const SIGUIENTE: Partial<Record<EstadoPedido, { estado: EstadoPedido; accion: string }>> = {
  recibida: { estado: 'en_proceso', accion: 'Iniciar' },
  en_proceso: { estado: 'lista', accion: 'Marcar lista' },
  lista: { estado: 'entregada', accion: 'Entregar' },
}

const busqueda = ref('')
const filtro = ref<'todas' | EstadoPedido>('todas')
const ventaVista = ref<Venta | null>(null)
const guardando = ref('')
const errores = ref<Record<string, string>>({})
const menu = ref('')

const puedeMover = computed(() => puede('historial.ver') && puede('ventas.crear'))

const encontradas = computed(() => {
  const texto = busqueda.value.trim().toLowerCase()
  if (!texto) return pedidosOrdenados.value
  return pedidosOrdenados.value.filter((v) => {
    const hay = `${nombreCliente(v)} ${v.telefono || v.anticipo?.telefono || ''} ${v.folio} ${v.partidas.map((p) => p.nombre).join(' ')}`
    return hay.toLowerCase().includes(texto)
  })
})

const conteo = computed(() => {
  const c: Record<EstadoPedido, number> = { recibida: 0, en_proceso: 0, lista: 0, entregada: 0 }
  for (const v of encontradas.value) c[estadoDePedido(v)]++
  return c
})

const hoy = computed(() => fechaMexico(new Date(ahora.value)))

/** Primero lo que falta por entregar, por fecha; las entregadas al final, la más reciente arriba. */
const lista = computed(() => {
  const visibles = encontradas.value.filter((v) => filtro.value === 'todas' || estadoDePedido(v) === filtro.value)
  const abiertas = visibles.filter((v) => estadoDePedido(v) !== 'entregada')
  const cerradas = visibles.filter((v) => estadoDePedido(v) === 'entregada').sort((a, b) => b.fecha.localeCompare(a.fecha))
  return [...abiertas, ...cerradas]
})

function entregaDe(venta: Venta) {
  return (venta.entrega || venta.anticipo?.entrega || '').trim().slice(0, 10)
}

function horaDe(venta: Venta) {
  return (venta.hora || venta.anticipo?.hora || '').trim().slice(0, 5)
}

function atrasado(venta: Venta) {
  const dia = entregaDe(venta)
  return Boolean(dia) && dia < hoy.value && estadoDePedido(venta) !== 'entregada'
}

function telefonoDe(venta: Venta) {
  return (venta.telefono || venta.anticipo?.telefono || '').trim()
}

async function mover(venta: Venta, estado: EstadoPedido) {
  menu.value = ''
  if (guardando.value) return
  guardando.value = venta.id
  errores.value = { ...errores.value, [venta.id]: '' }
  try {
    await cambiarEstadoPedido(venta.id, estado)
  } catch (e) {
    errores.value = { ...errores.value, [venta.id]: e instanceof Error ? e.message : 'No se pudo cambiar el estado.' }
  } finally {
    guardando.value = ''
  }
}

/* ---------- Pestañas con desplazamiento lateral ---------- */
const tira = ref<HTMLElement | null>(null)
const puedeIzq = ref(false)
const puedeDer = ref(false)

function medir() {
  const el = tira.value
  if (!el) return
  puedeIzq.value = el.scrollLeft > 4
  puedeDer.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
}

function desplazar(sentido: 1 | -1) {
  const el = tira.value
  el?.scrollBy({ left: sentido * el.clientWidth * 0.7, behavior: 'smooth' })
}

let observador: ResizeObserver | null = null
onMounted(async () => {
  await nextTick()
  medir()
  if (tira.value) {
    observador = new ResizeObserver(medir)
    observador.observe(tira.value)
  }
})
onBeforeUnmount(() => observador?.disconnect())
</script>

<template>
  <div>
    <Encabezado titulo="Pedidos" descripcion="Pedidos con nombre de cliente. Pásalos de recibidos a entregados conforme avanzan.">
      <UiButton v-if="puedeVer('venta')" @click="emit('ir', 'venta')">
        <Plus class="size-4" />
        Nuevo pedido
      </UiButton>
    </Encabezado>

    <label class="relative mb-4 block">
      <span class="sr-only">Buscar pedido</span>
      <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
      <input v-model="busqueda" class="ip-input pl-10" placeholder="Buscar por cliente, teléfono o Nº de pedido" />
    </label>

    <div class="mb-5 flex items-center gap-2">
      <button
        type="button"
        class="pestana-flecha"
        aria-label="Ver estados anteriores"
        :disabled="!puedeIzq"
        @click="desplazar(-1)"
      >
        <ChevronLeft class="size-5" />
      </button>
      <div ref="tira" class="pestanas" role="group" aria-label="Filtrar por estado" @scroll.passive="medir">
        <button type="button" class="pestana" :aria-pressed="filtro === 'todas'" @click="filtro = 'todas'">
          Todas <span class="pestana-cuenta">{{ encontradas.length }}</span>
        </button>
        <button
          v-for="e in ESTADOS_PEDIDO"
          :key="e"
          type="button"
          class="pestana"
          :aria-pressed="filtro === e"
          @click="filtro = e"
        >
          <span :class="['pestana-punto', `punto-${e}`]" aria-hidden="true" />
          {{ NOMBRES[e].varios }}
          <span class="pestana-cuenta">{{ conteo[e] }}</span>
        </button>
      </div>
      <button
        type="button"
        class="pestana-flecha"
        aria-label="Ver más estados"
        :disabled="!puedeDer"
        @click="desplazar(1)"
      >
        <ChevronRight class="size-5" />
      </button>
    </div>

    <div v-if="!lista.length" class="grid place-items-center rounded-2xl bg-white px-4 py-14 text-center">
      <ShoppingBag class="size-10 text-slate-300" />
      <p class="mt-3 font-semibold text-slate-800">
        {{ busqueda ? 'No hay pedidos que coincidan.' : filtro === 'todas' ? 'Todavía no hay pedidos' : `No hay pedidos en ${NOMBRES[filtro as EstadoPedido].varios.toLowerCase()}` }}
      </p>
      <p v-if="!busqueda && filtro === 'todas'" class="mt-1 max-w-sm text-sm text-slate-500">
        En el punto de venta escribe el nombre del cliente y la fecha de entrega al cobrar. El pedido aparecerá aquí.
      </p>
    </div>

    <ul v-else class="list-none space-y-3 p-0">
      <li v-for="venta in lista" :key="venta.id" class="overflow-hidden rounded-2xl bg-white">
        <div class="flex flex-col sm:flex-row">
          <div class="min-w-0 flex-1 p-4 sm:p-5">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span class="ip-folio font-semibold text-slate-900">Nº {{ venta.folio }}</span>
              <span class="font-semibold [overflow-wrap:anywhere] text-slate-900">{{ nombreCliente(venta) }}</span>
              <button
                v-if="puedeMover"
                type="button"
                :class="['estado', `estado-${estadoDePedido(venta)}`]"
                :aria-expanded="menu === venta.id"
                :aria-label="`Cambiar estado de ${nombreCliente(venta)}, ahora ${NOMBRES[estadoDePedido(venta)].uno}`"
                @click="menu = menu === venta.id ? '' : venta.id"
              >
                <span :class="['pestana-punto', `punto-${estadoDePedido(venta)}`]" aria-hidden="true" />
                {{ NOMBRES[estadoDePedido(venta)].uno }}
              </button>
              <span v-else :class="['estado', `estado-${estadoDePedido(venta)}`]">
                <span :class="['pestana-punto', `punto-${estadoDePedido(venta)}`]" aria-hidden="true" />
                {{ NOMBRES[estadoDePedido(venta)].uno }}
              </span>
            </div>

            <div v-if="menu === venta.id" class="mt-3 flex flex-wrap gap-2" role="group" aria-label="Elegir estado">
              <button
                v-for="e in ESTADOS_PEDIDO"
                :key="e"
                type="button"
                :class="['estado', `estado-${e}`, estadoDePedido(venta) === e && 'estado--actual']"
                :aria-pressed="estadoDePedido(venta) === e"
                :disabled="guardando === venta.id"
                @click="mover(venta, e)"
              >
                {{ NOMBRES[e].uno }}
              </button>
            </div>

            <dl class="mt-3 grid gap-1 text-sm">
              <div class="flex items-center gap-2 text-slate-500">
                <CalendarDays class="size-4 shrink-0" aria-hidden="true" />
                <dt class="w-20 shrink-0">Recibido:</dt>
                <dd class="m-0 text-slate-700 tabular-nums">{{ fechaYHora(venta.fecha) }}</dd>
              </div>
              <div class="flex items-center gap-2" :class="atrasado(venta) ? 'text-rose-700' : 'text-slate-500'">
                <Clock3 class="size-4 shrink-0" aria-hidden="true" />
                <dt class="w-20 shrink-0">Entrega:</dt>
                <dd class="m-0 tabular-nums" :class="atrasado(venta) ? 'font-semibold' : 'text-slate-700'">
                  <template v-if="entregaDe(venta)">{{ fechaDia(entregaDe(venta)) }}</template>
                  <template v-if="horaDe(venta)">, {{ horaDe(venta) }}</template>
                  <template v-if="!entregaDe(venta) && !horaDe(venta)">Sin fecha</template>
                  <template v-if="atrasado(venta)"> · atrasado</template>
                </dd>
              </div>
              <div v-if="telefonoDe(venta)" class="flex items-center gap-2 text-slate-500">
                <Phone class="size-4 shrink-0" aria-hidden="true" />
                <dt class="sr-only">Teléfono</dt>
                <dd class="m-0 tabular-nums">
                  <a :href="`tel:${telefonoDe(venta)}`" class="text-slate-700 hover:underline">{{ telefonoDe(venta) }}</a>
                </dd>
              </div>
            </dl>
            <p class="mt-2 line-clamp-2 text-xs text-slate-500">
              {{ venta.partidas.map((p) => p.nombre).join(', ') }}
            </p>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:w-60 sm:flex-col sm:items-end sm:justify-center sm:border-t-0 sm:border-l sm:px-5">
            <div class="sm:text-right">
              <p class="text-xs text-slate-500">{{ plural(venta.partidas.length, 'artículo', 'artículos') }}</p>
              <p class="ip-cifra text-2xl text-slate-900">{{ dinero(venta.total) }}</p>
              <p v-if="saldoDe(venta) > 0" class="text-sm font-semibold text-amber-700 tabular-nums">
                Por cobrar {{ dinero(saldoDe(venta)) }}
              </p>
              <p v-else class="text-sm font-semibold text-emerald-700">{{ venta.anticipo ? 'Liquidado' : 'Pagado' }}</p>
            </div>
            <div class="flex flex-wrap justify-end gap-2">
              <UiButton variant="outline" size="sm" @click="ventaVista = venta">
                <Eye class="size-4" />
                Ver
              </UiButton>
              <UiButton
                v-if="SIGUIENTE[estadoDePedido(venta)] && puedeMover"
                size="sm"
                :disabled="guardando === venta.id"
                @click="mover(venta, SIGUIENTE[estadoDePedido(venta)]!.estado)"
              >
                {{ guardando === venta.id ? 'Guardando…' : SIGUIENTE[estadoDePedido(venta)]!.accion }}
              </UiButton>
            </div>
          </div>
        </div>
        <p v-if="errores[venta.id]" class="border-t border-rose-100 bg-rose-50 px-4 py-2 text-sm text-rose-700" role="alert">
          {{ errores[venta.id] }}
        </p>
      </li>
    </ul>

    <p v-if="lista.some((v) => saldoDe(v) > 0)" class="mt-4 text-sm text-slate-500">
      Para cobrar un saldo pendiente, entra a Punto de venta y abre Anticipos.
    </p>

    <Ticket v-if="ventaVista" :venta="ventaVista" @cerrar="ventaVista = null" />
  </div>
</template>

<style scoped>
.pestanas {
  display: flex;
  flex: 1;
  min-width: 0;
  gap: 0.5rem;
  overflow-x: auto;
  padding: 0.15rem;
  scrollbar-width: none;
}

.pestanas::-webkit-scrollbar {
  display: none;
}

.pestana,
.estado {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 0.4rem;
  border: 0;
  border-radius: 9999px;
  background: var(--hoja);
  color: var(--tinta-2);
  font: inherit;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.pestana {
  min-height: 2.5rem;
  padding: 0.35rem 0.9rem;
  font-size: 0.875rem;
  box-shadow: inset 0 0 0 1px var(--linea);
}

.pestana[aria-pressed='true'] {
  background: color-mix(in oklab, var(--marca-500) 14%, var(--hoja));
  color: var(--marca-800);
  box-shadow: inset 0 0 0 1.5px var(--marca-400);
}

.pestana:focus-visible,
.estado:focus-visible,
.pestana-flecha:focus-visible {
  outline: 3px solid var(--marca-400);
  outline-offset: 2px;
}

.pestana-cuenta {
  font-variant-numeric: tabular-nums;
  color: var(--tinta-3, var(--tinta-2));
}

.pestana[aria-pressed='true'] .pestana-cuenta {
  color: inherit;
}

.pestana-punto {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 9999px;
}

.punto-recibida {
  background: #3b82f6;
}
.punto-en_proceso {
  background: #d97706;
}
.punto-lista {
  background: #0d9488;
}
.punto-entregada {
  background: #16a34a;
}

.pestana-flecha {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border: 0;
  border-radius: 9999px;
  background: var(--tinta);
  color: var(--papel);
  cursor: pointer;
}

.pestana-flecha:disabled {
  opacity: 0.35;
  cursor: default;
}

.estado {
  min-height: 1.75rem;
  padding: 0.15rem 0.65rem;
  font-size: 0.8125rem;
  cursor: default;
}

button.estado {
  cursor: pointer;
}

.estado-recibida {
  background: #eff6ff;
  color: #1d4ed8;
}
.estado-en_proceso {
  background: #fffbeb;
  color: #92400e;
}
.estado-lista {
  background: #f0fdfa;
  color: #115e59;
}
.estado-entregada {
  background: #f0fdf4;
  color: #166534;
}

.estado--actual {
  box-shadow: inset 0 0 0 2px currentColor;
}

html.oscuro .estado-recibida {
  background: rgb(59 130 246 / 0.18);
  color: #bfdbfe;
}
html.oscuro .estado-en_proceso {
  background: rgb(217 119 6 / 0.2);
  color: #fde68a;
}
html.oscuro .estado-lista {
  background: rgb(13 148 136 / 0.2);
  color: #99f6e4;
}
html.oscuro .estado-entregada {
  background: rgb(22 163 74 / 0.2);
  color: #bbf7d0;
}

html.oscuro .pestana-flecha {
  background: var(--hoja);
  color: var(--tinta);
}
</style>

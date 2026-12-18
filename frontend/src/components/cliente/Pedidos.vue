<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarDays, Clock3, Eye, Phone, Search, ShoppingBag } from '@lucide/vue'
import UiBadge from '../ui/Badge.vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import Encabezado from '../ui/Encabezado.vue'
import Ticket from './Ticket.vue'
import {
  nombreCliente,
  pedidosOrdenados,
  saldoDe,
  type Venta,
} from '@/stores/negocio'
import { dinero, fechaDia } from '@/lib/formato'
import { textoCantidad } from '@/lib/peso'

const busqueda = ref('')
const ventaVista = ref<Venta | null>(null)

const lista = computed(() => {
  const texto = busqueda.value.trim().toLowerCase()
  return pedidosOrdenados.value.filter((v) => {
    if (!texto) return true
    const hay = `${nombreCliente(v)} ${v.telefono || v.anticipo?.telefono || ''} ${v.folio} ${v.partidas.map((p) => p.nombre).join(' ')}`
    return hay.toLowerCase().includes(texto)
  })
})

function entregaDe(venta: Venta) {
  return (venta.entrega || venta.anticipo?.entrega || '').trim()
}

function horaDe(venta: Venta) {
  return (venta.hora || venta.anticipo?.hora || '').trim()
}
</script>

<template>
  <div>
    <Encabezado
      titulo="Pedidos"
      descripcion="Pedidos con nombre de cliente, ordenados por fecha y hora de entrega."
    />

    <UiCard class="mb-4 p-4">
      <label class="relative block">
        <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input
          v-model="busqueda"
          class="ip-input pl-10"
          placeholder="Buscar por cliente, teléfono o producto"
        />
      </label>
    </UiCard>

    <div v-if="!lista.length" class="grid place-items-center rounded-2xl bg-slate-50 py-16 text-center ring-1 ring-slate-200">
      <ShoppingBag class="size-10 text-slate-300" />
      <p class="mt-3 font-semibold text-slate-700">No hay pedidos con nombre</p>
      <p class="mt-1 max-w-sm text-sm text-slate-500">
        En el punto de venta escribe el cliente (y la hora de entrega) al cobrar. Aquí se ordenan para priorizar.
      </p>
    </div>

    <ul v-else class="list-none space-y-3 p-0">
      <li
        v-for="venta in lista"
        :key="venta.id"
        class="rounded-2xl bg-white p-4 ring-1 ring-slate-200"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="font-bold [overflow-wrap:anywhere] text-slate-900">{{ nombreCliente(venta) }}</p>
            <p class="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
              <span class="ip-folio">Nº {{ venta.folio }}</span>
              <span v-if="venta.telefono || venta.anticipo?.telefono" class="inline-flex items-center gap-1">
                <Phone class="size-3" />{{ venta.telefono || venta.anticipo?.telefono }}
              </span>
              <span v-if="entregaDe(venta)" class="inline-flex items-center gap-1">
                <CalendarDays class="size-3" />{{ fechaDia(entregaDe(venta)) }}
              </span>
              <span v-if="horaDe(venta)" class="inline-flex items-center gap-1 font-semibold text-blue-700">
                <Clock3 class="size-3" />{{ horaDe(venta) }}
              </span>
            </p>
            <p class="mt-1 line-clamp-2 text-xs text-slate-500">
              {{ venta.partidas.map((p) => `${textoCantidad(p)}× ${p.nombre}`).join(', ') }}
            </p>
          </div>
          <div class="text-right">
            <p class="ip-cifra text-xl text-slate-900">{{ dinero(venta.total) }}</p>
            <UiBadge
              v-if="venta.anticipo"
              :variant="saldoDe(venta) > 0 ? 'aviso' : 'default'"
              class="mt-1"
            >
              {{ saldoDe(venta) > 0 ? `Debe ${dinero(saldoDe(venta))}` : 'Liquidado' }}
            </UiBadge>
            <UiBadge v-else variant="default" class="mt-1">Pagado</UiBadge>
          </div>
        </div>
        <div class="mt-3 flex justify-end">
          <UiButton variant="ghost" size="sm" @click="ventaVista = venta">
            <Eye class="size-4" />
            Ver ticket
          </UiButton>
        </div>
      </li>
    </ul>

    <Ticket v-if="ventaVista" :venta="ventaVista" @cerrar="ventaVista = null" />
  </div>
</template>

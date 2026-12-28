<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { BadgePercent, Pause, Pencil, Play, Plus, Trash2 } from '@lucide/vue'
import UiBadge from '../ui/Badge.vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import UiModal from '../ui/Modal.vue'
import Encabezado from '../ui/Encabezado.vue'
import {
  actualizarOferta,
  crearOferta,
  eliminarOferta,
  estado,
  puede,
  sucursalActiva,
  type Oferta,
} from '@/stores/negocio'
import { dinero } from '@/lib/formato'
import { estadoOferta, textoOferta, type TipoOferta } from '@/lib/ofertas'
import { ErrorApi } from '@/lib/api'

const abierta = ref(false)
const editando = ref<Oferta | null>(null)
const errorForm = ref('')
const guardando = ref(false)
const aviso = ref('')

const form = reactive({
  nombre: '',
  tipo: 'porcentaje' as TipoOferta,
  valor: 10,
  lleva: 2,
  paga: 1,
  productoIds: [] as string[],
  desde: '',
  hasta: '',
  activa: true,
  sucursalId: '',
})

const ofertas = computed(() => estado.ofertas ?? [])
const sucursalId = computed(() => sucursalActiva.value?.id ?? '')

const vigentes = computed(() => ofertas.value.filter((o) => estadoOferta(o, sucursalId.value) === 'vigente'))
const programadas = computed(() => ofertas.value.filter((o) => estadoOferta(o, sucursalId.value) === 'programada'))
const pausadas = computed(() =>
  ofertas.value.filter((o) => ['pausada', 'vencida', 'otra'].includes(estadoOferta(o, sucursalId.value))),
)

const etiquetaEstado = {
  vigente: 'Vigente',
  programada: 'Programada',
  pausada: 'Pausada',
  vencida: 'Terminó',
  otra: 'Otra sucursal',
} as const

function nombres(oferta: Oferta) {
  const nombresProductos = oferta.productoIds
    .map((id) => estado.productos.find((p) => p.id === id)?.nombre)
    .filter(Boolean)
  return nombresProductos.length ? nombresProductos.join(', ') : 'Sin productos'
}

function vigencia(oferta: Oferta) {
  if (!oferta.desde && !oferta.hasta) return 'Sin fecha de fin'
  if (oferta.desde && oferta.hasta) return `${fechaCorta(oferta.desde)} a ${fechaCorta(oferta.hasta)}`
  if (oferta.desde) return `Desde ${fechaCorta(oferta.desde)}`
  return `Hasta ${fechaCorta(oferta.hasta)}`
}

function fechaCorta(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y!, (m ?? 1) - 1, d ?? 1).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
}

function limpiar() {
  form.nombre = ''
  form.tipo = 'porcentaje'
  form.valor = 10
  form.lleva = 2
  form.paga = 1
  form.productoIds = []
  form.desde = ''
  form.hasta = ''
  form.activa = true
  form.sucursalId = ''
  errorForm.value = ''
}

function abrirNueva() {
  editando.value = null
  limpiar()
  abierta.value = true
}

function abrirEdicion(oferta: Oferta) {
  editando.value = oferta
  form.nombre = oferta.nombre
  form.tipo = oferta.tipo
  form.valor = oferta.valor || (oferta.tipo === 'porcentaje' ? 10 : 0)
  form.lleva = oferta.lleva || 2
  form.paga = oferta.paga || 1
  form.productoIds = [...oferta.productoIds]
  form.desde = oferta.desde
  form.hasta = oferta.hasta
  form.activa = oferta.activa
  form.sucursalId = oferta.sucursalId
  errorForm.value = ''
  abierta.value = true
}

function alternarProducto(id: string) {
  form.productoIds = form.productoIds.includes(id)
    ? form.productoIds.filter((p) => p !== id)
    : [...form.productoIds, id]
}

/** Lo de precio al momento no entra: ahí el precio ya se decide en caja. */
const productosElegibles = computed(() =>
  estado.productos.filter((p) => !p.precioAbierto && (form.tipo !== 'nxm' || !p.ventaPorPeso)),
)

async function guardar() {
  errorForm.value = ''
  if (!form.nombre.trim()) {
    errorForm.value = 'Ponle nombre a la oferta.'
    return
  }
  if (!form.productoIds.length) {
    errorForm.value = 'Elige al menos un producto.'
    return
  }
  guardando.value = true
  const datos = {
    nombre: form.nombre.trim(),
    tipo: form.tipo,
    valor: Number(form.valor) || 0,
    lleva: Number(form.lleva) || 0,
    paga: Number(form.paga) || 0,
    productoIds: form.productoIds,
    desde: form.desde,
    hasta: form.hasta,
    activa: form.activa,
    sucursalId: form.sucursalId,
  }
  try {
    if (editando.value) await actualizarOferta(editando.value.id, datos)
    else await crearOferta(datos)
    abierta.value = false
    aviso.value = editando.value ? 'Oferta actualizada.' : 'Oferta lista. En caja se aplica sola.'
    window.setTimeout(() => (aviso.value = ''), 3200)
  } catch (e) {
    errorForm.value = e instanceof ErrorApi || e instanceof Error ? e.message : 'No se pudo guardar la oferta.'
  } finally {
    guardando.value = false
  }
}

async function pausar(oferta: Oferta) {
  try {
    await actualizarOferta(oferta.id, { ...oferta, activa: !oferta.activa })
  } catch (e) {
    aviso.value = e instanceof Error ? e.message : 'No se pudo cambiar la oferta.'
  }
}

async function borrar(oferta: Oferta) {
  if (!confirm(`¿Quitar la oferta "${oferta.nombre}"?`)) return
  try {
    await eliminarOferta(oferta.id)
  } catch (e) {
    aviso.value = e instanceof Error ? e.message : 'No se pudo quitar la oferta.'
  }
}
</script>

<template>
  <div>
    <Encabezado
      titulo="Ofertas"
      descripcion="Arma las promociones de tu negocio. En el punto de venta se cobran solas mientras estén vigentes."
    >
      <UiButton v-if="puede('ofertas.crear')" @click="abrirNueva">
        <Plus class="size-4" />
        Nueva oferta
      </UiButton>
    </Encabezado>

    <p v-if="aviso" role="status" class="ip-aviso mb-6">{{ aviso }}</p>

    <div class="ip-tira mb-6 sm:grid-cols-3">
      <div class="p-5">
        <p class="text-sm text-slate-500">Vigentes ahora</p>
        <p class="ip-cifra mt-2 text-2xl text-slate-900">{{ vigentes.length.toLocaleString('es-MX') }}</p>
      </div>
      <div class="p-5">
        <p class="text-sm text-slate-500">Programadas</p>
        <p class="ip-cifra mt-2 text-2xl text-slate-900">{{ programadas.length.toLocaleString('es-MX') }}</p>
      </div>
      <div class="p-5">
        <p class="text-sm text-slate-500">Pausadas o terminadas</p>
        <p class="ip-cifra mt-2 text-2xl text-slate-900">{{ pausadas.length.toLocaleString('es-MX') }}</p>
      </div>
    </div>

    <UiCard class="overflow-hidden bg-white">
      <div class="overflow-x-auto">
        <table class="ip-table">
          <thead>
            <tr>
              <th>Oferta</th>
              <th>Cómo cobra</th>
              <th>Productos</th>
              <th>Vigencia</th>
              <th>Estado</th>
              <th class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="oferta in ofertas" :key="oferta.id">
              <td>
                <p class="font-semibold [overflow-wrap:anywhere] text-slate-900">{{ oferta.nombre }}</p>
                <p class="text-xs text-slate-500">
                  {{ oferta.sucursalId ? estado.sucursales.find((s) => s.id === oferta.sucursalId)?.nombre : 'Todas las sucursales' }}
                </p>
              </td>
              <td class="whitespace-nowrap">
                {{ textoOferta(oferta) }}
                <span v-if="oferta.tipo === 'precio'" class="tabular-nums"> · {{ dinero(oferta.valor) }}</span>
              </td>
              <td>
                <span class="block max-w-xs truncate" :title="nombres(oferta)">{{ nombres(oferta) }}</span>
              </td>
              <td class="whitespace-nowrap">{{ vigencia(oferta) }}</td>
              <td>
                <UiBadge
                  :variant="
                    estadoOferta(oferta, sucursalId) === 'vigente'
                      ? 'ok'
                      : estadoOferta(oferta, sucursalId) === 'programada'
                        ? 'blue'
                        : 'default'
                  "
                >
                  {{ etiquetaEstado[estadoOferta(oferta, sucursalId)] }}
                </UiBadge>
              </td>
              <td>
                <div class="flex justify-end gap-1">
                  <UiButton
                    v-if="puede('ofertas.editar')"
                    variant="ghost"
                    size="sm"
                    :aria-label="oferta.activa ? `Pausar ${oferta.nombre}` : `Activar ${oferta.nombre}`"
                    @click="pausar(oferta)"
                  >
                    <Pause v-if="oferta.activa" class="size-4" />
                    <Play v-else class="size-4" />
                  </UiButton>
                  <UiButton
                    v-if="puede('ofertas.editar')"
                    variant="ghost"
                    size="sm"
                    :aria-label="`Editar ${oferta.nombre}`"
                    @click="abrirEdicion(oferta)"
                  >
                    <Pencil class="size-4" />
                  </UiButton>
                  <UiButton
                    v-if="puede('ofertas.eliminar')"
                    variant="ghost"
                    size="sm"
                    :aria-label="`Quitar ${oferta.nombre}`"
                    @click="borrar(oferta)"
                  >
                    <Trash2 class="size-4" />
                  </UiButton>
                </div>
              </td>
            </tr>
            <tr v-if="!ofertas.length">
              <td colspan="6" class="py-14 text-center">
                <BadgePercent class="mx-auto size-8 text-slate-300" />
                <p class="mt-3 font-semibold text-slate-800">Todavía no hay ofertas</p>
                <p class="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  Puedes poner un descuento, un precio especial o un lleva y paga. El cajero no tiene que acordarse: la caja lo aplica.
                </p>
                <UiButton v-if="puede('ofertas.crear')" class="mt-4" @click="abrirNueva">Crear la primera oferta</UiButton>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <UiModal v-if="abierta" :titulo="editando ? 'Editar oferta' : 'Nueva oferta'" ancho="max-w-lg" @cerrar="abierta = false">
      <form class="grid gap-4" @submit.prevent="guardar">
        <div>
          <label class="ip-label" for="o-nombre">Nombre</label>
          <input id="o-nombre" v-model.trim="form.nombre" class="ip-input" maxlength="80" placeholder="Martes de paletas" required />
        </div>

        <fieldset>
          <legend class="ip-label">Cómo se cobra</legend>
          <div class="grid gap-2 sm:grid-cols-3">
            <label
              v-for="opcion in [
                { id: 'porcentaje', nombre: 'Porcentaje' },
                { id: 'precio', nombre: 'Precio especial' },
                { id: 'nxm', nombre: 'Lleva y paga' },
              ]"
              :key="opcion.id"
              :class="[
                'flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-2 text-sm font-semibold ring-1',
                form.tipo === opcion.id ? 'bg-blue-600 text-white ring-blue-600' : 'bg-white text-slate-700 ring-slate-200',
              ]"
            >
              <input v-model="form.tipo" class="sr-only" type="radio" :value="opcion.id" />
              {{ opcion.nombre }}
            </label>
          </div>
        </fieldset>

        <div v-if="form.tipo === 'porcentaje'">
          <label class="ip-label" for="o-valor">Descuento</label>
          <input id="o-valor" v-model.number="form.valor" class="ip-input" type="number" min="1" max="99" step="1" required />
          <p class="mt-1 text-xs text-slate-500">Se resta del precio de lista, también si el producto se vende por kilo.</p>
        </div>
        <div v-else-if="form.tipo === 'precio'">
          <label class="ip-label" for="o-precio">Precio de oferta</label>
          <input id="o-precio" v-model.number="form.valor" class="ip-input" type="number" min="0.5" step="0.5" required />
          <p class="mt-1 text-xs text-slate-500">Tiene que ser menor al precio actual de cada producto elegido. Si es por kilo, este es el precio por kilo.</p>
        </div>
        <div v-else class="grid grid-cols-2 gap-3">
          <div>
            <label class="ip-label" for="o-lleva">Lleva</label>
            <input id="o-lleva" v-model.number="form.lleva" class="ip-input" type="number" min="2" max="20" step="1" required />
          </div>
          <div>
            <label class="ip-label" for="o-paga">Paga</label>
            <input id="o-paga" v-model.number="form.paga" class="ip-input" type="number" min="1" max="19" step="1" required />
          </div>
          <p class="col-span-2 text-xs text-slate-500">Ejemplo: lleva 2 y paga 1. Si el cliente lleva 3, paga 2. Solo productos por pieza.</p>
        </div>

        <div>
          <p class="ip-label" id="o-productos">Productos</p>
          <div class="max-h-44 overflow-y-auto rounded-xl ring-1 ring-slate-200" role="group" aria-labelledby="o-productos">
            <label
              v-for="producto in productosElegibles"
              :key="producto.id"
              class="flex cursor-pointer items-start gap-3 border-b border-slate-100 px-3 py-2.5 last:border-b-0"
            >
              <input
                class="mt-1 size-4 accent-blue-600"
                type="checkbox"
                :checked="form.productoIds.includes(producto.id)"
                @change="alternarProducto(producto.id)"
              />
              <span class="min-w-0">
                <span class="block text-sm font-semibold [overflow-wrap:anywhere] text-slate-900">{{ producto.nombre }}</span>
                <span class="block text-xs text-slate-500 tabular-nums">
                  {{ dinero(producto.precio) }}{{ producto.ventaPorPeso ? ' / kg' : '' }}
                </span>
              </span>
            </label>
            <p v-if="!productosElegibles.length" class="px-3 py-4 text-sm text-slate-500">No hay productos para esta oferta.</p>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="ip-label" for="o-desde">Empieza</label>
            <input id="o-desde" v-model="form.desde" class="ip-input" type="date" />
          </div>
          <div>
            <label class="ip-label" for="o-hasta">Termina</label>
            <input id="o-hasta" v-model="form.hasta" class="ip-input" type="date" />
          </div>
        </div>

        <div v-if="estado.sucursales.length > 1">
          <label class="ip-label" for="o-sucursal">Sucursal</label>
          <select id="o-sucursal" v-model="form.sucursalId" class="ip-input cursor-pointer">
            <option value="">Todas las sucursales</option>
            <option v-for="sucursal in estado.sucursales" :key="sucursal.id" :value="sucursal.id">{{ sucursal.nombre }}</option>
          </select>
        </div>

        <label class="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-3 ring-1 ring-slate-200">
          <span class="text-sm font-semibold text-slate-800">Oferta activa</span>
          <input v-model="form.activa" type="checkbox" class="size-4 accent-blue-600" />
        </label>

        <p v-if="errorForm" class="text-sm font-semibold text-rose-700" role="alert">{{ errorForm }}</p>

        <div class="flex justify-end gap-3">
          <UiButton type="button" variant="outline" @click="abierta = false">Cancelar</UiButton>
          <UiButton type="submit" :disabled="guardando">{{ guardando ? 'Guardando…' : 'Guardar oferta' }}</UiButton>
        </div>
      </form>
    </UiModal>
  </div>
</template>

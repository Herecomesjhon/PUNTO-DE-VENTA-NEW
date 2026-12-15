<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Check, Copy, Gift, Plus } from '@lucide/vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import Encabezado from '../ui/Encabezado.vue'
import {
  ErrorApi,
  codigosRegaloAdminApi,
  crearCodigoRegaloAdminApi,
  type CodigoRegaloApi,
} from '@/lib/api'
import { PLANES, type PlanId } from '@/stores/catalogo'
import { fechaYHora } from '@/lib/formato'
import { copiarTexto } from '@/lib/utils'

const codigos = ref<CodigoRegaloApi[]>([])
const cargando = ref(false)
const generando = ref(false)
const error = ref('')
const aviso = ref('')
const planId = ref<PlanId>('basica')
const dias = ref(14)
const nota = ref('')
const copiadoId = ref<string | null>(null)
/** Inline: algunos CSS globales dejan el texto del input casi blanco en modo claro. */
const estiloCampo = {
  color: '#0f172a',
  caretColor: '#0f172a',
  backgroundColor: '#ffffff',
  WebkitTextFillColor: '#0f172a',
} as const

async function cargar() {
  cargando.value = true
  error.value = ''
  try {
    const r = await codigosRegaloAdminApi()
    codigos.value = r.codigos
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudieron cargar los códigos.'
  } finally {
    cargando.value = false
  }
}

async function generar() {
  generando.value = true
  error.value = ''
  aviso.value = ''
  try {
    const r = await crearCodigoRegaloAdminApi({
      planId: planId.value,
      dias: Number(dias.value) || 14,
      nota: nota.value.trim(),
    })
    const creado = r.codigo
    codigos.value = [creado, ...codigos.value]
    const plan = PLANES.find((p) => p.id === creado.planId)?.nombre ?? creado.planId
    aviso.value = `Código generado: ${creado.codigo} · ${plan} · ${creado.dias} días`
    nota.value = ''
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo generar el código.'
  } finally {
    generando.value = false
  }
}

async function copiar(c: CodigoRegaloApi) {
  await copiarTexto(c.codigo)
  copiadoId.value = c.id
  setTimeout(() => {
    if (copiadoId.value === c.id) copiadoId.value = null
  }, 2000)
}

onMounted(() => {
  void cargar()
})
</script>

<template>
  <div>
    <Encabezado
      titulo="Códigos de regalo"
      descripcion="Genera un código para regalar una licencia en prueba gratis. El cliente lo canjea en Mi licencia o al activar."
    />

    <UiCard class="mb-6 bg-white p-5">
      <h3 class="mb-4 flex items-center gap-2 text-sm font-bold tracking-wider text-slate-500 uppercase">
        <Gift class="size-4" aria-hidden="true" />
        Nuevo código
      </h3>
      <div class="grid gap-4">
        <fieldset>
          <legend class="mb-1.5 text-sm font-semibold text-slate-700">Plan</legend>
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label
              v-for="p in PLANES"
              :key="p.id"
              :class="[
                'flex cursor-pointer flex-col rounded-xl border px-3 py-3 text-sm transition',
                planId === p.id
                  ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-600/30'
                  : 'border-slate-200 bg-white hover:border-slate-300',
              ]"
            >
              <span class="flex items-center gap-2 font-bold text-slate-900">
                <input v-model="planId" type="radio" class="accent-blue-600" :value="p.id" />
                {{ p.nombre }}
              </span>
              <span class="mt-1 pl-6 text-xs text-slate-500">${{ p.precioMensual }}/mes</span>
            </label>
          </div>
        </fieldset>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-sm">
            <span class="mb-1.5 block font-semibold text-slate-700">Días de prueba</span>
            <input
              v-model.number="dias"
              type="text"
              inputmode="numeric"
              pattern="[0-9]*"
              maxlength="3"
              autocomplete="off"
              class="campo"
              :style="estiloCampo"
            />
          </label>
          <label class="block text-sm">
            <span class="mb-1.5 block font-semibold text-slate-700">Nota (opcional)</span>
            <input
              v-model="nota"
              type="text"
              maxlength="200"
              placeholder="Ej. Promo feria, cliente VIP…"
              autocomplete="off"
              class="campo"
              :style="estiloCampo"
            />
          </label>
        </div>
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <UiButton :disabled="generando || dias < 1" @click="generar">
          <Plus class="size-4" aria-hidden="true" />
          {{ generando ? 'Generando…' : 'Generar código' }}
        </UiButton>
        <p v-if="aviso" class="text-sm font-semibold text-emerald-700">{{ aviso }}</p>
        <p v-if="error" class="text-sm font-semibold text-rose-600">{{ error }}</p>
      </div>
    </UiCard>

    <UiCard class="overflow-hidden bg-white p-0">
      <div class="overflow-x-auto">
        <table class="w-full min-w-[720px] text-left text-sm">
          <thead class="border-b border-slate-100 bg-slate-50 text-xs tracking-wider text-slate-500 uppercase">
            <tr>
              <th class="px-4 py-3 font-bold">Código</th>
              <th class="px-4 py-3 font-bold">Plan</th>
              <th class="px-4 py-3 font-bold">Días</th>
              <th class="px-4 py-3 font-bold">Estado</th>
              <th class="px-4 py-3 font-bold">Creado</th>
              <th class="px-4 py-3 font-bold">Usado por</th>
              <th class="px-4 py-3 font-bold"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="cargando">
              <td colspan="7" class="px-4 py-8 text-center text-slate-400">Cargando…</td>
            </tr>
            <tr v-else-if="!codigos.length">
              <td colspan="7" class="px-4 py-8 text-center text-slate-400">Aún no hay códigos. Genera el primero arriba.</td>
            </tr>
            <tr
              v-for="c in codigos"
              :key="c.id"
              class="border-b border-slate-50 last:border-0"
            >
              <td class="px-4 py-3 font-mono text-[13px] font-semibold tracking-wide text-slate-900">{{ c.codigo }}</td>
              <td class="px-4 py-3 font-medium">
                {{ PLANES.find((p) => p.id === c.planId)?.nombre ?? c.planId }}
              </td>
              <td class="px-4 py-3 tabular-nums">{{ c.dias }}</td>
              <td class="px-4 py-3">
                <span
                  :class="[
                    'inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold',
                    c.disponible ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500',
                  ]"
                >
                  {{ c.disponible ? 'Disponible' : 'Usado' }}
                </span>
              </td>
              <td class="px-4 py-3 text-slate-500">{{ fechaYHora(c.creadoEn) }}</td>
              <td class="px-4 py-3 text-slate-600">
                <template v-if="c.usadoCorreo">
                  <div class="font-medium">{{ c.usadoNegocio || '—' }}</div>
                  <div class="text-xs text-slate-400">{{ c.usadoCorreo }}</div>
                </template>
                <span v-else class="text-slate-300">—</span>
              </td>
              <td class="px-4 py-3 text-right">
                <UiButton v-if="c.disponible" variant="outline" size="sm" @click="copiar(c)">
                  <component :is="copiadoId === c.id ? Check : Copy" class="size-3.5" />
                  {{ copiadoId === c.id ? 'Copiado' : 'Copiar' }}
                </UiButton>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>
  </div>
</template>

<style scoped>
.campo {
  width: 100%;
  height: 2.75rem;
  border: 1px solid #e2e8f0 !important;
  border-radius: 0.5rem;
  background: #fff !important;
  color: #0f172a !important;
  caret-color: #0f172a !important;
  -webkit-text-fill-color: #0f172a !important;
  padding: 0 0.75rem;
  font: inherit;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

.campo::placeholder {
  color: #64748b !important;
  -webkit-text-fill-color: #64748b !important;
  opacity: 1 !important;
}

.campo:focus {
  outline: none;
  border-color: #2563eb !important;
  box-shadow: 0 0 0 3px rgb(37 99 235 / 0.2);
}
</style>

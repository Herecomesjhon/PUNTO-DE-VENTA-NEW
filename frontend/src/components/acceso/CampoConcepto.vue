<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { CONCEPTOS, conceptoDe, giroPropio } from '@/lib/conceptos-negocio'

const props = defineProps<{ id: string; modelValue: string; ayuda?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [giro: string] }>()

const PROPIO = '__propio__'
const esPropio = (giro: string) => Boolean(giro) && !conceptoDe(giro) && giro !== 'Otro giro'

const propio = ref(esPropio(props.modelValue))
const escrito = ref(propio.value ? props.modelValue : '')

// El snapshot puede llegar después de montar el campo.
watch(
  () => props.modelValue,
  (giro) => {
    if (propio.value && giro === giroPropio(escrito.value)) return
    if (!giro) return
    propio.value = esPropio(giro)
    if (propio.value) escrito.value = giro
  },
)

function seleccion() {
  if (propio.value) return PROPIO
  return conceptoDe(props.modelValue)?.nombre ?? ''
}

async function alElegir(evento: Event) {
  const valor = (evento.target as HTMLSelectElement).value
  propio.value = valor === PROPIO
  emit('update:modelValue', propio.value ? giroPropio(escrito.value) : valor)
  if (propio.value) {
    await nextTick()
    document.getElementById(`${props.id}-propio`)?.focus()
  }
}

function alEscribir() {
  emit('update:modelValue', giroPropio(escrito.value))
}
</script>

<template>
  <div class="min-w-0">
    <label class="ip-label" :for="id">Concepto del negocio</label>
    <select :id="id" class="ip-input" required :value="seleccion()" @change="alElegir">
      <option value="" disabled>Elige un concepto</option>
      <option v-for="c in CONCEPTOS" :key="c.id" :value="c.nombre">{{ c.nombre }}</option>
      <option :value="PROPIO">Crear mi propio concepto</option>
    </select>
    <template v-if="propio">
      <label class="ip-label mt-3" :for="`${id}-propio`">Nombre de tu concepto</label>
      <input
        :id="`${id}-propio`"
        v-model="escrito"
        class="ip-input"
        required
        minlength="2"
        maxlength="60"
        autocomplete="off"
        placeholder="Ej. Florería"
        @input="alEscribir"
      />
    </template>
    <p v-if="ayuda && (propio || modelValue)" class="mt-1.5 text-sm text-slate-500">
      {{ conceptoDe(modelValue) ? 'Incluye 5 productos de ejemplo.' : 'Empiezas sin productos de ejemplo.' }}
    </p>
  </div>
</template>

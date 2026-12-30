<script setup lang="ts">
import type { Component } from 'vue'
import {
  Check,
  Coffee,
  IceCreamCone,
  Pencil,
  Plus,
  Scissors,
  Shirt,
  ShoppingBasket,
  Store,
  UtensilsCrossed,
  WashingMachine,
} from '@lucide/vue'
import { CONCEPTOS } from '@/lib/conceptos-negocio'

defineProps<{ modelValue: string; propio?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [giro: string]; propio: [] }>()

const ICONOS: Record<string, Component> = {
  abarrotes: ShoppingBasket,
  comida: UtensilsCrossed,
  belleza: Scissors,
  ropa: Shirt,
  papeleria: Pencil,
  cafeteria: Coffee,
  paleteria: IceCreamCone,
  lavanderia: WashingMachine,
}
</script>

<template>
  <div class="conceptos" role="group" aria-labelledby="titulo-concepto">
    <button
      v-for="concepto in CONCEPTOS"
      :key="concepto.id"
      type="button"
      class="concepto"
      :aria-pressed="!propio && modelValue === concepto.nombre"
      @click="emit('update:modelValue', concepto.nombre)"
    >
      <span class="concepto-icono" aria-hidden="true">
        <component :is="ICONOS[concepto.id] ?? Store" :size="22" />
      </span>
      <span class="concepto-texto">
        <strong>{{ concepto.nombre }}</strong>
        <span>{{ concepto.descripcion }}</span>
      </span>
      <Check v-if="!propio && modelValue === concepto.nombre" class="concepto-marca" :size="18" :stroke-width="2.75" aria-hidden="true" />
    </button>
    <button type="button" class="concepto concepto--propio" :aria-pressed="Boolean(propio)" @click="emit('propio')">
      <span class="concepto-icono" aria-hidden="true">
        <Plus :size="22" />
      </span>
      <span class="concepto-texto">
        <strong>Crear mi propio concepto</strong>
        <span>Si tu giro no está en la lista</span>
      </span>
      <Check v-if="propio" class="concepto-marca" :size="18" :stroke-width="2.75" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.conceptos {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: 0.5rem;
}

.concepto {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 4.25rem;
  padding: 0.7rem 0.85rem;
  border: 0;
  border-radius: 0.625rem;
  background: var(--hoja);
  color: var(--tinta);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 140ms var(--ease-out),
    box-shadow 140ms var(--ease-out);
}

.concepto[aria-pressed='true'] {
  background: color-mix(in oklab, var(--marca-500) 12%, var(--hoja));
  box-shadow: inset 0 0 0 2px var(--marca-600);
}

.concepto--propio {
  grid-column: 1 / -1;
}

.concepto:focus-visible {
  outline: 3px solid var(--marca-400);
  outline-offset: 2px;
}

.concepto-icono {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
  background: var(--papel);
  color: var(--marca-700);
}

.concepto[aria-pressed='true'] .concepto-icono {
  background: var(--marca-600);
  color: #fff;
}

.concepto-texto {
  display: grid;
  flex: 1;
  min-width: 0;
  line-height: 1.3;
}

.concepto-texto span {
  margin-top: 0.15rem;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.concepto-marca {
  flex-shrink: 0;
  color: var(--marca-700);
}

html.oscuro .concepto-icono,
html.oscuro .concepto-marca {
  color: var(--marca-300);
}

html.oscuro .concepto[aria-pressed='true'] .concepto-icono {
  color: #fff;
}

@media (hover: hover) and (pointer: fine) {
  .concepto:not([aria-pressed='true']):hover {
    box-shadow: inset 0 0 0 1.5px var(--linea-fuerte);
  }
}

@media (prefers-reduced-motion: reduce) {
  .concepto {
    transition: none;
  }
}
</style>

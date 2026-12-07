<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { Moon, Sun } from '@lucide/vue'
import { alternarTema, tema } from '@/lib/tema'
import { cn } from '@/lib/utils'

defineProps<{ class?: HTMLAttributes['class'] }>()
</script>

<template>
  <button
    type="button"
    :class="
      cn(
        'ip-boton grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        $props.class,
      )
    "
    :aria-label="tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
    :title="tema === 'oscuro' ? 'Modo claro' : 'Modo oscuro'"
    @click="alternarTema"
  >
    <Transition name="tema" mode="out-in">
      <Sun v-if="tema === 'oscuro'" key="sol" class="size-5" />
      <Moon v-else key="luna" class="size-5" />
    </Transition>
  </button>
</template>

<style scoped>
.tema-enter-active,
.tema-leave-active {
  transition:
    opacity 140ms var(--ease-out),
    transform 140ms var(--ease-out);
}

.tema-enter-from {
  opacity: 0;
  transform: rotate(-30deg) scale(0.8);
}

.tema-leave-to {
  opacity: 0;
  transform: rotate(30deg) scale(0.8);
}

@media (prefers-reduced-motion: reduce) {
  .tema-enter-from,
  .tema-leave-to {
    transform: none;
  }
}
</style>

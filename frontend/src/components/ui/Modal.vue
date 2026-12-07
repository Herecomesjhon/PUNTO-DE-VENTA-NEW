<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { X } from '@lucide/vue'

defineProps<{ titulo: string; ancho?: string }>()
const emit = defineEmits(['cerrar'])

const alTeclear = (evento: KeyboardEvent) => {
  if (evento.key === 'Escape') emit('cerrar')
}

onMounted(() => window.addEventListener('keydown', alTeclear))
onBeforeUnmount(() => window.removeEventListener('keydown', alTeclear))
</script>

<template>
  <Teleport to="body">
    <div
      class="ip-velo fixed inset-0 z-[60] flex items-end justify-center overscroll-contain p-0 font-sans sm:items-center sm:p-4"
      @click.self="emit('cerrar')"
    >
      <div
        :class="[
          'ip-modal max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white sm:max-h-[90dvh] sm:rounded-xl',
          ancho ?? 'max-w-lg',
        ]"
        role="dialog"
        aria-modal="true"
        :aria-label="titulo"
      >
        <header class="ip-modal-cabeza sticky top-0 z-10 flex items-center justify-between gap-4 px-6 pt-5 pb-3">
          <h2 class="font-display text-xl leading-tight font-bold text-slate-900">{{ titulo }}</h2>
          <button
            type="button"
            class="ip-boton -mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Cerrar"
            @click="emit('cerrar')"
          >
            <X class="size-5" />
          </button>
        </header>
        <div class="px-6 pt-2 pb-6">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.ip-velo {
  background: rgb(29 26 22 / 0.5);
  transition: opacity 200ms var(--ease-out);

  @starting-style {
    opacity: 0;
  }
}

.ip-modal-cabeza {
  background: inherit;
}

.ip-modal {
  padding-bottom: env(safe-area-inset-bottom);
  box-shadow: 0 24px 56px -16px rgb(29 26 22 / 0.4);
  transition:
    opacity 220ms var(--ease-out),
    transform 220ms var(--ease-out);

  @starting-style {
    opacity: 0;
    transform: translateY(16px);
  }
}

@media (min-width: 640px) {
  .ip-modal {
    @starting-style {
      opacity: 0;
      transform: translateY(6px) scale(0.98);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .ip-modal {
    transition: opacity 180ms ease;

    @starting-style {
      transform: none;
    }
  }
}
</style>

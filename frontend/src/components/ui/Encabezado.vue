<script setup lang="ts">
defineProps<{ titulo: string; descripcion?: string }>()
</script>

<template>
  <div class="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div class="min-w-0">
      <h1 class="font-display text-[1.75rem] leading-[1.05] font-bold text-slate-900 sm:text-[2.25rem]">{{ titulo }}</h1>
      <p v-if="descripcion" class="mt-2 max-w-[60ch] text-[0.9375rem] text-slate-600">{{ descripcion }}</p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <slot />
    </div>
  </div>
</template>

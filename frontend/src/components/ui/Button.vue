<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    variant?: 'default' | 'outline' | 'ghost' | 'secondary'
    size?: 'default' | 'sm' | 'lg'
    class?: HTMLAttributes['class']
    type?: 'button' | 'submit'
  }>(),
  {
    variant: 'default',
    size: 'default',
    type: 'button',
  },
)

const classes = computed(() =>
  cn(
    'ip-boton inline-flex appearance-none items-center justify-center gap-2 rounded-lg border-0 font-semibold whitespace-nowrap disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
    {
      default: 'bg-blue-600 text-white hover:bg-blue-700',
      outline: 'bg-transparent text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-100',
      ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
      secondary: 'bg-slate-900 text-white hover:bg-slate-800',
    }[props.variant],
    {
      default: 'h-10 px-4 text-sm',
      sm: 'h-8 px-3 text-[13px]',
      lg: 'h-12 px-6 text-base',
    }[props.size],
    props.class,
  ),
)
</script>

<template>
  <button :type="type" :class="classes">
    <slot />
  </button>
</template>

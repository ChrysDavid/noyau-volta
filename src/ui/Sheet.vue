<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from '@/i18n'
import Icon from './Icon.vue'

/** Panneau latéral au-dessus de l'arène : le décor et un champion restent visibles. */
const props = defineProps<{ title: string; side?: 'left' | 'right' }>()
const emit = defineEmits<{ close: [] }>()
const t = useI18n()
const el = ref<HTMLElement>()
let from: Element | null = null

const FOCUS = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
// Écoute globale : si le bouton focalisé disparaît, le focus tombe sur la page et Échap doit marcher quand même
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') return emit('close')
  if (e.key !== 'Tab') return
  const all = [...el.value!.querySelectorAll<HTMLElement>(FOCUS)]
  const first = all[0], last = all.at(-1)
  if (!el.value!.contains(document.activeElement)) {
    e.preventDefault()
    ;(e.shiftKey ? last : first)?.focus()
  } else if (e.shiftKey && (document.activeElement === first || document.activeElement === el.value)) {
    e.preventDefault()
    last?.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first?.focus()
  }
}
onMounted(() => {
  from = document.activeElement
  addEventListener('keydown', onKey)
  ;(el.value?.querySelector<HTMLElement>('[data-first]') ?? el.value)?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  removeEventListener('keydown', onKey)
  ;(from as HTMLElement | null)?.focus?.({ preventScroll: true })
})
void props
</script>

<template>
  <div class="veil" @click.self="emit('close')">
    <section ref="el" class="sheet" :class="side ?? 'right'" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
      <header>
        <h2 class="display">{{ title }}</h2>
        <button class="btn square quiet" :aria-label="t.common.close" @click="emit('close')"><Icon name="close" /></button>
      </header>
      <div class="body"><slot /></div>
    </section>
  </div>
</template>

<style scoped>
.veil { position: absolute; inset: 0; z-index: 30; background: linear-gradient(90deg, rgb(11 36 35 / 0.15), rgb(11 36 35 / 0.55)); }
.sheet { position: absolute; inset-block: 0; width: min(34em, 92vw); display: grid; grid-template-rows: auto 1fr; background: var(--night); outline: none; animation: in 0.26s cubic-bezier(0.2, 0.9, 0.3, 1); }
.right { right: 0; border-left: 3px solid var(--core); padding-right: env(safe-area-inset-right); }
.left { left: 0; border-right: 3px solid var(--core); padding-left: env(safe-area-inset-left); --from: -40px; }
header { display: flex; align-items: center; justify-content: space-between; gap: 1em; padding: calc(var(--top) * 0.7) 1em 0.4em 1.5em; }
h2 { font-size: clamp(1.6em, 4.4vmin, 2.4em); }
.body { overflow: auto; overscroll-behavior: contain; padding: 0.4em 1.5em calc(var(--bottom) + 1em); scrollbar-color: var(--line) transparent; }
@keyframes in { from { transform: translateX(var(--from, 40px)); opacity: 0; } }
</style>

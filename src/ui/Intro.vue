<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from '@/i18n'
import type { IntroLine } from './intro'

/** L'histoire en deux phrases, sous l'image. Une touche ou un bouton suffit pour passer. */
const props = defineProps<{ line: IntroLine }>()
const emit = defineEmits<{ skip: [] }>()
const t = useI18n()
const text = computed(() => t.value.intro[props.line])
const button = ref<HTMLButtonElement>()
const onKey = (e: KeyboardEvent) => e.key === 'Escape' && emit('skip')
onMounted(() => {
  addEventListener('keydown', onKey)
  button.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <section class="film" :aria-label="t.intro.label">
    <i class="bar top" />
    <div class="bar low"><p :key="line" class="display" role="status">{{ text }}</p></div>
    <button ref="button" class="btn" @click="emit('skip')">{{ t.learn.skip }}</button>
  </section>
</template>

<style scoped>
.film { position: absolute; inset: 0; }
.bar { position: absolute; inset-inline: 0; background: var(--night); animation: shut 0.5s cubic-bezier(0.2, 0.9, 0.3, 1); }
.top { top: 0; height: 8.5vh; --from: -100%; }
.low { bottom: 0; height: 17vh; display: grid; place-items: center; padding: 0 var(--right) env(safe-area-inset-bottom) var(--left); --from: 100%; }
.low p { font-size: clamp(1.35em, 5vmin, 3.2em); text-align: center; text-wrap: balance; animation: line 0.5s ease-out; }
.btn { position: absolute; top: calc(var(--top) * 0.7); right: var(--right); }
@keyframes shut { from { transform: translateY(var(--from)); } }
@keyframes line { from { opacity: 0; transform: translateY(0.4em); } }
</style>

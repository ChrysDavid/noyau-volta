<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { ScreenPoint } from '@/render'
import { useGame } from './context'

/**
 * Le titre est une manche : les deux mots se disputent le vrai noyau 3D qui flotte entre eux.
 * Quand le noyau dérive, un mot s'élargit et l'autre se tasse.
 */
const game = useGame()
const a = ref<HTMLElement>()
const b = ref<HTMLElement>()
const at: ScreenPoint = { x: 0, y: 0, r: 0 }
let off = () => {}

/** Largeur naturelle des mots (en em) à 50 % et 150 % : la police est variable, la relation est quasi linéaire. */
const natural = new Map<HTMLElement, [number, number]>()
function measure() {
  for (const el of [a.value, b.value]) {
    if (!el) continue
    const w = [50, 150].map((k) => {
      el.style.fontSize = '100px'
      el.style.fontStretch = `${k}%`
      return el.offsetWidth / 100
    })
    natural.set(el, [w[0]!, w[1]!])
  }
}

function place() {
  const r = game.renderer()
  if (!r || !a.value || !b.value) return
  if (!natural.size) return
  r.coreOnScreen(at)
  const W = innerWidth, H = innerHeight
  const size = Math.min(W * 0.112, H * 0.22)
  const gap = at.r + size * 0.17, margin = Math.max(W * 0.035, 14) + size * 0.1
  for (const [el, k] of [[a.value, 1], [b.value, -1]] as const) {
    const [n0, n1] = natural.get(el)!
    // Chaque mot remplit la place que le noyau lui laisse : il s'étire quand il gagne du terrain
    const room = Math.min((k > 0 ? at.x : W - at.x) - gap - margin, size * 4.6) / size
    el.style.fontSize = `${size.toFixed(1)}px`
    el.style.fontStretch = `${Math.max(50, Math.min(150, 50 + ((room - n0) / (n1 - n0)) * 100)).toFixed(1)}%`
    el.style.top = `${at.y.toFixed(1)}px`
    if (k > 0) el.style.right = `${(W - at.x + gap).toFixed(1)}px`
    else el.style.left = `${(at.x + gap).toFixed(1)}px`
  }
}
onMounted(async () => {
  await document.fonts.load("900 100px 'Anybody'").catch(() => undefined)
  measure()
  off = game.session.onFrame(place)
})
onBeforeUnmount(() => off())
</script>

<template>
  <h1 aria-label="Noyau Volta">
    <span ref="a" class="word earth" data-w="NOYAU" aria-hidden="true">NOYAU</span>
    <span ref="b" class="word sea" data-w="VOLTA" aria-hidden="true">VOLTA</span>
  </h1>
</template>

<style scoped>
.word { position: absolute; top: -50%; transform: translateY(-50%); font-family: 'Anybody', sans-serif; font-weight: 900; line-height: 0.8; color: var(--kaolin); -webkit-text-stroke: 0.10em var(--night); paint-order: stroke fill; white-space: nowrap; }
/* Contour en écho, à la couleur du camp */
.word::before { content: attr(data-w); position: absolute; inset: 0; z-index: -1; -webkit-text-stroke: 0.20em var(--c); color: var(--c); }
.word::after { content: attr(data-w); position: absolute; inset: 0; z-index: -1; -webkit-text-stroke: 0.14em var(--night); color: var(--night); }
.earth { --c: var(--earth); }
.sea { --c: var(--sea); }
</style>

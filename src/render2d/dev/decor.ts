/** Décor seul, sans acteurs. ?arena=vonkoro&dpr=1 */
import type { ArenaId } from '@/contracts'
import { paint, SCENERY } from '../scenery'
import { backdrop } from '../view'

const q = new URLSearchParams(location.search)
const canvas = document.querySelector('canvas')!
const w = (canvas.width = innerWidth), h = (canvas.height = innerHeight)
const g = canvas.getContext('2d')!
const t = performance.now()
const d = await paint(SCENERY[(q.get('arena') ?? 'vonkoro') as ArenaId], backdrop(w, h), () => true)
if (d) {
  g.fillStyle = '#226a75'
  g.fillRect(0, 0, w, h)
  for (const l of [d.back, d.near, d.fore]) for (const p of l.patches) g.drawImage(l.canvas, p.x, p.y, p.w, p.h, l.x + p.x, l.y + p.y, p.w, p.h)
  g.getImageData(0, 0, 1, 1)
}
console.warn('peinture', Math.round(performance.now() - t), 'ms')
document.title = 'ok'

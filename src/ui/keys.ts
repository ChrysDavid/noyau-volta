import { ref } from 'vue'

/** Nom lisible d'une touche selon la disposition réelle du clavier (AZERTY, QWERTY…). */
const layout = ref<ReadonlyMap<string, string> | null>(null)
type KeyboardApi = { getLayoutMap?: () => Promise<ReadonlyMap<string, string>>; addEventListener?: (t: string, cb: () => void) => void }

const read = () => {
  const k = (navigator as unknown as { keyboard?: KeyboardApi }).keyboard
  k?.getLayoutMap?.().then((m) => (layout.value = m)).catch(() => undefined)
}
if (typeof navigator !== 'undefined') read()

const NAMES: Record<string, string> = {
  Space: '␣', Enter: '⏎', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ShiftLeft: 'Maj', ShiftRight: 'Maj', ControlLeft: 'Ctrl', ControlRight: 'Ctrl',
  AltLeft: 'Alt', AltRight: 'Alt Gr', Tab: 'Tab', Backspace: '⌫', CapsLock: 'Verr',
}
/** Dernière touche vue pour chaque code : complète la disposition là où l'API manque (Firefox, Safari). */
const seen = new Map<string, string>()
export function learnKey(e: KeyboardEvent) {
  if (e.key.length === 1 && !layout.value) {
    if (seen.get(e.code) === e.key) return
    seen.set(e.code, e.key)
    layout.value = null
    tick.value++
  }
}
const tick = ref(0)

export function keyName(code: string): string {
  void tick.value
  if (NAMES[code]) return NAMES[code]
  const k = layout.value?.get(code) ?? seen.get(code)
  if (k && k.trim()) return k.toUpperCase()
  return code.replace(/^(Key|Digit|Numpad)/, '')
}

/** Touches qui servent déjà à l'interface ou au navigateur. */
export const RESERVED = new Set(['Escape', 'Tab', 'Enter', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ContextMenu'])

import type { Insets } from './director'

const SIDES = ['top', 'bottom', 'left', 'right'] as const

/** Place prise par l'interface. Le cadrage y glisse ; après un changement de taille ou une nouvelle partie, il s'y pose d'un coup. */
export class Margins {
  readonly now: Insets = { top: 0, bottom: 0, left: 0, right: 0 }
  private goal: Insets = { top: 0, bottom: 0, left: 0, right: 0 }
  private cut = true

  set(i: Insets) {
    this.goal = i
  }
  jump() {
    this.cut = true
  }
  /** Vrai si le cadrage change à cette image. */
  step(dt: number, calm: boolean): boolean {
    let moved = this.cut
    for (const k of SIDES) {
      const gap = this.goal[k] - this.now[k]
      if (!gap) continue
      this.now[k] = this.cut || calm || Math.abs(gap) < 0.0008 ? this.goal[k] : this.now[k] + gap * (1 - Math.exp(-4 * dt))
      moved = true
    }
    this.cut = false
    return moved
  }
}

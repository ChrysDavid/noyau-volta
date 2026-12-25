import { CanvasTexture, LinearFilter } from 'three'

/** Planche « 0123456789, » dessinée avec la police du jeu : sert au compte à rebours de l'écho. */
export function digitAtlas(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 128
  const t = new CanvasTexture(c)
  t.minFilter = LinearFilter
  t.generateMipmaps = false
  const draw = () => {
    const g = c.getContext('2d')!
    g.clearRect(0, 0, c.width, c.height)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = "800 100px Anybody, 'Arial Black', sans-serif"
    for (let i = 0; i < 11; i++) g.fillText('0123456789,'[i]!, 46 + i * 92, 68)
    t.needsUpdate = true
  }
  draw()
  void document.fonts?.load('800 100px Anybody').then(draw, () => undefined)
  return t
}
/** Largeur d'une case de la planche, en coordonnées de texture. */
export const DIGIT_W = 92 / 1024

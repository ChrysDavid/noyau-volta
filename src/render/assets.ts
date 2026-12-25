import { NoColorSpace, SRGBColorSpace, TextureLoader, type ColorSpace, type Texture } from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

const gltf = new GLTFLoader()
const images = new TextureLoader()

/** Fichiers du jeu uniquement (même origine, précachés) : aucune ressource distante. */
export const loadModel = (url: string): Promise<GLTF> => gltf.loadAsync(url)

export async function loadTexture(url: string, space: ColorSpace = NoColorSpace, aniso = 1): Promise<Texture> {
  const t = await images.loadAsync(url)
  t.colorSpace = space
  t.anisotropy = aniso
  return t
}
export const loadColor = (url: string, aniso = 4) => loadTexture(url, SRGBColorSpace, aniso)

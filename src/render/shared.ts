import { Color, Vector2, Vector3, Vector4, type Texture } from 'three'
import { FAR, NEAR } from './layout'

/** Uniformes communs à toute la scène : une seule mise à jour par image. */
export function createShared() {
  return {
    uTime: { value: 0 },
    /** Position du noyau dans le monde, w = intensité de sa lumière. */
    uCore: { value: new Vector4(0, 1.4, 0, 1) },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uSunCol: { value: new Color() },
    /** Brume : couleur à l'horizon et couleur vers le soleil. */
    uFogCol: { value: new Color() },
    uFogSun: { value: new Color() },
    /** densité, décroissance en hauteur, plafond, puissance du halo solaire */
    uFogK: { value: new Vector4(0.01, 0.05, 1, 6) },
    uSkyFront: { value: null as Texture | null },
    uSkyEnv: { value: null as Texture | null },
    uSkyGain: { value: 1 },
    uWind: { value: 1 },
    /** Intensité des lampes du décor. */
    uLamp: { value: 1 },
    /** Profondeur de la scène et taille d'un pixel de sortie, pour les effets dessinés après le lissage. */
    uDepth: { value: null as Texture | null },
    uPx: { value: new Vector2(1, 1) },
  }
}
export type Shared = ReturnType<typeof createShared>

/** Part visible d'un effet devant la scène, avec un fondu de `soft` mètres au contact. */
export const SEEN = /* glsl */ `
uniform sampler2D uDepth; uniform vec2 uPx;
float metres(float z) { return ${(NEAR * FAR).toFixed(1)} / (${FAR.toFixed(1)} - z * ${(FAR - NEAR).toFixed(1)}); }
float seen(float soft) { return smoothstep(0., soft, metres(texture2D(uDepth, gl_FragCoord.xy * uPx).r) - metres(gl_FragCoord.z)); }`

export const ATMOS = /* glsl */ `
uniform vec3 uSunDir, uFogCol, uFogSun; uniform vec4 uFogK;
vec3 atmos(vec3 c, vec3 wp) {
  vec3 v = wp - cameraPosition; float d = length(v); v /= d;
  float k = 1. - exp(-d * uFogK.x * exp(-max(wp.y, 0.) * uFogK.y));
  float s = pow(max(dot(v, uSunDir), 0.), uFogK.w);
  return mix(c, mix(uFogCol, uFogSun, s), min(k, uFogK.z));
}`

/** Lecture du panorama : net devant la caméra, sphère floue ailleurs. */
export const SKY = /* glsl */ `
uniform sampler2D uSkyFront, uSkyEnv; uniform float uSkyGain;
vec3 skyAt(vec3 d, float bias) {
  float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1., 1.));
  vec2 f = vec2(az / 2.268928 + .5, (el + .0872665) / .5672320);
  float inside = smoothstep(.0, .03, f.x) * smoothstep(1., .97, f.x) * smoothstep(1., .94, f.y);
  vec3 env = textureLod(uSkyEnv, vec2(az / 6.2831853 + .5, el / 3.1415927 + .5), bias).rgb;
  vec3 front = textureLod(uSkyFront, vec2(clamp(f.x, .001, .999), clamp(f.y, .002, .998)), bias * 1.6).rgb;
  return mix(env, front, inside) * uSkyGain;
}`

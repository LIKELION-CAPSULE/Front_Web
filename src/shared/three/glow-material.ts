import { Color, FrontSide, ShaderMaterial, type ColorRepresentation, type Side, type Texture } from 'three'
import { forAlphaCanvas } from './capsule-model.ts'

/**
 * Plain additive light (a soft glow card, mostly a `radialGlowTexture`) for a transparent canvas (`alpha: true`).
 * It adds the same colour as `MeshBasicMaterial({ map, color, opacity, blending: AdditiveBlending })`, but like this
 * module's capsule materials with `forAlphaCanvas` the colour is premultiplied and the alpha is its brightest channel.
 * A MeshBasicMaterial writes colour brighter than its alpha (an invalid premultiplied pixel) that WebKit (Safari)
 * composites as coloured specks; Chrome hides them. The same material as the landing 404's `glowMaterial`.
 */
export function additiveGlowMaterial(options: { color: ColorRepresentation; opacity?: number; map?: Texture; side?: Side }) {
  return forAlphaCanvas(new ShaderMaterial({
    defines: options.map ? { HAS_MAP: '' } : {},
    uniforms: { uColor: { value: new Color(options.color) }, uOpacity: { value: options.opacity ?? 1 }, uMap: { value: options.map ?? null } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        float amount = uOpacity;
        #ifdef HAS_MAP
          vec4 texel = texture2D(uMap, vUv);
          amount *= texel.a * max(max(texel.r, texel.g), texel.b);
        #endif
        // Colour to the output space first, then the amount (as MeshBasicMaterial's additive blend weighs it).
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb *= amount;
        gl_FragColor.a = clamp(max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b), 0.0, 1.0);
      }
    `,
    // Drawn in the transparent pass like the MeshBasicMaterial it replaces (same order against the glass).
    transparent: true,
    depthWrite: false,
    side: options.side ?? FrontSide,
  }))
}

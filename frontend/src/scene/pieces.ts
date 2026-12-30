import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/** A unit box with rounded edges. `side` says which of the three directions a face looks along, for laying the material. */
export function boxGeometry() {
  const g = new RoundedBoxGeometry(1, 1, 1, 3, 0.03), n = g.attributes.position.count, side = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) side[i * 3 + Math.min(2, Math.floor((i / n) * 3))] = 1
  g.setAttribute('side', new THREE.BufferAttribute(side, 3))
  return g
}
export const TOKEN = { r: 0.185, h: 0.068, pitch: 0.075 }
export function tokenGeometry(segments: number) {
  const { r, h } = TOKEN, e = 0.014, pts: [number, number][] = [[0, 0], [r - e, 0], [r - e * 0.3, e * 0.3], [r, e], [r, h - e], [r - e * 0.3, h - e * 0.3], [r - e, h], [r * 0.74, h], [r * 0.7, h - 0.008], [0, h - 0.008]]
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segments)
}
/** Prices, painted along the front of the table. One small rectangle for each figure. */
export function figures(picture: THREE.Texture, colour: THREE.Color, max: number) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv)
  const place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage), look = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('place', place); g.setAttribute('look', look); g.instanceCount = 0
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: picture }, colour: { value: colour } },
    vertexShader: `attribute vec4 place; attribute vec2 look; varying vec2 vUv; varying float vA; void main() { vUv = vec2((look.x + .22 + uv.x * .56) / 11., uv.y); vA = look.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(place.xy + position.xy * place.zw, 0., 1.); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 colour; varying vec2 vUv; varying float vA; void main() { float d = texture2D(map, vUv).r; gl_FragColor = vec4(colour, smoothstep(.25, .75, d) * vA);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false
  let n = 0
  return {
    mesh,
    begin() { n = 0 },
    /** Writes `text` centred on x. `h` is the height of a figure. */
    write(text: string, x: number, y: number, h: number, alpha: number) {
      const w = h * 0.52, of = (c: string) => (c === '.' ? w * 0.55 : w)
      let at = x - [...text].reduce((a, c) => a + of(c), 0) / 2
      for (const c of text) {
        if (n >= max) return
        place.setXYZW(n, at + of(c) / 2, y, h * 0.5, h * 1.1); look.setXY(n, c === '.' ? 10 : +c, alpha); at += of(c); n++
      }
    },
    end() { g.instanceCount = n; place.needsUpdate = look.needsUpdate = true },
  }
}
/** A soft dark spot under each piece, where it touches the table. */
export function contactMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy * 2.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vP; void main() { vec2 d = max(abs(vP) - .5, 0.) / .5; float a = 1. - min(1., length(d)); gl_FragColor = vec4(0., 0., 0., a * a * .42); }',
  })
}

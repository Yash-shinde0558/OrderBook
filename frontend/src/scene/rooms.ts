import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { WORLDS } from '../worlds'

/** Sizes shared with studio/rooms.py. A room is centred on x = 0, the table's front edge is at z = -FRONT. */
export const W = 13, TABLE = { half: 4.9, front: 1.4, back: 4.0, top: 0.95 }
const GAIN = 0.62
export const SUN = new THREE.Vector3(0.6, -0.82, -0.92).normalize()
/** Colours as painted: table and floor. The shadows of moving things are mixed from them. */
const PAINT = [['#d3ecfb', '#3f9fe0'], ['#e6dcfb', '#a188de'], ['#c98aa6', '#6a163d'], ['#fcd3c8', '#ee7260'], ['#ffdf8a', '#f59a00'], ['#7fd0bc', '#066f5b']]
const LETTER = ['#1f6fae', '#6b48b8', '#6a163d', '#b8321f', '#b96a00', '#044437'], LACQUER = ['#f2492c', '#3b1a86', '#dfe35a', '#1c3fae', '#fff3e0', '#ffb9c0']
/** How rough each material is, how much its surface stands out, and how many tiles cover one unit. */
const RAW = [{ rough: 0.5, bump: 1, tile: 1.1 }, { rough: 0.9, bump: 0.9, tile: 1.3 }, { rough: 0.22, bump: 0, tile: 0.8 }, { rough: 1, bump: 1.2, tile: 1.5 }, { rough: 0.96, bump: 1, tile: 1.4 }, { rough: 0.3, bump: 0, tile: 0.9 }]

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pictures = new THREE.TextureLoader()
const picture = (url: string, o: { srgb?: boolean; tile?: boolean } = {}) =>
  pictures.loadAsync(url).then((t) => {
    t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.wrapS = t.wrapT = o.tile ? THREE.MirroredRepeatWrapping : THREE.ClampToEdgeWrapping
    t.flipY = !!o.tile; t.anisotropy = 8
    return t
  })

/** The painted light of a room, plus the shadows of what moves in it. Where the picture is already in shade, nothing gets darker. */
function baked(i: number) {
  const lin = (h: string) => new THREE.Color(h).multiplyScalar(0.46)
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, { map: { value: null }, tableShade: { value: lin(PAINT[i][0]) }, floorShade: { value: lin(PAINT[i][1]) } }]),
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying float vY;
      #include <common>
      #include <shadowmap_pars_vertex>
      void main() {
        vUv = uv;
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        #include <worldpos_vertex>
        #include <shadowmap_vertex>
        vN = normalize(mat3(modelMatrix) * normal); vY = (modelMatrix * vec4(position, 1.)).y;
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tableShade; uniform vec3 floorShade; varying vec2 vUv; varying vec3 vN; varying float vY;
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      void main() {
        vec3 c = texture2D(map, vUv).rgb / ${GAIN.toFixed(2)};
        if (vN.y > .7) c = mix(min(c, vY > .5 ? tableShade : floorShade), c, getShadowMask());
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }) as THREE.ShaderMaterial & { uniforms: { map: { value: THREE.Texture } } }
}

/** A box or a disc that keeps its rounded edges whatever size its matrix gives it, with the material laid over it in real size. */
function sized(m: THREE.MeshPhysicalMaterial, radius: number, tile: number, base: number) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 side; varying float vUp;`)
      .replace('#include <beginnormal_vertex>', `
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 real = sign(position) * (.5 * size - ${radius}) + (position - sign(position) * ${0.5 - radius});
        vec3 objectNormal = normal * size;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = real / max(size, vec3(1e-4)); vUp = real.y + .5 * size.y;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        { vec3 r0 = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec3 q = sign(position) * (.5 * r0 - ${radius}) + (position - sign(position) * ${0.5 - radius});
          vec2 w = side.x > .5 ? q.zy : side.y > .5 ? q.xz : q.xy; float n = float(gl_InstanceID);
          w = w * ${tile.toFixed(2)} + fract(vec2(n * .3819, n * .7236));
          #ifdef USE_MAP
            vMapUv = w;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = w;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv = w;
          #endif
        }`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
      // Little light from the room reaches the foot of a block.
      .replace('#include <aomap_fragment>', `float foot = mix(${base.toFixed(2)}, 1., smoothstep(0., .34, vUp)); reflectedLight.indirectDiffuse *= foot; reflectedLight.indirectSpecular *= foot;`)
  }
  m.customProgramCacheKey = () => `sized${radius}${tile}${base}`
  return m
}

export interface Kit { symbol: string; index: number; group: THREE.Group; block: THREE.MeshPhysicalMaterial; token: THREE.MeshPhysicalMaterial; letter: THREE.Color; ready: boolean }
const kits = new Map<number, Promise<Kit>>()

/** Everything one room needs. Asked for again, the same promise comes back, except after a failure. */
export function room(i: number, gl: THREE.WebGLRenderer): Promise<Kit> {
  const known = kits.get(i)
  if (known) return known
  const n = WORLDS[i].name.toLowerCase(), raw = RAW[i], r = '/rooms/'
  const p = (async (): Promise<Kit> => {
    const [model, light, color, normal, rough] = await Promise.all([
      gltf.loadAsync(`${r}${n}.glb`), picture(`${r}${n}.webp`, { srgb: true }), picture(`${r}tile-${n}-color.webp`, { srgb: true, tile: true }),
      raw.bump ? picture(`${r}tile-${n}-normal.webp`, { tile: true }) : null, n === 'copper' ? picture(`${r}tile-copper-rough.webp`, { tile: true }) : null,
    ])
    const group = model.scene, walls = baked(i); walls.uniforms.map.value = light
    const shiny: THREE.Mesh[] = []
    group.traverse((o) => { if (o instanceof THREE.Mesh) { if (/^(lacquer|raw)_/.test(o.name) || /^(lacquer|raw)_/.test(o.parent?.name ?? '')) shiny.push(o); else { o.material = walls; o.receiveShadow = true } } })
    // What the pieces on the table see around them: the room itself, with its own colours.
    const around = new THREE.Scene(); around.background = new THREE.Color(0.86, 0.93, 1).multiplyScalar(0.72)
    const lit = new THREE.MeshBasicMaterial({ map: light, color: new THREE.Color().setScalar(1 / GAIN), toneMapped: false }), copy = group.clone(true)
    copy.traverse((o) => { if (o instanceof THREE.Mesh) { if (o.material === walls) o.material = lit; else o.visible = false } }); around.add(copy)
    const pm = new THREE.PMREMGenerator(gl), envMap = pm.fromScene(around, 0, 0.1, 60, { size: 256, position: new THREE.Vector3(0, 1.7, -1.6) }).texture; pm.dispose(); lit.dispose()
    const copper = n === 'copper'
    const matter = { envMap, map: color, normalMap: normal, roughnessMap: rough, roughness: rough ? 1 : raw.rough, metalness: copper ? 1 : 0, ...(raw.bump && { normalScale: new THREE.Vector2(raw.bump, raw.bump) }), ...(n === 'marble' && { clearcoat: 0.6, clearcoatRoughness: 0.12 }) }
    const lacquer = { envMap, color: LACQUER[i], roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }
    const polished = new THREE.MeshPhysicalMaterial(lacquer), metal = new THREE.MeshPhysicalMaterial({ envMap, color: '#e08a63', metalness: 1, roughness: 0.26 })
    for (const o of shiny) { o.material = /^lacquer/.test(o.name) || /^lacquer/.test(o.parent?.name ?? '') ? polished : metal; if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals() }
    return { symbol: WORLDS[i].symbol, index: i, group, block: sized(new THREE.MeshPhysicalMaterial(matter), 0.03, raw.tile, 0.45), token: new THREE.MeshPhysicalMaterial(lacquer), letter: new THREE.Color(LETTER[i]), ready: true }
  })()
  kits.set(i, p); p.catch(() => kits.delete(i))
  return p
}

import * as THREE from 'three'
import { W } from './rooms'
import { rig } from './state'

export type Shot = 'home' | 'room' | 'row'
interface Pose { x: number; y: number; z: number; d: number; up: number; tan: number; ox: number; oy: number }

function pose(shot: Shot, w: number, h: number): Pose {
  const s = rig.stage, tall = s.w < s.h * 0.9 && shot !== 'row', tan = Math.tan(((shot === 'row' ? 9 : tall ? 40 : 32) * Math.PI) / 360), aspect = s.w / s.h
  const [half, halfHigh, y, z, up] = shot === 'home' ? (tall ? [3.5, 4, 2.9, -2, 0.07] : [6.35, 3.75, 2.95, -2, 0.05]) : shot === 'room' ? (tall ? [2.75, 1.7, 1.75, -2, 0.3] : [4.95, 2.4, 2.55, -2, 0.23]) : [W * 3.08, 4, 3.1, -1, 0.07]
  return { x: shot === 'row' ? W * 2.5 : 0, y, z, d: Math.max(halfHigh / tan, half / (tan * aspect)), up, tan: (tan * h) / s.h, ox: w / 2 - (s.x + s.w / 2), oy: h / 2 - (s.y + s.h / 2) }
}
let now: Pose | null = null, row = 0
/** Moves the camera towards the shot. Frame-rate independent, and with `reduced` it is simply there. */
export function drive(camera: THREE.PerspectiveCamera, shot: Shot, w: number, h: number, step: number, reduced: boolean) {
  const dt = Math.min(step, 0.05), goal = pose(shot, w, h), k = reduced || !now ? 1 : 1 - Math.exp(-4.2 * dt)
  now ??= { ...goal }
  for (const key of Object.keys(goal) as (keyof Pose)[]) if (key !== 'x') now[key] += (goal[key] - now[key]) * k
  row += ((shot === 'row' ? 1 : 0) - row) * k
  const before = rig.at, far = Math.abs(rig.want - rig.at)
  // A long way goes faster, so that crossing five rooms does not take five times as long as crossing one.
  rig.at = reduced || far < 0.0004 ? rig.want : THREE.MathUtils.damp(rig.at, rig.want, 3.4 + Math.min(2, far * 0.7), dt)
  rig.speed = dt ? (rig.at - before) / dt : 0
  const x = THREE.MathUtils.lerp(rig.at * W, W * 2.5, row), turn = reduced ? 0 : THREE.MathUtils.clamp(rig.speed * 0.05, -0.16, 0.16) + rig.pointer.x * 0.035, up = now.up + (reduced ? 0 : rig.pointer.y * 0.02)
  camera.position.set(x - Math.sin(turn) * now.d, now.y + Math.sin(up) * now.d, now.z + Math.cos(up) * Math.cos(turn) * now.d)
  camera.lookAt(x, now.y, now.z)
  camera.fov = (Math.atan(now.tan) * 360) / Math.PI; camera.aspect = w / h
  camera.setViewOffset(w, h, now.ox, now.oy, w, h) // also updates the projection
  return row
}

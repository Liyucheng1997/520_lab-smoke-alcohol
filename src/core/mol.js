// 分子：球棍几何，原子坐标按真实键角铺排。每种分子一个主色（碳骨架），氧红、氮蓝、氢白
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { tissue } from './glsl.js'
import { C, attr } from './util.js'

const EL = { H: ['#f2f4f7', .22], O: ['#ff3b30', .34], N: ['#4a7dff', .34], C: [null, .36] }
const s3 = Math.sqrt(3)
const hex = (cx, cy, r = 1.4, rot = 0) => Array.from({ length: 6 }, (_, i) => [cx + r * Math.cos(rot + i * Math.PI / 3), cy + r * Math.sin(rot + i * Math.PI / 3), 0])
const ringH = (ring, cx, cy, idx) => idx.map((i) => { const [x, y] = ring[i], l = Math.hypot(x - cx, y - cy); return ['H', x + (x - cx) / l * 1.05, y + (y - cy) / l * 1.05, 0] })

export const MOL = {
  O2: [['O', -.6, 0, 0], ['O', .6, 0, 0]],
  CO: [['C', -.57, 0, 0], ['O', .57, 0, 0]],
  ethanol: [['C', -1.2, -.25, 0], ['C', 0, .5, 0], ['O', 1.2, -.3, 0], ['H', 1.95, .3, 0], ['H', -2.1, .35, 0], ['H', -1.2, -.9, .88], ['H', -1.2, -.9, -.88], ['H', 0, 1.15, .88], ['H', 0, 1.15, -.88]],
  acetaldehyde: [['C', -.9, -.2, 0], ['C', .5, .4, 0], ['O', 1.45, -.35, 0], ['H', .6, 1.48, 0], ['H', -1.65, .55, .2], ['H', -1, -.85, .87], ['H', -1, -.8, -.9]],
  acetate: [['C', -1.1, 0, 0], ['C', .4, 0, 0], ['O', 1, 1.05, 0], ['O', 1, -1.05, 0], ['H', -1.5, 1, .1], ['H', -1.5, -.6, .85], ['H', -1.5, -.6, -.85]],
}
{ const r = hex(-2.05, 0), a = r.map((p, i) => [i === 2 ? 'N' : 'C', ...p]); MOL.nicotine = [...a, ...ringH(r, -2.05, 0, [1, 3, 4, 5]), ['C', .85, 0, 0], ['C', 1.35, -1.4, .25], ['C', 2.85, -1.3, -.1], ['C', 3.05, .2, -.25], ['N', 1.75, .85, .2], ['C', 1.75, 2.25, -.3], ['H', .8, .1, -1.05], ['H', 1.0, -1.8, 1.2], ['H', .95, -2.1, -.45], ['H', 3.4, -1.8, .7], ['H', 3.1, -1.75, -1.05], ['H', 3.85, .6, .4], ['H', 3.3, .45, -1.3], ['H', 2.55, 2.75, .25], ['H', .8, 2.7, -.1], ['H', 1.95, 2.3, -1.35]] }
{ const r = hex(-1.6, 0), a = r.map((p) => ['C', ...p]); MOL.dopamine = [...a, ...ringH(r, -1.6, 0, [1, 4, 5]), ['O', -2.3 - .7, 2.4 * .5 + .1, 0], ['O', -4.35, 0, 0], ['H', -4.8, .85, 0], ['C', 1.25, 0, 0], ['C', 2.0, 1.3, .1], ['N', 3.45, 1.15, 0], ['H', 1.5, -.6, .85], ['H', 1.5, -.6, -.85], ['H', 1.75, 1.9, .95], ['H', 1.7, 1.85, -.8], ['H', 3.85, .6, .8], ['H', 3.8, .65, -.8]]; MOL.dopamine[9] = ['O', r[2][0] - .7, r[2][1] + 1.15, 0] }
{ // 苯并[a]芘二醇环氧化物：芘 + 一个苯环，末端环带两个羟基和环氧
  const d = 1.4 * s3, cs = [[0, 0], [d, 0], [d / 2, d * s3 / 2], [d * 1.5, d * s3 / 2], [-d / 2, d * s3 / 2]], seen = [], L = []
  for (const [x, y] of cs) for (const p of hex(x, y, 1.4, Math.PI / 6)) if (!seen.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < .3)) { seen.push(p); L.push(['C', p[0] - 1.2, p[1] - 1, 0]) }
  const lx = -d / 2 - 1.2, ly = d * s3 / 2 - 1; L.push(['O', lx - 2.4, ly + 1.2, .5], ['O', lx - 2.3, ly - 1.3, -.4], ['O', lx - .1, ly + 2.6, .6], ['H', lx - 3.2, ly + .8, .5], ['H', lx - 3.1, ly - 1.0, -.4]); MOL.bpde = L }

export function molGeo(name, color, { detail = 2, scale = 1, bonds = true } = {}) {
  const at = MOL[name], parts = [], tint = C(color)
  const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('acol', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }
  for (const [e, x, y, z] of at) { const [c, r] = EL[e]; parts.push(paint(new THREE.IcosahedronGeometry(r * (name.length < 3 ? 1.9 : 1.35), detail).translate(x, y, z), c ? C(c).lerp(tint, e === 'H' ? .15 : .1) : tint)) }
  if (bonds) for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
    const a = new THREE.Vector3(...at[i].slice(1)), b = new THREE.Vector3(...at[j].slice(1)), d = a.distanceTo(b); if (d > (at[i][0] === 'H' || at[j][0] === 'H' ? 1.22 : 1.75)) continue
    const g = new THREE.CylinderGeometry(.13, .13, d, 8, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); g.translate(...a.clone().add(b).multiplyScalar(.5).toArray()); parts.push(paint(g, tint.clone().lerp(C('#ffffff'), .25)))
  }
  const g = mergeGeometries(parts); if (name.length < 3 || true) { g.computeBoundingSphere() } return g.scale(scale, scale, scale)
}

/* 一群同种分子。motion 是 GLSL：读 s（vec4 随机数）、i（vec4 自定义实例数据），写 o（位置）、sc（缩放）、gl（自发光倍率） */
export function molecules(name, color, n, { scale = 1, glow = .5, motion, uniforms = {}, decl = '', data, seed = 1, detail = 1, spin = 1 }) {
  const src = molGeo(name, color, { detail, scale }), g = new THREE.InstancedBufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.instanceCount = n
  const s = new Float32Array(n * 4); let q = seed * 7919 + 13; const R = () => { q = (q * 16807) % 2147483647; return q / 2147483647 }; for (let i = 0; i < n * 4; i++) s[i] = R()
  attr(g, 's', s, 4); attr(g, 'idat', data || new Float32Array(n * 4), 4)
  const u = { uGl: { value: glow }, uTint: { value: C(color) }, uOn: { value: 1 }, ...uniforms }
  const m = new THREE.Mesh(g, tissue({ key: 'mol' + name + motion.length + (motion.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)), uniforms: u,
    vhead: `attribute vec3 acol; attribute vec4 s, idat; varying vec3 vC; varying float vG; uniform float uOn; ${decl}
      mat3 rotm(vec3 a){ vec3 c = cos(a), q = sin(a); return mat3(c.y*c.z,c.y*q.z,-q.y, q.x*q.y*c.z-c.x*q.z,q.x*q.y*q.z+c.x*c.z,q.x*c.y, c.x*q.y*c.z+q.x*q.z,c.x*q.y*q.z-q.x*c.z,c.x*c.y); }`,
    vert: `vC = acol; vec3 o = vec3(0.); float sc = 1., gl = 1.; vec3 ang = s.xyz*6.283+uTime*(s.yzw-.5)*${(2.4 * spin).toFixed(2)}; vec4 i = idat; ${motion}\n { mat3 M = rotm(ang); P = M*P*sc*uOn+o; objectNormal = M*objectNormal; } vG = gl;`,
    fhead: 'varying vec3 vC; varying float vG; uniform float uGl; uniform vec3 uTint;',
    surf: 'tc = vC*.85; tR=.28; tW=1.; tWR=.08; tS=vC*.4; tG = (uTint*.6+vC*.25)*uGl*vG*(.35+.9*pow(1.-NV,1.6));' }))
  m.frustumCulled = false; m.userData.u = u; return m
}

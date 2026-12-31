import * as THREE from 'three'
import { raw, G } from './glsl.js'

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, t) => a + (b - a) * t
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const env = (x, a, b, c, d) => ss(a, b, x) * (1 - ss(c, d, x))      // 升—持—落
export const V = (x, y, z) => new THREE.Vector3(x, y, z)
export const C = (c) => new THREE.Color(c)
export function rand(seed = 1) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

// 关键帧曲线：非等距 Hermite，首尾速度为零，中间不停顿
export function track(keys) { // [[t, v...], ...]
  const n = keys.length, w = keys[0].length - 1, T = keys.map((k) => k[0])
  const m = keys.map((k, i) => Array.from({ length: w }, (_, c) => (i === 0 || i === n - 1 ? 0 : (keys[i + 1][c + 1] - keys[i - 1][c + 1]) / (T[i + 1] - T[i - 1]))))
  return (t) => {
    if (t <= T[0]) return keys[0].slice(1); if (t >= T[n - 1]) return keys[n - 1].slice(1)
    let i = 0; while (t > T[i + 1]) i++
    const h = T[i + 1] - T[i], u = (t - T[i]) / h, u2 = u * u, u3 = u2 * u
    return Array.from({ length: w }, (_, c) => (2 * u3 - 3 * u2 + 1) * keys[i][c + 1] + (u3 - 2 * u2 + u) * h * m[i][c] + (-2 * u3 + 3 * u2) * keys[i + 1][c + 1] + (u3 - u2) * h * m[i + 1][c])
  }
}

// 每一场的背景：很暗的双色渐变，加噪去色带
export function backdrop(scene, inner, outer, { r = 50, off = [0, 0], noise = 0 } = {}) {
  const u = { a: { value: C(inner) }, b: { value: C(outer) }, o: { value: new THREE.Vector2(...off) }, k: { value: noise } }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), raw({
    noise: true, uniforms: u, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = vec4(position.xy,1.,1.); }',
    fragmentShader: `uniform vec3 a,b; uniform vec2 o; uniform float k; varying vec2 q; void main(){ float d = length((q-o)*vec2(1.,.8)); vec3 c = mix(a,b,smoothstep(0.,1.35,d));
      if(k>0.) c *= 1.+k*(fbm(vec3(q*2.2,uTime*.05))-.5)*2.; c += (ign(gl_FragCoord.xy)-.5)*.0025; gl_FragColor = vec4(max(c,0.),1.); }` }))
  m.frustumCulled = false; m.renderOrder = -100; m.userData.u = u; scene.add(m); return u
}

// 悬浮微粒：给空间深度
export function dust(scene, n, box, size, color, opacity = .5) {
  const R = rand(9), p = new Float32Array(n * 3), s = new Float32Array(n)
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = (R() - .5) * box[k]; s[i] = R() }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1))
  const u = { c: { value: C(color) }, k: { value: opacity }, z: { value: size }, b: { value: new THREE.Vector3(...box) } }
  const m = new THREE.Points(g, raw({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float s; uniform float z; uniform vec3 b; varying float a; void main(){ vec3 p = position + vec3(sin(uTime*.13+s*40.),cos(uTime*.11+s*70.),sin(uTime*.09+s*90.))*b*.02; vec4 v = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*v;
      float q = z*(.4+s)*uPx.y*projectionMatrix[1][1]/-v.z*.5; a = min(1.,q*q/3.)*(.4+.6*sin(uTime*(.3+s)+s*50.)*.5+.3); gl_PointSize = clamp(q,1.4,60.); }`,
    fragmentShader: 'uniform vec3 c; uniform float k; varying float a; void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(c*k*a*smoothstep(1.,0.,d),1.); }' }))
  m.frustumCulled = false; scene.add(m); m.userData.u = u; return m
}

export const instanced = (geo, mat, n, fn) => { const m = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); fn(o, i); o.updateMatrix(); m.setMatrixAt(i, o.matrix) } m.frustumCulled = false; return m }
export const attr = (g, name, arr, n) => { g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, n)); return g }
export const base = (fov = 35, near = .01, far = 100) => { const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(fov, 1, near, far); return { scene, camera, focus: 1, aperture: 0, look: {} } }
export const sun = (scene, color, power, x, y, z) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); scene.add(l, l.target); return l }
export { G }

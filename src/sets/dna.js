// DNA：标准 B 型双螺旋，每圈 10.5 对碱基。烟：苯并芘楔入；酒：乙醛使双链断裂。单位 = 1 nm
import * as THREE from 'three'
import { tissue } from '../core/glsl.js'
import { environment } from '../core/engine.js'
import { molecules } from '../core/mol.js'
import { base, C, V, dust, attr, backdrop } from '../core/util.js'

export function makeDNA(renderer) {
  const S = base(34, .05, 60), { scene } = S; S.back = backdrop(scene, '#12243a', '#03060b', { noise: .6 }); scene.fog = new THREE.FogExp2('#071019', .045); scene.environment = environment(renderer, { fill: '#101a26', kp: 7, rp: 8, tp: 4, wp: 4 }); scene.environmentIntensity = .55
  for (const [c, p, x, y, z] of [['#fff0e0', 1.8, -4, 5, 5], ['#7fb4ff', 2.6, 4, 1, -5], ['#ff9478', 1.2, -5, -2, -2]]) { const l = new THREE.DirectionalLight(c, p); l.position.set(x, y, z); scene.add(l) }
  const f = (v = 0) => ({ value: v }), u = S.u = { uBend: f(), uHit: f(), uBreak: f(), uHitC: { value: C('#c8ff4d') } }, n = 150, rise = .34, A = [], B = [], K = []
  // 双链错位 → 大沟与小沟
  const seq = (i) => [0, 1, 2, 3][(i * 7 + (i * i >> 2) + (i >> 3)) & 3]
  const put = (x, y, z, r, kind, strand, i, sx = 1) => { A.push(x, y, z, r); B.push(kind, strand, i - n / 2, sx) }
  for (let i = 0; i < n; i++) { const a = i / 10.5 * Math.PI * 2, y = (i - n / 2) * rise, b = a + 2.44, s = seq(i)
    for (const [t, st, base_] of [[a, 0, s], [b, 1, [1, 0, 3, 2][s]]]) {
      const c = Math.cos(t), d = Math.sin(t), sg = st ? -1 : 1, step = Math.PI * 2 / 10.5
      for (let k = 0; k < 3; k++) { const h = t + step * k / 3, yy = y + rise * k / 3; put(Math.cos(h) * (k ? 1 : 1.03), yy, Math.sin(h) * (k ? 1 : 1.03), k ? .135 : .175, k ? 1 : 0, st, i + k / 3) } // 连续的糖—磷酸骨架
      const h = t + .12 * sg; put(Math.cos(h) * 1.17, y + .07 * sg, Math.sin(h) * 1.17, .095, 2, st, i); put(Math.cos(t) * .84, y + .04 * sg, Math.sin(t) * .84, .145, 3, st, i); put(Math.cos(t + .17 * sg) * .86, y - .03, Math.sin(t + .17 * sg) * .86, .125, 3, st, i)
      // 碱基：几颗原子排成平板，伸向轴心
      const mx = (Math.cos(a) + Math.cos(b)) * .5, mz = (Math.sin(a) + Math.sin(b)) * .5, big = base_ === 0 || base_ === 2, L = big ? 5 : 3; for (let k = 0; k < L; k++) { const e = .24 + k * (big ? .155 : .19), px = c + (mx * .72 - c) * e, pz = d + (mz * .72 - d) * e, ox = -(mz * .72 - d) * .16 * ((k & 1) * 2 - 1), oz = (mx * .72 - c) * .16 * ((k & 1) * 2 - 1); put(px + ox * .55, y, pz + oz * .55, .128, 4 + base_, st, i); put(px - ox * .55, y, pz - oz * .55, .128, 4 + base_, st, i) } } }
  const s = new THREE.IcosahedronGeometry(1, 3), g = new THREE.InstancedBufferGeometry(); for (const k in s.attributes) g.setAttribute(k, s.attributes[k]); attr(g, 'a', new Float32Array(A), 4); attr(g, 'b', new Float32Array(B), 4); g.instanceCount = A.length / 4
  const WARP = `uniform float uBend, uBreak; vec3 warp(vec3 p, float st, float idx){ // 加合物让螺旋折弯；双链断裂则分成两段散开
      float w = exp(-pow(p.y/1.6,2.)); p.xz *= 1.+uBend*w*.30; float an = uBend*.42*smoothstep(-1.2,1.2,p.y)-uBend*.21; p.xy = mat2(cos(an),sin(an),-sin(an),cos(an))*p.xy; p.x += uBend*.25*w;
      float cut = st<.5 ? .5 : -3.5; float sd = idx>cut ? 1. : -1.; float fr = uBreak*exp(-abs(p.y)*.55); float near = exp(-abs(idx-cut)*.16); p.y += sd*uBreak*.50; float r2 = sd*uBreak*.15; p.xy = mat2(cos(r2),sin(r2),-sin(r2),cos(r2))*p.xy; vec3 q = vec3(vn(vec3(idx*.13,st*9.,uTime*.25)),vn(vec3(idx*.13+20.,st*9.,uTime*.22)),vn(vec3(idx*.13+40.,st*9.,uTime*.27)))-.5; p += q*uBreak*near*1.5; p.xz += (st-.5)*uBreak*near*vec2(.9,.4);
      p.x += sin(p.y*.24+uTime*.18)*.35; p.z += cos(p.y*.20+uTime*.15)*.35; return p; }`
  S.warp = WARP
  const m = new THREE.Mesh(g, tissue({ key: 'dna', uniforms: u, vhead: 'attribute vec4 a, b; varying vec4 vB; varying float vY;' + WARP, vert: 'vB = b; vY = a.y; P = position*a.w*1.12+warp(a.xyz,b.y,b.z);', fhead: 'varying vec4 vB; varying float vY; uniform float uHit, uBreak; uniform vec3 uHitC;',
    surf: `float k = vB.x; tc = k<.5 ? vec3(.88,.52,.20) : k<1.5 ? vec3(.80,.62,.46) : k<2.5 ? vec3(.72,.16,.12) : k<3.5 ? vec3(.66,.60,.58) : k<4.5 ? vec3(.10,.38,.52) : k<5.5 ? vec3(.16,.50,.56) : k<6.5 ? vec3(.17,.26,.55) : vec3(.27,.38,.64); if(vB.y>.5&&k<1.5) tc = mix(tc,vec3(.60,.66,.78),.55); tc *= .86+.28*vn(vP*14.); tR=.32; tW=1.; tWR=.12; tS=tc*.35; float d = exp(-pow(vY/.85,2.)); tG = uHitC*uHit*d*(.18+1.*pow(1.-NV,2.))*(.75+.25*sin(uTime*5.)); float e = exp(-abs(vB.z-(vB.y<.5?.5:-3.5))*.55)*uBreak; tG += vec3(1.,.16,.05)*e*(.5+pow(1.-NV,2.)*2.);` })); m.frustumCulled = false; scene.add(m)
  // 致癌物：飞来，平面分子插进碱基之间
  S.bp = molecules('bpde', '#c8ff4d', 1, { scale: .135, glow: .7, uniforms: u, decl: WARP + 'uniform float uHit;', seed: 4, detail: 3, spin: .0, motion: 'float e = clamp(uHit,0.,1.); e = e*e*(3.-2.*e); vec3 fr = vec3(5.2,2.6,3.2), to = vec3(.62,.05,.38); o = mix(fr,to,e)+vec3(sin(uTime*.7),cos(uTime*.6),0.)*.25*(1.-e); ang = mix(vec3(uTime*.35,uTime*.25,.4),vec3(1.5708,.55,0.),e); o.x += sin(o.y*.24+uTime*.18)*.35*e; o.z += cos(o.y*.20+uTime*.15)*.35*e;' })
  S.free = molecules('bpde', '#c8ff4d', 16, { scale: .085, glow: .45, seed: 14, detail: 2, spin: .4, motion: 'vec3 q = (s.xyz-.5)*vec3(16.,9.,9.); o = q+vec3(sin(uTime*.2+s.w*20.),cos(uTime*.17+s.x*20.),sin(uTime*.15+s.y*20.))*.7; if(length(o.xz)<2.) o.xz = normalize(o.xz)*2.;' })
  S.ace = molecules('acetaldehyde', '#d4ff3a', 90, { scale: .105, glow: .6, uniforms: u, decl: WARP + 'uniform float uHit;', seed: 7, detail: 2, motion: 'vec3 q = (s.xyz-.5)*vec3(15.,9.,9.); q += vec3(sin(uTime*.4+s.w*20.),cos(uTime*.33+s.x*20.),sin(uTime*.3+s.y*20.))*.8; vec3 to = vec3(cos(s.x*6.283)*.95,(s.y-.5)*5.5,sin(s.x*6.283)*.95); float at = step(s.w,.45)*smoothstep(s.z*.5,s.z*.5+.35,uHit); o = mix(q,warp(to,step(.5,s.x),to.y/.34),at); gl = 1.+at;' }); scene.add(S.bp, S.free, S.ace)
  S.dust = dust(scene, 420, [22, 16, 16], .035, '#9fc8ff', .5); S.mode = (sm) => { S.bp.visible = S.free.visible = sm; S.ace.visible = !sm; u.uHitC.value.set(sm ? '#c8ff4d' : '#d4ff3a') }; S.reset = () => { u.uBend.value = u.uHit.value = u.uBreak.value = 0 }
  S.mode(true); S.focus = 9; S.aperture = 4; Object.assign(S.look, { exposure: 1.1, bloom: .18, vignette: .65 }); return S
}

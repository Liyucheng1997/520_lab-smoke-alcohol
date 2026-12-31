// 纤毛上皮：约 2 万根纤毛随异时波摆动，把黏液和灰尘往外扫。单位 ≈ 5 µm
import * as THREE from 'three'
import { tissue } from '../core/glsl.js'
import { environment } from '../core/engine.js'
import { smoke } from '../core/smoke.js'
import { base, C, V, dust, rand, attr, sun, backdrop } from '../core/util.js'

export function makeCilia(renderer, quality = 1) {
  const S = base(34, .05, 60), { scene } = S; backdrop(scene, '#4a1c18', '#0b0404', { off: [0, .35], noise: .5 }); scene.fog = new THREE.FogExp2('#24100d', .062)
  scene.environment = environment(renderer, { fill: '#2a1512', kp: 5, rp: 6, rim: '#ffc9a8', tp: 3, wp: 5 }); scene.environmentIntensity = .5
  sun(scene, '#fff0e0', 2.2, -3, 5, 2); sun(scene, '#ffb08c', 3.4, 2, 2.4, -6); sun(scene, '#ff7f66', 1.2, 5, 1, -2)
  const u = S.u = { uStun: { value: 0 }, uTar: { value: 0 }, uBeatT: { value: 0 } }, R = rand(4)
  // 细胞床：铺路石一样的上皮细胞，间杂分泌黏液的杯状细胞
  const cells = [], sp = .92; for (let j = -13; j <= 9; j++) for (let i = -13; i <= 13; i++) cells.push([(i + (j & 1) * .5) * sp + (R() - .5) * .22, j * sp * .87 + (R() - .5) * .22, R()])
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(27, 21, 300, 230).rotateX(-Math.PI / 2).translate(0, 0, -1.6), tissue({ key: 'bed', uniforms: u, fhead: 'uniform float uTar;',
    vert: 'P.y += (vn(P*1.1)-.5)*.35+(vn(P*.45)-.5)*.7;', surf: `vec3 v = vor(vec3(vP.x,0.,vP.z)*1.1); tc = mix(vec3(.50,.16,.14),vec3(.86,.45,.38),smoothstep(0.,.35,v.y))*(.7+.5*fbm(vP*3.)); tH = smoothstep(0.,.3,v.y)*.05+fbm(vP*9.)*.03; tR=.4; tW=1.; tWR=.15; tS=vec3(.5,.14,.10); tc = mix(tc,vec3(.05,.03,.02),uTar*smoothstep(.45,.75,fbm(vP*1.7)));` })); bed.frustumCulled = false; scene.add(bed)
  const per = Math.round(48 * quality), seg = 7, n = Math.floor(cells.filter((c) => c[2] < .86).length * per), g = new THREE.InstancedBufferGeometry(), cyl = new THREE.CylinderGeometry(.55, 1, 1, 5, seg, false).translate(0, .5, 0)
  g.index = cyl.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, cyl.attributes[k]); const a = new Float32Array(n * 4), b = new Float32Array(n * 4); let k = 0
  for (const [x, z, t] of cells) if (t < .86) for (let i = 0; i < per; i++) { const r = Math.sqrt((i + .5) / per) * .47, th = i * 2.39996 + t * 6; a.set([x + Math.cos(th) * r + (R() - .5) * .05, z + Math.sin(th) * r + (R() - .5) * .05, .82 + R() * .36, R()], k * 4); b.set([R(), R(), t, R()], k * 4); k++ }
  attr(g, 'a', a, 4); attr(g, 'b', b, 4); g.instanceCount = k; S.count = k
  const cil = new THREE.Mesh(g, tissue({ key: 'cilia', uniforms: u, fhead: 'varying float vHt, vSd; uniform float uTar, uStun;', vhead: 'attribute vec4 a, b; varying float vHt, vSd; uniform float uStun, uBeatT, uTar;',
    vert: /* glsl */`float h = position.y; vHt = h; vSd = b.w; float stun = clamp(uStun*1.35-b.x*.35-.12*sin(a.x*1.7+a.y),0.,1.);
      float ph = a.x*.95+a.y*.35+(b.y-.5)*.55-uBeatT*(1.+(b.x-.5)*.5*stun), st = sin(ph+.55*sin(ph)); // 快挥慢收
      float amp = mix(1.,.07,stun), lean = st*.62*amp+.10+stun*(.35+.95*(b.z-.3)+(b.y-.5)*1.3), curl = (cos(ph)*.55*amp)+stun*(b.x-.3)*1.5, side = stun*(b.w-.5)*1.4;
      float H = 1.55*a.z*mix(1.,.78+.22*b.y,stun), th = lean*h+curl*h*h*.6; vec3 c = vec3(sin(th)*h*H,cos(th)*h*H*(1.-.10*abs(lean)),sin(side*h)*h*H*.6);
      vec3 bs = vec3(a.x,(vn(vec3(a.x,0.,a.y)*1.1)-.5)*.35+(vn(vec3(a.x,0.,a.y)*.45)-.5)*.7,a.y); float r = .021*(1.+stun*uTar*.9*smoothstep(.35,1.,h)*b.y);
      vec3 T = normalize(vec3(sin(th),cos(th),sin(side)*.4)); P = bs+c+vec3(position.x*T.y,-position.x*T.x,position.z)*r; objectNormal = normalize(vec3(normal.x*T.y,-normal.x*T.x+normal.y*.2,normal.z));`,
    surf: /* glsl */`tc = mix(vec3(.80,.36,.30),vec3(1.,.84,.74),smoothstep(0.,.85,vHt)); float t = uTar*smoothstep(.95-uTar*.75,1.15-uTar*.6,vHt+vSd*.45+fbm(vP*2.2)*.3-.15); tc = mix(tc,mix(vec3(.20,.10,.045),vec3(.04,.022,.014),vSd),t*.95); tAO = mix(.16,1.,smoothstep(0.,.75,vHt)); tR=.42; tW=mix(.55,1.,t); tWR=.2; tS=mix(vec3(.75,.32,.22),vec3(.04,.02,.01),t); tc = mix(tc,vec3(.55,.42,.36),uStun*(1.-t)*.30);` })); cil.frustumCulled = false; scene.add(cil)
  // 随纤毛流动的黏液珠 / 灰尘：被扫走。被烟熏后停在原地
  const mk = (cnt, seed, mat) => { const q = new THREE.InstancedBufferGeometry(), s = new THREE.IcosahedronGeometry(1, 3), d = new Float32Array(cnt * 4), r = rand(seed); for (const kk in s.attributes) q.setAttribute(kk, s.attributes[kk]); for (let i = 0; i < cnt * 4; i++) d[i] = r(); attr(q, 'd', d, 4); q.instanceCount = cnt; const m = new THREE.Mesh(q, mat); m.frustumCulled = false; scene.add(m); return m }
  S.dust = mk(70, 6, tissue({ key: 'grain', uniforms: u, vhead: 'attribute vec4 d; uniform float uStun, uBeatT;', vert: `float x = mod(d.x*26.+uBeatT*.42*(.8+.4*d.z),26.)-13.; float y = 1.62+.16*sin(uBeatT*.9-x*.95)+d.w*.25; float r = .05+.10*d.w*d.w; P = position*r*(1.+.35*(vn(position*2.+d.xyz*30.)-.5)*2.)+vec3(x,y,d.y*18.-13.);`, surf: 'tc = vec3(.86,.78,.62)*(.6+.6*vn(vP*3.)); tR=.5; tW=.8; tS=vec3(.3,.2,.1);' }))
  // 焦油滴：从烟里落下，粘在纤毛上
  S.drops = mk(420, 8, tissue({ key: 'tardrop', uniforms: { ...u, uFall: (S.fall = { value: 0 }) }, vhead: 'attribute vec4 d; uniform float uFall;', vert: `float f = clamp((uFall*1.7-d.w)*1.6,0.,1.), e = f*f; float r = (.035+.115*d.z*d.z*d.z+.02*d.x)*smoothstep(0.,.05,f); vec3 q = vec3(d.x*22.-11.,mix(5.5+d.z*2.,1.05+d.w*.5,e),d.y*15.-11.); q.x += (1.-e)*sin(uTime*.7+d.w*20.)*.35; P = position*r*vec3(1.,mix(1.,.72,e),1.)*(1.+.3*(vn(position*1.7+d.xyz*20.)-.5))+q;`, surf: 'tc = mix(vec3(.050,.026,.012),vec3(.22,.10,.03),pow(1.-NV,2.)); tR=.18; tW=1.; tWR=.05; tS=vec3(.10,.04,.01);' }))
  S.smoke = smoke(scene, 150, 'float t = fract(s.x+uTime*.045); o = vec3(mix(-13.,13.,t),2.4+s.y*2.6+.5*sin(t*9.+s.z*6.),mix(-14.,3.,s.z)); k = smoothstep(0.,.12,t)*smoothstep(1.,.88,t)*smoothstep(uFill*30.-15.-3.,uFill*30.-15.+3.,-o.x)+0.; k = smoothstep(0.,.1,t)*smoothstep(1.,.9,t)*smoothstep(0.,.35,uFill*1.4-t); z = .7+s.w;', { size: 4.2, alpha: .15, lit: '#f0dfd0', dark: '#3a2722', decl: 'uniform float uFill;', uniforms: { uFill: (S.fill = { value: 0 }) } })
  S.smoke.userData.u.uL.value.set(0, 4, -2); S.smoke.userData.u.uLr.value = 16
  dust(scene, 260, [22, 6, 18], .035, '#ffcfae', .5).position.y = 3
  S.focus = 6; S.aperture = 2.2; Object.assign(S.look, { exposure: 1.0, bloom: .16, vignette: .7 }); return S
}

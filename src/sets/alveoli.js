// 肺泡：外面看是一串裹着毛细血管网的葡萄，里面是 0.5 微米厚的气血屏障。单位 ≈ 150 µm
import * as THREE from 'three'
import { tissue } from '../core/glsl.js'
import { environment } from '../core/engine.js'
import { smoke } from '../core/smoke.js'
import { molecules } from '../core/mol.js'
import { base, C, V, dust, sun, backdrop, rand } from '../core/util.js'

const NET = /* glsl */`
vec4 net(vec3 p, float px){ // 毛细血管网：细胞边界即血管。返回 (血管截面高度, 血管掩膜, 红细胞, 动静脉偏向)
  vec3 w = p*5.4+(vn3(p*3.6)-.5)*1.15; vec3 v = vor(w); float r = .10+.13*vn(p*4.); float t = clamp(v.y/r,0.,1.); float h = sqrt(max(0.,1.-t*t)), m = 1.-smoothstep(.72,1.,t);
  vec3 q = p*15.+vec3(uTime*.9,-uTime*1.3,uTime*.7)*1.0; float c = smoothstep(.52,.70,vn(q)*.7+vn(q*1.9+3.)*.3); return vec4(h,m,c*m,smoothstep(.35,.65,vn(p*.55+2.))); }`

export async function makeAlveoli(renderer) {
  const buf = await fetch(import.meta.env.BASE_URL + 'models/alveoli.bin').then((r) => r.arrayBuffer()), n = new DataView(buf).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n
  const P = new Int16Array(buf, o, J.nv * 4); o += J.nv * 8; const Nn = new Int8Array(buf, o, J.nv * 4); o += J.nv * 4; const I = new Uint32Array(buf.slice(o, o + J.nf * 12))
  const pos = new Float32Array(J.nv * 3), nor = new Float32Array(J.nv * 3), ao = new Float32Array(J.nv); for (let i = 0; i < J.nv; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = P[i * 4 + k] / 32767 * 5; nor[i * 3 + k] = Nn[i * 4 + k] / 127 } ao[i] = Nn[i * 4 + 3] / 127 }
  const S = base(38, .02, 60), { scene } = S; S.back = backdrop(scene, '#3a1614', '#070304', { noise: .6 }); scene.fog = new THREE.FogExp2('#1a0a0a', .045); scene.environment = environment(renderer, { fill: '#251312', kp: 5, rp: 7, rim: '#ffd0b8', tp: 3, wp: 5 }); scene.environmentIntensity = .5
  sun(scene, '#fff1e4', 2.0, -3, 4, 5); sun(scene, '#ff9a80', 3.2, 3, 1.5, -5); sun(scene, '#8fb4ff', .9, 5, 2, 1)
  const u = S.u = { uTar: { value: 0 }, uO2: { value: 1 }, uGas: { value: 0 }, uInside: { value: 0 } }, geo = (p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1)); g.setIndex(new THREE.BufferAttribute(I.subarray(p[0], p[0] + p[1]), 1)); return g }
  const outer = new THREE.Mesh(geo(J.parts.outer), tissue({ key: 'alvO', uniforms: u, vhead: 'attribute float ao; varying float vAo;', vert: 'vAo = ao; P += normal*((vn(position*1.15)-.5)*.34+(vn(position*2.7)-.5)*.10);', fhead: 'varying float vAo; uniform float uTar, uO2, uGas;\n' + NET, surf: /* glsl */`float px = length(fwidth(vP)); vec4 k = net(vP,px); float tube = smoothstep(1.7,2.3,vP.y);
      vec3 skin = vec3(.95,.52,.45)*(.85+.3*fbm(vP*4.)); vec3 blood = mix(vec3(.23,.13,.42),vec3(.80,.07,.06),k.w*uO2); tc = mix(skin,blood*(.65+.7*k.z),k.y*(1.-tube*.75)); tc = mix(tc,vec3(.09,.055,.04),uTar*smoothstep(.40,.72,fbm(vP*1.6)+.12*(1.-vAo))*.88);
      tH = k.x*.026*(1.-tube*.8)+fbm(vP*14.)*.006; tAO = mix(.22,1.,vAo); tR=.36; tW=1.; tWR=.14; tS = mix(vec3(.60,.22,.17),vec3(.35,.03,.02),k.y)*(1.-uTar*.6); tG = (vec3(1.,.34,.20)*(pow(1.-NV,1.8)*.42+.05)+vec3(.75,.72,.68)*uGas*.10*(.4+fbm(vP*1.6+uTime*.2)))*(1.-k.y*.7); ` }))
  const inner = new THREE.Mesh(geo(J.parts.inner), tissue({ key: 'alvI', uniforms: u, vhead: 'attribute float ao; varying float vAo;', vert: 'vAo = ao; P += normal*(vn(position*3.)-.5)*.03;', fhead: 'varying float vAo; uniform float uTar, uO2, uGas;\n' + NET, surf: /* glsl */`float px = length(fwidth(vP)); vec4 k = net(vP,px); vec3 cell = vor(vP*2.3+9.);
      tc = mix(vec3(.96,.66,.58),vec3(.86,.44,.38),fbm(vP*3.)); vec3 blood = mix(vec3(.30,.15,.48),vec3(.86,.07,.05),mix(k.w,1.,.35)*uO2); tc = mix(tc,blood*(.55+.9*k.z),k.y*.82); tc *= .90+.14*smoothstep(0.,.12,cell.y);
      float th = 1.-uTar*.66, bl = fbm(vP*1.5+1.)*.62+vn(vP*7.)*.23+vn(vP*21.)*.15, t = smoothstep(th-.02,th+.09,bl)*step(.01,uTar); tc = mix(tc,mix(vec3(.17,.08,.03),vec3(.022,.014,.012),smoothstep(0.,.14,bl-th)),t*.95);
      tH = k.x*.022+fbm(vP*11.)*.008+t*vn(vP*24.)*.02; tAO = mix(.35,1.,vAo); tR=.34; tW=1.; tWR=mix(.10,.22,t); tS=mix(vec3(.55,.2,.15),vec3(.02),t); tG = mix(vec3(.62,.17,.11),vec3(.75,.05,.03),k.y)*(.16+.20*k.y*k.z)*(1.-t);` }))
  for (const m of [outer, inner]) { m.frustumCulled = false; scene.add(m) } S.outer = outer; S.inner = inner
  // 选一个朝向镜头、足够大的肺泡当「舞台」
  const B = J.balls.filter((b) => b[1] < 0 && b[1] > -2.4), home = S.home = B.sort((a, b) => (b[2] + b[3] * 2 + Math.abs(b[0]) * .3) - (a[2] + a[3] * 2 + Math.abs(a[0]) * .3))[0]
  // 镜头从管腔（k≈2）穿过肺泡口，停在腔内（k≈.6）
  { const hc = V(home[0], home[1], home[2]); let best = null, bd = 9; for (const [a, b] of [[V(0, -.2, .1), V(-1.9, -2, .5)], [V(0, -.2, .1), V(1.7, -1.9, .9)], [V(0, -.1, .1), V(.1, -1.5, -2)], [V(0, 1.6, 0), V(0, -.4, .1)]]) { const q = new THREE.Line3(a, b).closestPointToPoint(hc, true, V()), d = q.distanceTo(hc); if (d < bd) { bd = d; best = q } }
    const n = best.clone().sub(hc).normalize(), side = V(0, 1, 0).cross(n).normalize(); S.eye = (k, sx = 0, sy = 0) => { S.camera.position.copy(hc).addScaledVector(n, k * home[3]).addScaledVector(side, sx * home[3]).add(V(0, sy * home[3], 0)); S.camera.lookAt(hc.clone().addScaledVector(n, -home[3] * .6).add(V(0, -home[3] * .18, 0))) }; S.inDir = n }
  const lamp = S.lamp = new THREE.PointLight('#ffe3cf', 0, 12, 1.6); scene.add(lamp)
  const hu = { uHome: { value: new THREE.Vector4(...home) } }
  const drift = (go) => `float t = fract(s.x+uTime*${go}*(.6+.8*s.y)); vec3 d = normalize(s.yzw-.5+.001); vec3 st = uHome.xyz+(s.wxy-.5)*uHome.w*1.0; vec3 en = uHome.xyz+d*uHome.w*1.32; o = mix(st,en,t)+vec3(sin(uTime*1.3+s.w*30.),cos(uTime*1.1+s.z*30.),sin(uTime+s.y*30.))*.05*(1.-t); sc = smoothstep(0.,.08,t)*smoothstep(1.,.93,t)*smoothstep(.16,.34,distance(cameraPosition,o)); gl = 1.;`
  S.o2 = molecules('O2', '#ff6a5a', 60, { scale: .011, glow: .5, motion: drift('.10'), decl: 'uniform vec4 uHome;', uniforms: hu, seed: 2 }); S.co = molecules('CO', '#8ea2b8', 80, { scale: .013, glow: .8, motion: drift('.13'), decl: 'uniform vec4 uHome;', uniforms: hu, seed: 5 }); S.nic = molecules('nicotine', '#7df0d0', 30, { scale: .010, glow: .9, motion: drift('.09'), decl: 'uniform vec4 uHome;', uniforms: hu, seed: 8 }); scene.add(S.o2, S.co, S.nic)
  // 沉下来的烟尘颗粒
  { const nT = 1500, R = rand(31), sph = new THREE.IcosahedronGeometry(1, 2), g = new THREE.InstancedBufferGeometry(); for (const k in sph.attributes) g.setAttribute(k, sph.attributes[k]); const d = new Float32Array(nT * 4); for (let i = 0; i < nT; i++) { const th = R() * 6.283, z = R() * 2 - 1, q = Math.sqrt(1 - z * z); d.set([Math.cos(th) * q, z, Math.sin(th) * q, R()], i * 4) }
    g.setAttribute('d', new THREE.InstancedBufferAttribute(d, 4)); g.instanceCount = nT
    S.soot = new THREE.Mesh(g, tissue({ key: 'soot', uniforms: { ...hu, uFall: (S.fall = { value: 0 }) }, vhead: 'attribute vec4 d; uniform vec4 uHome; uniform float uFall;', vert: `float f = clamp(uFall*1.8-d.w,0.,1.), e = f*f*(3.-2.*f); float r = (.003+.011*pow(fract(d.w*17.),4.))*smoothstep(0.,.1,f); r *= smoothstep(.15,.35,distance(cameraPosition,uHome.xyz+d.xyz*uHome.w*mix(.15,1.01,e))); P = position*r*(1.+.7*(vn(position*2.+d.xyz*40.)-.5)*1.6)+uHome.xyz+d.xyz*uHome.w*mix(.15,1.01,e)+vec3(sin(uTime+d.w*50.),cos(uTime*.8+d.w*70.),0.)*.05*(1.-e);`, surf: 'tc = vec3(.035,.024,.020); tR=.35; tW=.9; tWR=.12; tS=vec3(.02);' })); S.soot.frustumCulled = false; scene.add(S.soot) }
  // 尘细胞（肺泡巨噬细胞）：努力吞，但吞进去的焦油消化不了
  { const dir = S.inDir.clone().multiplyScalar(-.62).add(V(0, -.72, 0)).normalize(), c = V(home[0], home[1], home[2]).add(dir.clone().multiplyScalar(home[3] * .86)); S.macroPos = c
    S.macro = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 40), tissue({ key: 'macro', uniforms: { ...u, uAte: (S.ate = { value: 0 }) }, vhead: `vec3 mac(vec3 q){ float k = vn(q*2.1+vec3(0.,uTime*.22,0.)), k2 = vn(q*5.+uTime*.3); vec3 p = q*(.85+.55*k*k+.12*k2); float sk = smoothstep(.1,-.6,p.y); p.xz *= 1.+sk*.55*(.4+vn(vec3(normalize(q.xz+1e-4)*2.2,uTime*.15))); p.y *= .72; return p; }`, vert: `P = mac(position); { vec3 e1 = normalize(cross(position,vec3(.31,.9,.2))), e2 = cross(position,e1); objectNormal = normalize(cross(mac(normalize(position+e1*.03))-P,mac(normalize(position+e2*.03))-P)); if(dot(objectNormal,position)<0.) objectNormal = -objectNormal; }`, fhead: 'uniform float uAte;',
      surf: `vec3 g = vP*3.6; float n = fbm(g); vec3 v = vor(vP*5.5+4.); tc = mix(vec3(.80,.74,.78),vec3(.62,.50,.62),n); float nuc = smoothstep(.62,.40,length(vP-vec3(.12,.25,.2))); tc = mix(tc,vec3(.34,.20,.42),nuc*.75); float eat = uAte*smoothstep(.40,.18,v.x)*step(v.z,uAte*.6); tc = mix(tc,vec3(.03,.02,.02),eat); tH = fbm(vP*9.)*.006+vn(vP*26.)*.0014; tR=.4; tW=.9; tWR=.18; tS=vec3(.40,.28,.36); tG = vec3(.42,.30,.42)*pow(1.-NV,2.5)*.35;` }))
    S.macro.scale.setScalar(.17); S.macro.position.copy(c); S.macro.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().negate()); scene.add(S.macro) }
  S.smoke = smoke(scene, 90, 'vec3 d = s.xyz-.5; o = uHome.xyz+d*uHome.w*1.15+vec3(sin(uTime*.3+s.w*20.),cos(uTime*.24+s.x*20.),sin(uTime*.2+s.y*20.))*.10; z = .7+s.w*.7; k = smoothstep(0.,.3,uGas*1.3-s.w);', { size: .62, alpha: .085, lit: '#efe6dc', dark: '#6b5c54', decl: 'uniform vec4 uHome; uniform float uGas;', uniforms: { ...hu, uGas: u.uGas } }); S.smoke.userData.u.uL.value.set(home[0], home[1] + .3, home[2]); S.smoke.userData.u.uLr.value = 2.2
  S.duct = smoke(scene, 120, 'float t = fract(s.x+uTime*.16); o = vec3((s.y-.5)*.45,mix(6.2,-.4,t),(s.z-.5)*.45); k = smoothstep(0.,.1,t)*smoothstep(1.,.8,t)*step(4.4,o.y)*uGas; z = .8+s.w;', { size: .7, alpha: .22, decl: 'uniform float uGas;', uniforms: { uGas: u.uGas } }); S.duct.userData.u.uL.value.set(0, 6, 2)
  S.dust = dust(scene, 260, [16, 14, 14], .03, '#ffb59c', .45)
  // inside：0 在外面看，1 在肺泡里
  S.mode = (inside) => { const i = inside ? 1 : 0; for (const m of [S.o2, S.co, S.nic, S.soot, S.macro, S.smoke]) m.visible = !!i; S.duct.visible = S.dust.visible = !i; lamp.intensity = i ? .9 : 0; lamp.position.set(home[0], home[1] + home[3] * .3, home[2]); scene.environmentIntensity = i ? .32 : .5; S.look.exposure = i ? 1.05 : 1.1 }
  Object.assign(S.look, { bloom: .16, vignette: .7 }); return S
}

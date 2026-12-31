// 血管腔：红细胞流、血管收缩、斑块。单位 = 血管半径
import * as THREE from 'three'
import { tissue } from '../core/glsl.js'
import { environment } from '../core/engine.js'
import { molecules } from '../core/mol.js'
import { base, C, dust, rand, attr, backdrop } from '../core/util.js'

const LUMEN = /* glsl */`
uniform float uCon, uPlaque; 
vec2 bendv(float z){ return vec2(sin(z*.13)*.9,cos(z*.10)*.6-.6); }
float lumen(float z, float th){ float w = exp(-pow((z+4.6)/3.4,2.)); float sp = uCon*(.16+.42*smoothstep(-1.5,-7.,z)+.05*sin(z*.9)); float n = vn(vec3(cos(th)*1.3+3.,sin(th)*1.3,z*.55)); float side = smoothstep(-.45,.7,cos(th-.15)); return max(.16,1.-sp-uPlaque*w*(.20+.66*side*(.7+.6*n))); }`

export function rbcGeo(seg = 40, rings = 12) {
  const h = (r) => .5 * Math.sqrt(Math.max(0, 1 - r * r)) * (.207 + 2.003 * r * r - 1.123 * r ** 4), pts = []
  for (let i = 0; i <= rings; i++) { const r = Math.sin(i / rings * Math.PI / 2); pts.push(new THREE.Vector2(r, -h(r))) } for (let i = rings - 1; i >= 0; i--) { const r = Math.sin(i / rings * Math.PI / 2); pts.push(new THREE.Vector2(r, h(r))) }
  return new THREE.LatheGeometry(pts, seg)
}

export function makeBlood(renderer, quality = 1) {
  const S = base(58, .03, 60), { scene } = S; scene.background = C('#0c0101'); scene.fog = new THREE.FogExp2('#120202', .105); scene.environment = environment(renderer, { fill: '#2c0a08', kp: 5, rp: 5, rim: '#ffb9a0', tp: 3, wp: 5 }); scene.environmentIntensity = .34
  const L = new THREE.DirectionalLight('#ffe7d6', .75); L.position.set(-2, 3, 3); const L2 = new THREE.DirectionalLight('#ff6a4a', 1.1); L2.position.set(1, .6, -4); scene.add(L, L2); const lamp = S.lamp = new THREE.PointLight('#ffe0cc', 3.2, 16, 1.6); lamp.position.set(.2, .4, 1); scene.add(lamp)
  const u = S.u = { uCon: { value: 0 }, uPlaque: { value: 0 }, uFlowT: { value: 0 }, uCO: { value: 0 }, uDmg: { value: 0 }, uStick: { value: 0 }, uCamZ: { value: 1.6 } }
  const g = new THREE.CylinderGeometry(1, 1, 44, 150, 340, true).rotateX(Math.PI / 2).translate(0, 0, -18)
  const wall = new THREE.Mesh(g, tissue({ key: 'wall', uniforms: u, opts: { side: THREE.BackSide }, vhead: LUMEN + 'varying float vTh, vPl;', vert: `float th = atan(position.y,position.x), z = position.z; float R = lumen(z,th)*1.06; float f = sin(th*9.+vn(vec3(z*.5,th,1.))*3.)*.030*(.25+uCon*3.); R += f; vTh = th; { float w = exp(-pow((z+4.6)/3.4,2.)); vPl = uPlaque*w*smoothstep(-.55,.35,cos(th-.15)); } P = vec3(cos(th)*R,sin(th)*R,z); P.xy += bendv(z);`, fhead: 'varying float vTh, vPl; uniform float uDmg, uCon;',
    surf: /* glsl */`vec3 q = vec3(cos(vTh)*4.2,sin(vTh)*4.2,vP.z*1.25); vec3 v = vor(q); float bord = 1.-smoothstep(.02,.14,v.y); tc = mix(vec3(.46,.10,.08),vec3(.64,.20,.15),v.z)*(.75+.45*fbm(q*.7)); tc = mix(tc,vec3(.36,.05,.05),bord*.65); float nuc = smoothstep(.26,.10,length((v.x)*vec2(1.)));tc = mix(tc,vec3(.52,.12,.14),nuc*.5);
      float raw = uDmg*smoothstep(.52,.62,fbm(q*.42+3.)); tc = mix(tc,vec3(.55,.05,.03)*(.6+.8*vn(q*6.)),raw); float pl = smoothstep(.10,.30,vPl+(.5-fbm(q*.8))*.30)*step(.01,vPl); vec3 fatc = mix(vec3(.93,.74,.40),vec3(.98,.90,.68),fbm(q*2.1)); fatc = mix(fatc,vec3(.62,.16,.10),smoothstep(.62,.8,fbm(q*1.3+7.))*.6); tc = mix(tc,fatc,pl*.96); tS = tS;
      tH = (1.-bord)*.02+fbm(q*3.)*.03+raw*vn(q*9.)*.05+pl*(fbm(q*2.3)*.12); tR=.42; tW=.95; tWR=.18; tS=mix(vec3(.55,.10,.07),vec3(.45,.30,.12),pl); tG = fatc*pl*.20;` })); wall.frustumCulled = false; scene.add(wall)
  const n = Math.round(1500 * quality), q = new THREE.InstancedBufferGeometry(), rb = rbcGeo(quality > .6 ? 40 : 24, quality > .6 ? 11 : 7), R = rand(12), a = new Float32Array(n * 4), b = new Float32Array(n * 4); q.index = rb.index; for (const k in rb.attributes) q.setAttribute(k, rb.attributes[k]); for (let i = 0; i < n * 4; i++) { a[i] = R(); b[i] = R() } attr(q, 'a', a, 4); attr(q, 'b', b, 4); q.instanceCount = n
  S.path = `float rr = sqrt(a.y)*.86; float th = a.z*6.283+uFlowT*.02*(a.w-.5); float z = 3.-mod(a.x*38.+uFlowT*(1.35-.95*rr*rr),38.);`
  const rbc = S.rbc = new THREE.Mesh(q, tissue({ key: 'rbc', uniforms: u, vhead: LUMEN + `attribute vec4 a, b; uniform float uFlowT, uCO, uCamZ; varying float vCO, vRnd; mat3 rx(float t){ float c=cos(t),s=sin(t); return mat3(1.,0.,0.,0.,c,s,0.,-s,c); } mat3 rz(float t){ float c=cos(t),s=sin(t); return mat3(c,s,0.,-s,c,0.,0.,0.,1.); } mat3 ry(float t){ float c=cos(t),s=sin(t); return mat3(c,0.,-s,0.,1.,0.,s,0.,c); }`,
    vert: `${S.path} float lm = lumen(z,th); vCO = smoothstep(0.,.08,uCO-b.w*.98); vRnd = b.z; mat3 M = rz(th)*ry(b.x*6.283+uFlowT*(b.y-.5)*.55)*rx(b.y*6.283+uFlowT*(b.z-.3)*.45); vec3 l = position; l.y *= 1.+.12*sin(position.x*2.+uFlowT+b.x*9.); l.xz *= 1.+.05*sin(uFlowT*1.3+b.y*20.); P = M*l*.125*(.92+.16*b.z); objectNormal = M*objectNormal; float open_ = smoothstep(uCamZ-3.2,uCamZ-.6,z); rr = mix(rr,max(rr,.62+.24*rr),open_); P += vec3(cos(th)*min(rr*lm,lm-.12),sin(th)*min(rr*lm,lm-.12),z); P.xy += bendv(z);`, fhead: 'varying float vCO, vRnd; uniform float uCO; varying vec3 vL;',
    surf: /* glsl */`float r = length(vUv2-.5); tc = mix(vec3(.62,.028,.020),vec3(.42,.014,.016),vRnd*.7); tc = mix(tc,vec3(.40,.035,.10),vCO*.85); tR=.36; tW=.75; tWR=.24; tS=mix(vec3(.42,.035,.018),vec3(.20,.012,.06),vCO); tH = vn(vP*38.)*.0008; tG = mix(vec3(.55,.05,.02),vec3(.16,.03,.12),vCO)*pow(1.-NV,2.)*.16; tH += fbm(vP*9.)*.002;` })); rbc.frustumCulled = false; rbc.material.fragmentShader; scene.add(rbc)
  // 附着在红细胞上的气体小点：氧暖红、一氧化碳冷灰蓝
  const seat = `vec4 a = vec4(fract(i.x),i.yzw); ${S.path} float lm = lumen(z,th); o = vec3(cos(th)*rr*lm,sin(th)*rr*lm,z)+normalize(s.xyz-.5)*(.17+.03*s.w); o.xy += bendv(z);`
  const mk = (name, col, cnt, cond, seed, gl) => { const d = new Float32Array(cnt * 4); for (let i = 0; i < cnt; i++) { const k = Math.floor(rand(seed + i * 13)() * n); d.set([a[k * 4], a[k * 4 + 1], a[k * 4 + 2], a[k * 4 + 3]], i * 4) } const m = molecules(name, col, cnt, { scale: .0175, glow: gl, data: d, seed, uniforms: u, decl: LUMEN + 'uniform float uFlowT, uCO;', motion: seat + cond }); scene.add(m); return m }
  S.o2 = mk('O2', '#ff7360', Math.round(1100 * quality), 'sc = 1.-smoothstep(0.,.1,uCO*.9-s.w);', 3, .55); S.co = mk('CO', '#a9c0da', Math.round(900 * quality), 'sc = smoothstep(0.,.1,uCO*.95-s.w)*1.25;', 4, 1.3)
  // 血小板：受损处聚集
  { const m = 520, s = new THREE.IcosahedronGeometry(1, 2), pg = new THREE.InstancedBufferGeometry(), d = new Float32Array(m * 4), r = rand(77); for (const k in s.attributes) pg.setAttribute(k, s.attributes[k]); for (let i = 0; i < m * 4; i++) d[i] = r(); attr(pg, 'd', d, 4); pg.instanceCount = m
    S.plt = new THREE.Mesh(pg, tissue({ key: 'plt', uniforms: u, vhead: LUMEN + 'attribute vec4 d; uniform float uFlowT, uStick;', vert: `float on = step(d.w,.12+uStick*.88); float st = smoothstep(0.,.25,uStick-d.w*.75); float z = mix(3.-mod(d.x*38.+uFlowT*.6,38.),-9.+(d.x-.5)*11.,st); float th = mix(d.y*6.283,.6+(d.y-.5)*2.6,st); float rr = lumen(z,th)*mix(.55+.3*d.z,.985-.10*d.z*d.z,st); vec3 l = position*vec3(1.,mix(.45,.6,d.z),1.)*(1.+.9*st*pow(vn(position*3.+d.xyz*20.),3.)); P = l*.050*(.8+.5*d.z)*on+vec3(cos(th)*rr,sin(th)*rr,z); P.xy += bendv(z);`, surf: 'tc = vec3(.90,.80,.66); tR=.5; tW=.7; tS=vec3(.45,.3,.2); tG=vec3(.35,.25,.15)*pow(1.-NV,2.)*.4;' })); S.plt.frustumCulled = false; scene.add(S.plt) }
  S.dust = dust(scene, 200, [2.4, 2.4, 20], .012, '#ff9a80', .35); S.dust.position.z = -7
  S.pose = (z = 1.6, dx = 0, dy = 0, tz = -8) => { const f = (q) => [Math.sin(q * .13) * .9, Math.cos(q * .10) * .6 - .6]; const [x, y] = f(z), [tx, ty] = f(tz); S.camera.position.set(x + dx, y + dy, z); u.uCamZ.value = z; S.camera.lookAt(tx, ty, tz); lamp.position.set(x - .3, y + .4, z - .2) }
  S.focus = 3; S.aperture = .55; Object.assign(S.look, { exposure: 1.05, bloom: .12, vignette: .7 }); return S
}

// 血红蛋白：四个亚基、四个血红素。氧和一氧化碳争同一个座位
export function makeHb(renderer) {
  const S = base(32, .1, 80), { scene } = S; backdrop(scene, '#4a0d0c', '#0a0203', { noise: .5 }); scene.environment = environment(renderer, { fill: '#2a100e', kp: 7, rp: 7, rim: '#ffc4a8', tp: 4, wp: 5 }); scene.environmentIntensity = .42
  for (const [c, p, x, y, z] of [['#fff0e2', 1.7, -4, 5, 5], ['#ff8a66', 2, 4, 1, -5], ['#7fa8ff', 1.1, 5, 2, 3]]) { const l = new THREE.DirectionalLight(c, p); l.position.set(x, y, z); scene.add(l) }
  const u = S.u = { uSwap: { value: 0 } }, R = rand(5), cs = [[-1.55, 1.25, .35], [1.55, 1.25, -.35], [-1.55, -1.3, -.35], [1.55, -1.3, .35]].map((p) => new THREE.Vector3(...p)), pts = [], out = cs.map((c) => new THREE.Vector3(c.x * .55, c.y * .35, c.z > 0 ? 1.6 : 1.45).normalize())
  // 每个亚基约 190 个残基，沿一条折叠链排布，留出血红素口袋
  const seats = S.seats = cs.map((c, i) => c.clone().add(out[i].clone().multiplyScalar(1.12)))
  cs.forEach((c, i) => { let k = 0, g = 0; while (k < 430 && g++ < 14000) { const p = new THREE.Vector3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); if (p.length() > 1) continue; p.multiply(new THREE.Vector3(1.62, 1.42, 1.38)).add(c); if (p.distanceTo(seats[i]) < .92 || p.clone().sub(seats[i]).cross(out[i]).length() < .74 && p.clone().sub(seats[i]).dot(out[i]) > 0) continue; if (pts.some((q) => q[1] === i && q[0].distanceToSquared(p) < .072)) continue; pts.push([p, i, p.distanceTo(c)]); k++ } })
  const g = new THREE.InstancedBufferGeometry(), s = new THREE.IcosahedronGeometry(1, 3), d = new Float32Array(pts.length * 4), e = new Float32Array(pts.length * 2); for (const k in s.attributes) g.setAttribute(k, s.attributes[k]); pts.forEach(([p, i, r], k) => { d.set([p.x, p.y, p.z, r / 1.5], k * 4); e.set([i, R()], k * 2) }); attr(g, 'd', d, 4); attr(g, 'e', e, 2); g.instanceCount = pts.length
  const prot = new THREE.Mesh(g, tissue({ key: 'hb', uniforms: u, vhead: 'attribute vec4 d; attribute vec2 e; varying vec3 vK;', vert: 'vK = vec3(e,d.w); P = position*(.235+.12*e.y*e.y)+d.xyz+.03*sin(uTime*1.6+e.y*40.+d.yzx*2.);', fhead: 'varying vec3 vK;', surf: 'bool al = vK.x<.5||vK.x>2.5; tc = al ? vec3(.74,.25,.20) : vec3(.52,.11,.14); tc *= .62+.6*vK.y; tc = mix(tc,vec3(.86,.62,.52),step(.88,fract(vK.y*7.3))*.6); tAO = smoothstep(.45,1.12,vK.z)*.88+.12; tR=.42; tW=.75; tWR=.25; tS=vec3(.5,.12,.08); tG = vec3(.6,.14,.08)*pow(1.-NV,2.4)*.35;' })); prot.frustumCulled = false; scene.add(prot)
  // 血红素：卟啉环 + 中央铁
  const heme = []; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; for (const [r, t] of [[.36, 0], [.50, .30], [.50, -.30], [.66, .17], [.66, -.17], [.52, .785]]) heme.push([Math.cos(a + t) * r, Math.sin(a + t) * r, t === 0 ? 1 : 0]) }
  const hg = new THREE.InstancedBufferGeometry(), hs = new THREE.IcosahedronGeometry(1, 3), hd = new Float32Array(heme.length * 16 + 16), hc = new Float32Array(heme.length * 16 + 16); for (const k in hs.attributes) hg.setAttribute(k, hs.attributes[k]); let m = 0
  seats.forEach((c, i) => { const M = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out[i]); heme.forEach(([x, y, n]) => { const p = new THREE.Vector3(x, y, 0).applyQuaternion(M).add(c); hd.set([p.x, p.y, p.z, .10], m * 4); hc.set([n, i, 0, 0], m * 4); m++ }); hd.set([c.x, c.y, c.z, .20], m * 4); hc.set([2, i, 0, 0], m * 4); m++ })
  attr(hg, 'd', hd, 4); attr(hg, 'k', hc, 4); hg.instanceCount = m; const hm = new THREE.Mesh(hg, tissue({ key: 'heme', uniforms: u, vhead: 'attribute vec4 d, k; varying vec2 vK; uniform float uSwap;', vert: 'vK = vec2(k.x,smoothstep(0.,.06,uSwap-k.y*.22-.12)); P = position*d.w+d.xyz;', fhead: 'varying vec2 vK;', surf: 'tc = vK.x>1.5 ? vec3(1.,.42,.12) : vK.x>.5 ? vec3(.25,.42,.95) : vec3(.42,.16,.16); tR=.25; tW=1.; tG = vK.x>1.5 ? mix(vec3(1.,.36,.08),vec3(.35,.55,.85),vK.y)*2.2 : vec3(0.); tS=tc*.3;' })); hm.frustumCulled = false; scene.add(hm)
  const sd = new Float32Array(16); seats.forEach((c, i) => { const p = c.clone().add(out[i].clone().multiplyScalar(.42)); sd.set([p.x, p.y, p.z, i], i * 4) })
  const decl = 'uniform float uSwap;'
  S.o2 = molecules('O2', '#ff4a3a', 4, { scale: .22, glow: .8, data: sd, uniforms: u, decl, seed: 3, detail: 3, spin: .4, motion: 'float t = uSwap-i.w*.22-.10; float e = smoothstep(0.,.16,t); vec3 d = normalize(i.xyz*vec3(.8,1.,.3)+vec3(0.,0.,1.4)); o = i.xyz+d*e*e*5.5+vec3(e*2.*(s.x-.5),e*2.*(s.y-.5),0.); sc = 1.-smoothstep(.5,1.,e)*.9;' })
  S.co = molecules('CO', '#a9c0da', 4, { scale: .23, glow: 1.2, data: sd, uniforms: u, decl, seed: 9, detail: 3, spin: .3, motion: 'float t = uSwap-i.w*.22+.10; float e = smoothstep(0.,.20,t); e = e*e*(3.-2.*e); vec3 d = normalize(vec3(sign(i.x)*.9,i.y*.35,1.2)); o = i.xyz+d*(1.-e)*6.5; sc = smoothstep(0.,.1,t); ang *= 1.-e*.85;' }); scene.add(S.o2, S.co)
  S.freeO2 = molecules('O2', '#ff4a3a', 26, { scale: .13, glow: .5, seed: 13, motion: 'float t = uTime*.12; o = (vec3(fract(s.x+t*.11*(s.y+.3)),fract(s.y+t*.09),s.z)-.5)*vec3(17.,11.,9.); if(length(o)<4.) o = normalize(o)*4.; sc = 1.;' }); scene.add(S.freeO2)
  dust(scene, 160, [22, 14, 12], .05, '#ff9a86', .35); S.focus = 11; S.aperture = 4; Object.assign(S.look, { exposure: 1.05, bloom: .16, vignette: .65 }); return S
}

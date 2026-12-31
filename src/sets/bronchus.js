// 支气管腔内：跟着烟一起冲进去。单位 = 支气管半径（约 6 mm）
import * as THREE from 'three'
import { tissue } from '../core/glsl.js'
import { environment } from '../core/engine.js'
import { smoke } from '../core/smoke.js'
import { base, C, V, dust } from '../core/util.js'

export function makeBronchus(renderer) {
  const S = base(62, .03, 60), { scene } = S; scene.background = C('#040202'); scene.fog = new THREE.FogExp2('#0a0403', .085); scene.environment = environment(renderer, { fill: '#1a0e0c', kp: 2, rp: 1, tp: 2, wp: 2 }); scene.environmentIntensity = .35
  const u = S.u = { uTar: { value: 0 }, uFlow: { value: 0 }, uHead: { value: 0 } }
  // 主干 + 隆突处一分为二
  const trunk = new THREE.CatmullRomCurve3([V(0, 0, 4), V(0, 0, 0), V(.25, .1, -5), V(-.35, -.25, -11), V(.15, -.1, -17), V(0, 0, -22)])
  const arm = (s) => new THREE.CatmullRomCurve3([V(0, 0, -20), V(s * .35, -.05, -22.2), V(s * 1.5, -.3, -25), V(s * 3.4, -.8, -29), V(s * 5.6, -1.6, -34)])
  S.curve = trunk; S.left = arm(-1)
  const mat = (cut) => tissue({ key: 'bronchus' + cut, opts: { side: THREE.BackSide }, uniforms: u, fhead: 'uniform float uTar, uHead;',
    vhead: 'attribute vec3 cen; varying float vZ;', vert: `vZ = position.z; { vec3 d = normalize(position-cen); float ring = pow(.5+.5*cos(position.z*5.2),3.); float fold = pow(abs(sin(atan(d.y,d.x)*5.+position.z*.35+vn(position*.7)*3.)),1.6); P -= d*(ring*.07+fold*.055+(vn(position*2.6)-.5)*.10); }`,
    surf: /* glsl */`float px = length(fwidth(vP)); tc = vec3(.74,.33,.28)*(.78+.42*fbm(vP*2.2)); vec3 v = vor(vP*vec3(14.,14.,14.)); tc *= .9+.18*smoothstep(0.,.3,v.y);
      vec3 w = vP*2.1+(vn3(vP*1.5)-.5)*2.; float a = abs(vn(w)-.5), b = abs(vn(w*2.7+4.)-.5); tc = mix(tc,vec3(.42,.03,.035),(1.-smoothstep(0.,.035,a))*.75+(1.-smoothstep(0.,.05,b))*.35);
      float ring = pow(.5+.5*cos(vP.z*5.2),3.); tc = mix(tc,vec3(.88,.60,.52),ring*.38);
      float blot = fbm(vP*1.3+5.)*.6+vn(vP*6.)*.25+vn(vP*17.)*.15, th = 1.-uTar*.72; float t = smoothstep(th-.03,th+.10,blot); tc = mix(tc,mix(vec3(.16,.075,.03),vec3(.025,.014,.010),smoothstep(.0,.16,blot-th)),t*.94);
      tH = fbm(vP*9.)*.014+vn(vP*34.)*.0035*(1.-smoothstep(.2,.6,px*34.))+t*.012*vn(vP*22.); tR=.40; tW=1.; tWR=mix(.13,.24,t); tS=mix(vec3(.50,.13,.09),vec3(.02),t);` })
  const tube = (curve, seg, r0, r1) => { const g = new THREE.TubeGeometry(curve, seg, 1, 110, false), c = new Float32Array(g.attributes.position.count * 3), p = new THREE.Vector3(), pa = g.attributes.position
    for (let i = 0, k = 0; i <= seg; i++) { curve.getPointAt(i / seg, p); const r = r0 + (r1 - r0) * (i / seg); for (let j = 0; j <= 110; j++, k++) { c.set([p.x, p.y, p.z], k * 3); pa.setXYZ(k, p.x + (pa.getX(k) - p.x) * r, p.y + (pa.getY(k) - p.y) * r, p.z + (pa.getZ(k) - p.z) * r) } }
    g.setAttribute('cen', new THREE.BufferAttribute(c, 3)); const m = new THREE.Mesh(g, mat(0)); m.frustumCulled = false; scene.add(m); return m }
  tube(trunk, 300, 1, 1.25); tube(arm(-1), 140, .92, .62); tube(arm(1), 140, .92, .62)
  // 内镜头灯
  const lamp = S.lamp = new THREE.PointLight('#ffe8d4', 9, 30, 1.7), lamp2 = new THREE.PointLight('#ff9c78', 5, 14, 1.8); scene.add(lamp, lamp2)
  // 烟：沿管腔推进，前锋翻卷
  S.smoke = smoke(scene, 420, `float t = fract(s.x+uTime*.055*(.8+.4*s.y)); float zz = mix(uCam+1.,uCam-15.,t); float r = sqrt(s.y)*.72, th = s.z*6.28+uTime*.25+zz*.35; o = vec3(cos(th)*r,sin(th)*r,zz); o.xy += vec3(sin(zz*.42)*.2,cos(zz*.37)*.12,0.).xy; float behind = smoothstep(uHead-1.2,uHead+1.6,zz); k = behind*smoothstep(0.,.08,t)*smoothstep(1.,.85,t); z = .75+s.w*.9;`,
    { size: 1.05, alpha: .20, lit: '#f1ebe2', dark: '#4a413a', decl: 'uniform float uHead, uCam;', uniforms: { uHead: u.uHead, uCam: { value: 0 } } })
  S.smoke.userData.u.uLr.value = 5
  // 焦油液滴：迎面飞来
  S.tar = dust(scene, 1, [1, 1, 1], .01, '#000')
  S.pose = (z, look = 5) => { // z：沿主干行进的位置
    const t = THREE.MathUtils.clamp((4 - z) / 26, 0, .985), p = trunk.getPointAt(t), q = trunk.getPointAt(Math.min(1, t + look / 26)); S.camera.position.copy(p); S.camera.lookAt(q); lamp.position.copy(p).add(V(.25, .35, .1)); lamp2.position.copy(p).add(V(-.3, -.2, -5)); S.smoke.userData.u.uCam.value = p.z; S.smoke.userData.u.uL.value.copy(lamp.position) }
  S.aperture = 0; Object.assign(S.look, { exposure: 1.15, vignette: .8, bloom: .10 }); return S
}

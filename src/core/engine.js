// 渲染管线：场景 A/B → MSAA HDR → 景深 → 合成（下潜转场 / 左右对比）→ 辉光 → 调色
import * as THREE from 'three'
import { G, noiseTexture } from './glsl.js'

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }'
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false
const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
const pass = (fragmentShader, uniforms, defines) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false })
const tx = () => ({ value: null }), fl = (v = 0) => ({ value: v })

// 柔光箱环境：给湿润表面成形的高光。tone 决定这一场的冷暖
export function environment(renderer, { fill = '#20242a', key = '#fff1df', kp = 9, rim = '#9dbdff', rp = 6, top = '#ffffff', tp = 4, warm = '#ffb48a', wp = 3 } = {}) {
  const s = new THREE.Scene()
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ color: fill, side: THREE.BackSide })))
  const box = (c, p, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(p), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m) }
  box(key, kp, 3, 5.5, -5, 3.5, 5); box(rim, rp, 1.8, 7, 5.5, 1.5, -5.5); box(top, tp, 6, 2.2, 0, 8, 0); box(warm, wp, 1.6, 6, -6, 0, -5); box(key, kp * .25, 2, 5, 6.5, 1, 3.5)
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, .025).texture; pm.dispose(); return t
}

export class Engine {
  constructor(canvas, quality = 1) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false })
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(0, 1); r.info.autoReset = false
    G.uNoise.value = noiseTexture(); this.quality = quality; this.time = 0
    const mk = () => { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality > .6 ? 4 : 2 }); t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); return t }
    const hp = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })
    this.A = mk(); this.B = mk(); this.fa = hp(); this.fb = hp(); this.mix = hp(); this.mips = Array.from({ length: 6 }, hp); this.ups = Array.from({ length: 5 }, hp)
    this.dof = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tC, tD; uniform vec2 uRes; uniform float uNear, uFar, uFocus, uAp, uMax;
      float lin(float d){ return uNear*uFar/(uFar-d*(uFar-uNear)); }
      float coc(float z){ return clamp((1./uFocus-1./z)*uAp, -1., 1.)*uMax; }
      void main(){ float z0 = lin(texture2D(tD,vUv).r), c0 = abs(coc(z0)); vec4 s0 = texture2D(tC,vUv); vec3 col = s0.rgb; float tot = 1., r = RS;
        for(float a=0.; a<TAPS; a+=1.){ float th = a*2.39996; vec2 uv = vUv + vec2(cos(th),sin(th))*r/uRes; float z = lin(texture2D(tD,uv).r), c = abs(coc(z));
          if(z>z0) c = clamp(c,0.,c0*2.); vec3 s = min(texture2D(tC,uv).rgb,vec3(24.)); float m = smoothstep(r-.5,r+.5,c); col += mix(col/tot,s,m); tot += 1.; r += RS/r; if(r>uMax) break; }
        gl_FragColor = vec4(col/tot,1.); }`, { tC: tx(), tD: tx(), uRes: { value: new THREE.Vector2() }, uNear: fl(), uFar: fl(), uFocus: fl(1), uAp: fl(), uMax: fl(12) }, quality > .6 ? { TAPS: '90.', RS: '1.5' } : { TAPS: '36.', RS: '2.2' })
    // 转场：A 向镜头冲来并径向拉丝，B 从中心展开。对比：竖直分界线
    this.comp = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tA, tB; uniform float uT, uWipe, uDive, uAspect; uniform vec2 uC;
      vec3 zoom(sampler2D t, vec2 uv, float s, float bl){ vec3 c = vec3(0.); for(int i=0;i<12;i++){ float k = s*(1.-bl*float(i)/12.); c += texture2D(t,uC+(uv-uC)*k).rgb; } return c/12.; }
      void main(){ vec3 c;
        if(uWipe>=0.){ c = vUv.x<uWipe ? texture2D(tA,vUv).rgb : texture2D(tB,vUv).rgb; }
        else if(uT<=0.) c = texture2D(tA,vUv).rgb;
        else { float e = uT*uT*(3.-2.*uT); vec2 d = (vUv-uC)*vec2(uAspect,1.); float r = length(d);
          vec3 a = zoom(tA,vUv,mix(1.,mix(.92,.16,uDive),e*e),.35*e*uDive), b = zoom(tB,vUv,mix(mix(1.06,1.9,uDive),1.,1.-(1.-e)*(1.-e)),.30*(1.-e)*uDive);
          float m = smoothstep(0.,1.,uT*2.1-r*.85*uDive-.35*(1.-uDive)*.5); c = mix(a,b,m); }
        gl_FragColor = vec4(max(c,0.),1.); }`, { tA: tx(), tB: tx(), uT: fl(), uWipe: fl(-1), uDive: fl(1), uAspect: fl(1), uC: { value: new THREE.Vector2(.5, .5) } })
    this.down = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float uFirst;
      vec3 S(float x,float y){ vec3 c = min(texture2D(t,vUv+vec2(x,y)*px).rgb,vec3(40.)); if(uFirst>.5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(.55,1.9,l); c /= 1.+l*.08; } return c; }
      void main(){ vec3 c = S(0.,0.)*.125+(S(-2.,2.)+S(2.,2.)+S(-2.,-2.)+S(2.,-2.))*.03125+(S(0.,2.)+S(-2.,0.)+S(2.,0.)+S(0.,-2.))*.0625+(S(-1.,1.)+S(1.,1.)+S(-1.,-1.)+S(1.,-1.))*.125; gl_FragColor = vec4(c,1.); }`, { t: tx(), px: { value: new THREE.Vector2() }, uFirst: fl() })
    this.up = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t, tb; uniform vec2 px; uniform float k;
      vec3 S(float x,float y){ return texture2D(t,vUv+vec2(x,y)*px).rgb; }
      void main(){ vec3 c = (S(-1.,1.)+S(1.,1.)+S(-1.,-1.)+S(1.,-1.)+2.*(S(0.,1.)+S(-1.,0.)+S(1.,0.)+S(0.,-1.))+4.*S(0.,0.))/16.; gl_FragColor = vec4(texture2D(tb,vUv).rgb+c*k,1.); }`, { t: tx(), tb: tx(), px: { value: new THREE.Vector2() }, k: fl(1) })
    this.final = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tC, tB; uniform float uBloom, uExp, uVig, uT, uAspect, uCA, uGrain, uFade, uSat; uniform vec3 uLift, uGain; uniform vec2 uC;
      vec3 aces(vec3 v){ v = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v; v = (v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 d = vUv-.5; float r2 = dot(d*vec2(uAspect,1.)/max(1.,uAspect*.75),d*vec2(uAspect,1.)/max(1.,uAspect*.75)); vec2 o = d*r2*uCA;
        vec3 c = vec3(texture2D(tC,vUv+o).r,texture2D(tC,vUv).g,texture2D(tC,vUv-o).b); c += texture2D(tB,vUv).rgb*uBloom;
        c *= uExp*uGain; c *= mix(1.,1.-smoothstep(.08,.95,r2*1.6),uVig); c = aces(c*.62);
        float l = dot(c,vec3(.2126,.7152,.0722)); c = mix(vec3(l),c,uSat); c += uLift*(1.-l)*(1.-l);
        c = mix(c*12.92,1.055*pow(max(c,0.),vec3(.41666))-.055,step(.0031308,c));
        c += (h(gl_FragCoord.xy+fract(uT)*61.)-.5)*uGrain*(1.-l*.6); gl_FragColor = vec4(c*uFade,1.); }`,
      { tC: tx(), tB: tx(), uBloom: fl(.5), uExp: fl(1), uVig: fl(.55), uT: fl(), uAspect: fl(1), uCA: fl(.012), uGrain: fl(.028), uFade: fl(1), uSat: fl(1.05), uLift: { value: new THREE.Vector3(.004, .006, .01) }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uC: { value: new THREE.Vector2() } })
    this.shift = { x: 0, y: 0 }
    this.resize()
  }

  setQuality(ratio) { this.maxRatio = ratio; this.resize() }

  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, this.maxRatio || (this.quality > .6 ? 1.75 : 1.25)); this.r.setPixelRatio(pr); this.r.setSize(w, h, false)
    const W = this.W = Math.floor(w * pr), H = this.H = Math.floor(h * pr); this.aspect = w / h
    for (const t of [this.A, this.B, this.fa, this.fb, this.mix]) t.setSize(W, H)
    let x = W >> 1, y = H >> 1; this.mips.forEach((m, i) => { m.setSize(Math.max(2, x), Math.max(2, y)); if (this.ups[i]) this.ups[i].setSize(Math.max(2, x), Math.max(2, y)); x >>= 1; y >>= 1 })
    G.uPx.value.set(W, H); this.comp.uniforms.uAspect.value = this.final.uniforms.uAspect.value = this.aspect
  }

  blit(mat, target) { quad.material = mat; this.r.setRenderTarget(target); this.r.render(qs, qc) }

  // set: { scene, camera, focus, aperture, bg }
  draw(set, rt, out) {
    const { r } = this, cam = set.camera; cam.aspect = this.aspect
    // 界面占掉的地方不算画面：把视中心移到可视区正中
    if (this.shift.x || this.shift.y) cam.setViewOffset(innerWidth, innerHeight, -this.shift.x, -this.shift.y, innerWidth, innerHeight); else cam.clearViewOffset()
    cam.updateProjectionMatrix(); r.setRenderTarget(rt); r.clear(); r.render(set.scene, cam)
    if (!set.aperture) return rt.texture
    const u = this.dof.uniforms; u.tC.value = rt.texture; u.tD.value = rt.depthTexture; u.uRes.value.set(this.W, this.H); u.uNear.value = cam.near; u.uFar.value = cam.far
    u.uFocus.value = set.focus; u.uAp.value = set.aperture; u.uMax.value = this.H * .017; this.blit(this.dof, out); return out.texture
  }

  // a 必有；b 可选。t 为转场进度，wipe ≥ 0 时改为左右对比
  frame(a, b, { t = 0, wipe = -1, dive = 1, fade = 1, setup } = {}) {
    const { r } = this; r.info.reset(); G.uTime.value = this.time; const c = this.comp.uniforms, f = this.final.uniforms
    setup?.(0); c.tA.value = this.draw(a, this.A, this.fa)
    if (b) { setup?.(1); c.tB.value = this.draw(b, this.B, this.fb) }
    c.uT.value = b ? t : 0; c.uWipe.value = b ? wipe : -1; c.uDive.value = dive; this.blit(this.comp, this.mix)
    let src = this.mix, d = this.down.uniforms
    this.mips.forEach((m, i) => { d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i === 0 ? 1 : 0; this.blit(this.down, m); src = m })
    const u = this.up.uniforms
    for (let i = 4; i >= 0; i--) { u.t.value = src.texture; u.tb.value = this.mips[i].texture; u.px.value.set(1 / src.width, 1 / src.height); u.k.value = .85; this.blit(this.up, this.ups[i]); src = this.ups[i] }
    const L = (k, dflt) => { const x = a.look?.[k] ?? dflt, y = b ? b.look?.[k] ?? dflt : x, e = b && wipe < 0 ? t : 0; return x + (y - x) * e }
    f.tC.value = this.mix.texture; f.tB.value = src.texture; f.uExp.value = L('exposure', 1); f.uBloom.value = L('bloom', .14); f.uVig.value = L('vignette', .6); f.uSat.value = L('sat', 1.06); f.uT.value = this.time; f.uFade.value = fade
    this.blit(this.final, null)
  }
}

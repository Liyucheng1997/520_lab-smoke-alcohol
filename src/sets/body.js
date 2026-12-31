// 人体：真实解剖（Z-Anatomy）。小到一支细支气管，大到全身动脉，都由同一组全局量驱动
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { tissue, raw, NOISE } from '../core/glsl.js'
import { environment } from '../core/engine.js'
import { base, backdrop, sun, C, V, rand, clamp } from '../core/util.js'

const LIVING = /* glsl */`
uniform float uBeat, uAtria, uBreath; uniform vec3 uHeart, uApex, uAtriaC;
float s1(float a, float b, float x){ float t = clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
vec3 living(vec3 p){ vec3 q = p;
  float chest = s1(1.02,1.24,p.y)*(1.-s1(1.36,1.50,p.y))*(1.-s1(.15,.20,abs(p.x))), front = s1(-.06,.11,p.z);
  q.z += uBreath*.009*chest*front; q.y += uBreath*.006*chest*front; q.x += uBreath*.006*chest*clamp(p.x/.12,-1.,1.);
  float dia = s1(.98,1.13,p.y)*(1.-s1(1.16,1.24,p.y))*(1.-s1(.12,.17,abs(p.x))); q.y -= uBreath*.010*dia*(1.-front*.5);
  vec3 ax = uApex-uHeart; float L = length(ax); ax /= L; vec3 r = p-uHeart; float h = dot(r,ax), w = exp(-dot(r,r)/(.052*.052));
  q -= (r-ax*h)*uBeat*.17*w; q -= ax*(h+.25*L)*uBeat*.09*w; vec3 ra = p-uAtriaC; q -= ra*uAtria*.10*exp(-dot(ra,ra)/(.030*.030)); return q; }`

const ATTR = 'attribute vec4 _aux; attribute vec2 _rs; varying vec4 vA; varying vec2 vR;\n' + LIVING
const SET = 'vA = _aux; vR = vec2(_rs.x*2.5, floor(_rs.y*255.+.5));'
const FH = 'varying vec4 vA; varying vec2 vR; uniform float uShow;\n' + /* glsl */`
float lod(float px, float f){ return 1.-smoothstep(.16,.55,px*f); }
float capil(vec3 p, float f, float px){ vec3 w = p*f+(vn3(p*f*.6)-.5)*2.2; float a = abs(vn(w)-.5), b = abs(vn(w*2.3+4.)-.5); return (1.-smoothstep(.0,.035,a))*.9*lod(px,f*2.)+(1.-smoothstep(.0,.05,b))*.45*lod(px,f*5.); }`
const HEAD = `if(uShow<.999 && ign(gl_FragCoord.xy+floor(mod(uTime*48.,64.))*5.588)>=uShow) discard; float px = length(fwidth(vP)), crev = vA.w; tAO = mix(.16,1.,pow(vA.y,.7))*mix(.5,1.,crev);\n`

// 各组织的表面。每段只编译进自己的程序
const SURF = {
  bone: `tc = vec3(.80,.72,.58)*mix(.75,1.05,fbm(vP*38.)); tc = mix(tc*vec3(.5,.36,.25),tc,smoothstep(0.,.9,crev)); tH = vn(vP*620.)*lod(px,620.)*.0001; tR=.55; tW=.1; tS=vec3(.2,.1,.05);`,
  lungs: /* glsl */`
    vec3 v = vor(vP*115.); float edge = 1.-smoothstep(.02,.16,v.y), w = vn(vP*480.), blot = fbm(vP*22.+3.), ind = v.z;
    tc = vec3(.80,.47,.44)*(.84+.30*fbm(vP*36.)); tc = mix(tc,vec3(.42,.20,.21),edge*.38*lod(px,115.));
    // 焦油：先沿小叶间隔沉积，再成片发黑
    float e2 = 1.-smoothstep(0.,.42,v.y), spot = smoothstep(.40,.0,v.x)*step(.45,ind), th = 1.-uTar*1.18, seep = smoothstep(th-.10,th+.34,blot*.62+e2*.20+ind*.09+(1.-crev)*.12+(w-.5)*.10);
    float soot = clamp(seep*.93+e2*e2*uTar*.50*lod(px,115.)*(.35+blot)+spot*uTar*.28,0.,1.)*smoothstep(0.,.1,uTar);
    tc = mix(tc,mix(vec3(.105,.075,.066),vec3(.026,.020,.020),smoothstep(.3,.9,blot+ind*.3)),soot*.96); tc = mix(tc,tc*vec3(.74,.60,.50),uTar*.75*(1.-soot));
    // 肺气肿：小叶融合成大泡，泡壁薄而发亮
    vec3 b = vor(vP*31.+7.); float up = smoothstep(1.18,1.36,vP.y), bul = uEmph*smoothstep(.62,.40,b.x)*step(.70-.5*uEmph*(.4+.6*up),b.z);
    tc = mix(tc,tc*.55+vec3(.18,.14,.12),bul*.6); tH = (-edge*.00016+w*.00006*lod(px,480.))+bul*.0016*sqrt(max(0.,1.-b.x*b.x*2.6));
    // 肿块
    float dm = length((vP-vec3(.066,1.352,.062))/vec3(1.,1.15,.9)), rn = (fbm(vP*70.)-.5)*.016, tm = uTumor*smoothstep(.030*uTumor+rn,.018*uTumor+rn,dm);
    tc = mix(tc,vec3(.62,.50,.40)*(.7+.6*fbm(vP*120.)),tm); tc = mix(tc,vec3(.40,.05,.05),capil(vP,210.,px)*tm*.8); tH += tm*(.004+fbm(vP*150.)*.0022);
    tR = mix(.42,.62,soot); tW = mix(.75,.42,soot); tWR=.22; tS = mix(vec3(.46,.18,.15),vec3(.03,.02,.02),soot); tc *= mix(vec3(.5,.34,.36),vec3(1.),crev);`,
  airway: /* glsl */`
    float sid = vR.y; tc = sid==2. ? vec3(.62,.24,.22) : sid==1. ? vec3(.66,.30,.28) : sid==3. ? vec3(.72,.74,.72) : vec3(.80,.66,.58); tc *= .85+.26*fbm(vP*95.); tc = mix(tc,vec3(.42,.04,.05),capil(vP,170.,px)*.35);
    float ring = sid==0. ? smoothstep(.3,.7,sin(vP.y*1450.)*.5+.5)*smoothstep(1.345,1.36,vP.y) : 0.; tc = mix(tc,vec3(.86,.82,.76),ring*.5); tH = ring*.0006+fbm(vP*420.)*lod(px,420.)*.00012; tR=.34; tW=.9; tWR=.17; tS=vec3(.3,.12,.09);
    float f = smoothstep(uFront,uFront-.03,vR.x)*uSmoke; float n = fbm(vec3(vP*90.)-vec3(0.,uTime*1.2,0.)); tc = mix(tc,vec3(.30,.28,.26),f*.55); tG = uSmokeC*f*(.06+.34*n*n); tc = mix(tc,vec3(.07,.045,.03),uTarT*smoothstep(.35,.7,fbm(vP*60.)));`,
  bronchi: /* glsl */`
    float thick = vA.x; tc = mix(vec3(.88,.55,.50),vec3(.86,.70,.62),smoothstep(0.,.35,thick))*(.86+.2*fbm(vP*200.)); tR=.42; tW=.7; tWR=.25; tS=vec3(.45,.16,.12); tAO = 1.;
    float f = smoothstep(uFront,uFront-.05,vR.x)*uSmoke, n = fbm(vec3(vP*110.)-vec3(0.,-uTime*.9,uTime*.5)), lead = exp(-pow((vR.x-uFront+.01)/.016,2.))*uSmoke;
    tc = mix(tc,vec3(.36,.33,.30),f*.7); tG = uSmokeC*(f*(.05+.42*n*n)+lead*.55); tc = mix(tc,vec3(.055,.036,.026),uTarT*smoothstep(.15,.62,fbm(vP*75.)+thick*.15)); tG *= 1.-uTarT*.5;`,
  heart: /* glsl */`
    float sid = vR.y; bool ves = sid>1.5; float fatN = fbm(vP*85.);
    tc = sid==2. ? vec3(.62,.06,.05) : sid==3. ? vec3(.16,.14,.34) : vec3(.46,.105,.085); tc *= .82+.36*vn(vP*170.); float fat = ves ? 0. : smoothstep(.50-.25*uFatH,.92-.2*uFatH,fatN*.45+vn(vP*520.)*.16+(1.-crev)*.85); tc = mix(tc,vec3(.80,.56,.24)*(.8+.4*vn(vP*520.)),fat*.85);
    tc = mix(tc,vec3(.30,.02,.03),capil(vP,130.,px)*.45*(1.-fat)); tH = vn(vP*420.)*lod(px,420.)*.00015+fat*.0004*vn(vP*420.); tR=.46; tW=.8; tWR=.2; tS=vec3(.30,.05,.035);
    if(sid==2.){ float pl = uPlaque*smoothstep(.42,.62,vn(vP*95.+2.)); tc = mix(tc,vec3(.86,.70,.36),pl*.9); tG = uBloodC*uBloodG*(.25+.75*smoothstep(.5,.8,vn(vec3(vP.xy*160.,vP.y*120.+uTime*3.)))); }
    else tG = vec3(.5,.03,.01)*uBeat*uGlowH*pow(1.-NV,1.5);`,
  vessel: /* glsl */`
    float sid = vR.y, run = vR.x; bool art = ART; if(!art&&sid<.5&&ign(gl_FragCoord.xy+7.)>=uSysV) discard; if(uChest>.5&&vP.z>.045&&abs(vP.x)<.17&&vP.y<1.42) discard; tc = art ? vec3(.62,.055,.05) : sid==1. ? vec3(.30,.13,.34) : vec3(.15,.15,.36); tc *= .85+.22*fbm(vP*110.); tR=.36; tW=.8; tWR=.2; tS=tc*.5; tAO = max(tAO,.55);
    float x = fract((uTime-run/2.2)*uRate), pw = exp(-x*6.)*smoothstep(0.,.05,x); if(art) tG = vec3(1.,.06,.03)*pw*.35;
    // 载着烟碱/酒精的那一股血
    float f = smoothstep(uFrontV,uFrontV-.05,run)*uBloodG*(sid==1. ? uPortal : 1.), dir = art ? -1. : 1.;
    float n = vn(vec3(run*150.+dir*uTime*9.,vP.x*220.,vP.z*220.)), sp = smoothstep(.62,.92,n), lead = exp(-pow((run-uFrontV)/.02,2.))*uBloodG*uLead;
    tc *= 1.-.65*clamp(f*(.3+sp)+lead,0.,1.); tG *= 1.-.7*f; tG += uBloodC*(f*(.08+1.0*sp)+lead*1.0);`,
  pulm: /* glsl */`
    bool ven = vR.y>.5; tc = ven ? vec3(.60,.07,.06) : vec3(.20,.17,.40); tc *= .85+.22*fbm(vP*110.); tR=.36; tW=.8; tS=tc*.5; tAO=max(tAO,.5);
    float n = vn(vec3(vP*200.+(ven?1.:-1.)*vec3(0.,uTime*7.,uTime*4.))); tG = uBloodC*uPulmG*(ven?1.:.0)*(.08+1.3*smoothstep(.6,.9,n));`,
  brain: /* glsl */`
    int sid = int(vR.y+.5); tc = sid==2 ? vec3(.70,.50,.45) : sid==3 ? vec3(.74,.60,.50) : sid==4 ? vec3(.62,.42,.40) : sid==5 ? vec3(.84,.78,.70) : vec3(.78,.58,.53);
    tc *= .86+.24*fbm(vP*140.); float sul = smoothstep(.05,.9,crev-uAtro*.35); tc = mix(tc*vec3(.50,.25,.24),tc,sul); tc = mix(tc,vec3(.40,.03,.04),clamp(capil(vP,150.,px)*.62+capil(vP+3.,420.,px)*.3,0.,1.)*(1.-uAtro*.4));
    tc = mix(tc,vec3(dot(tc,vec3(.33)))*vec3(1.02,.96,.86)*.92,uAtro*.55); tH = fbm(vP*260.)*lod(px,260.)*.00025; tR=.36; tW=.9; tWR=.16; tS=vec3(.36,.12,.09)*(1.-uAtro*.5);
    // 区域被抑制 / 点亮
    float dimv = sid==1 ? uDimR.x : sid==2 ? uDimR.y : sid==3 ? uDimR.z : uDimR.w; float g = dot(tc,vec3(.3,.55,.15)); tc = mix(tc,vec3(.30,.36,.46)*g*.75,dimv*.85); tS *= 1.-dimv;
    float d = length(vP-uSpot.xyz); tG = uSpotC*uSpot.w*(exp(-d*d/(.013*.013))*1.3+exp(-d*d/(.04*.04))*.18);
    float cor = smoothstep(.60,.75,vn(vP*70.+vec3(0.,0.,uTime*.8)))*smoothstep(.5,.7,vn(vP*30.-uTime*.5)); tG += uBrainC*uBrainG*(.03+cor*.8)*(sid==1?1.5:1.)*(1.-dimv);`,
  gut: /* glsl */`
    float sid = vR.y, f = vR.x/2.5; tc = sid==0. ? vec3(.72,.40,.36) : sid==1. ? vec3(.76,.44,.40) : sid==5. ? vec3(.80,.62,.42) : sid==6. ? vec3(.30,.42,.20) : vec3(.74,.46,.42);
    tc *= .86+.24*fbm(vP*75.); tc = mix(tc*vec3(.62,.36,.34),tc,smoothstep(0.,.9,crev)); tc = mix(tc,vec3(.44,.045,.05),clamp(capil(vP,95.,px)*.6+capil(vP+5.,300.,px)*.35,0.,1.)); tH = fbm(vP*210.)*lod(px,210.)*.00035; tR=.36; tW=.95; tWR=.16; tS=vec3(.42,.13,.10);
    float in_ = sid<2.5 ? smoothstep(uFood+.02,uFood-.02,f)*smoothstep(uFoodB-.05,uFoodB+.03,f) : sid==3. ? uJej : 0.; float n = fbm(vP*70.+vec3(0.,uTime*.6,0.)); tG = uFoodC*in_*(.10+.75*n*n+.25*pow(1.-NV,2.));`,
  liver: /* glsl */`
    vec3 v = vor(vP*mix(620.,150.,uCirr)); float l = lod(px,mix(620.,150.,uCirr)); vec3 nod = vor(vP*(78.)+(vn3(vP*34.)-.5)*1.5);
    tc = vec3(.40,.105,.075)*(.80+.36*fbm(vP*52.)); tc *= mix(1.,.88+.24*smoothstep(0.,.35,v.y),l*.7);
    tc = mix(tc,vec3(.74,.43,.17)*(.85+.3*fbm(vP*60.)),uFat*(1.-uCirr*.6)*(.62+.38*smoothstep(.35,.6,fbm(vP*44.+2.))));
    // 肝硬化：再生结节之间是灰白的纤维间隔
    float sep = 1.-smoothstep(.03,.22,nod.y); vec3 cn = mix(vec3(.46,.20,.095),vec3(.30,.155,.060),nod.z)*(.62+.7*fbm(vP*120.)); cn = mix(cn,vec3(.42,.075,.05),smoothstep(.55,.8,vn(vP*42.+9.))*.45); cn = mix(cn,vec3(.50,.36,.27),sep*.70); tc = mix(tc,cn,uCirr);
    tH = -(1.-smoothstep(0.,.3,v.y))*l*.00002+fbm(vP*90.)*lod(px,90.)*.00016+uCirr*.0030*sqrt(max(0.,1.-nod.x*nod.x*1.8));
    float dm = length((vP-vec3(.026,1.192,.074))/vec3(1.2,1.,1.)), rn=(fbm(vP*70.)-.5)*.016, tm = uTumor*smoothstep(.032*uTumor+rn,.022*uTumor+rn,dm); tc = mix(tc,vec3(.80,.70,.52)*(.7+.5*fbm(vP*140.)),tm); tc = mix(tc,vec3(.40,.05,.05),capil(vP,190.,px)*tm); tH += tm*(.005+fbm(vP*150.)*.002);
    tR=mix(.30,.46,uCirr); tW=mix(1.,.7,uCirr); tWR=.12; tS=mix(vec3(.24,.06,.04),vec3(.30,.18,.06),max(uFat,uCirr)*.8); tG = uFoodC*uLivG*(.02+.5*pow(fbm(vP*60.+vec3(uTime*.3)),3.)); tc *= mix(vec3(.45,.32,.32),vec3(1.),crev);`,
  portal: /* glsl */`tc = vec3(.36,.12,.30)*(.85+.2*fbm(vP*200.)); tR=.4; tW=.7; tS=vec3(.2,.05,.14); tAO=1.; float f = smoothstep(uFrontP,uFrontP-.02,vR.x), n = vn(vec3(vR.x*260.-uTime*7.,vP.x*260.,vP.z*260.)); tG = uFoodC*(f*(.14+1.2*smoothstep(.55,.9,n))+exp(-pow((vR.x-uFrontP)/.006,2.))*step(.002,uFrontP)*1.6); tG = mix(tG,uTox*dot(tG,vec3(.4)),uToxK*smoothstep(.02,.10,vR.x));`,
  kidneys: `tc = vec3(.42,.12,.09)*(.8+.35*fbm(vP*60.)); tR=.32; tW=1.; tWR=.12; tS=vec3(.2,.05,.03);`,
}
// 器官形变（病变 / 呼吸）
const DEF = {
  lungs: `{ vec3 b = vor(P*31.+7.); float up = smoothstep(1.18,1.36,P.y); float bul = uEmph*smoothstep(.62,.40,b.x)*step(.70-.5*uEmph*(.4+.6*up),b.z); P += normal*(bul*.0046+uEmph*.0022); float dm = length((P-vec3(.066,1.352,.062))/vec3(1.,1.15,.9)); P += normal*uTumor*.010*smoothstep(.032,.006,dm); }`,
  liver: `{ vec3 nod = vor(P*78.+(vn3(P*34.)-.5)*1.5); P += normal*(uFat*.0045+uCirr*(.0042*sqrt(max(0.,1.-nod.x*nod.x*1.8))-.0062)); float dm = length((P-vec3(.026,1.192,.074))/vec3(1.2,1.,1.)); P += normal*uTumor*.012*smoothstep(.036,.006,dm); }`,
  brain: `{ float c = 1.-_aux.w; P -= normal*uAtro*(.0009+.0034*smoothstep(.10,.75,c)); }`,
}

export async function makeBody(renderer, onProgress) {
  const url = import.meta.env.BASE_URL + 'models/'
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const [gltf, meta, bin] = await Promise.all([
    new Promise((ok, no) => loader.load(url + 'body.glb', ok, (e) => onProgress?.(e.loaded / 8300000), no)),
    fetch(url + 'meta.json').then((r) => r.json()), fetch(url + 'paths.bin').then((r) => r.arrayBuffer())])
  const S = base(28, .02, 12), { scene } = S; S.meta = meta
  S.back = backdrop(scene, '#141a20', '#030406', { noise: .25 })
  scene.environment = environment(renderer, { fill: '#12161b', kp: 6, rp: 7, tp: 3 }); scene.environmentIntensity = .55
  sun(scene, '#ffe9d2', 2.3, -1.6, 2.6, 2.4); sun(scene, '#9fc4ff', 2.2, 2.2, 1.4, -2.2); sun(scene, '#ff9d78', 1.0, -2.4, .4, -1.8); S.fill = sun(scene, '#ffd9bd', .5, 0, 0, 1)

  const [hl, hh] = meta.ventricles, hc = V((hl[0] + hh[0]) / 2, (hl[1] + hh[1]) / 2, (hl[2] + hh[2]) / 2), [al, ah] = meta.atria
  const f = (v = 0) => ({ value: v }), c = (x) => ({ value: C(x) })
  const U = S.u = {
    uBeat: f(), uAtria: f(), uBreath: f(), uHeart: { value: hc }, uApex: { value: hc.clone().add(V((hh[0] - hl[0]) * .42, (hl[1] - hh[1]) * .42, (hh[2] - hl[2]) * .3)) }, uAtriaC: { value: V((al[0] + ah[0]) / 2, (al[1] + ah[1]) / 2, (al[2] + ah[2]) / 2) },
    uTar: f(), uEmph: f(), uTumor: f(), uFat: f(), uCirr: f(), uAtro: f(), uPlaque: f(), uFatH: f(), uTarT: f(), uFront: f(-1), uSmoke: f(1), uSmokeC: c('#d8dde2'), uBloodC: c('#35e8b4'), uBloodG: f(), uFrontV: f(-1), uLead: f(1), uRate: f(1.1), uPulmG: f(), uPortal: f(1),
    uDimR: { value: new THREE.Vector4() }, uSpot: { value: new THREE.Vector4(0, 1.608, -.006, 0) }, uSpotC: c('#7df0d0'), uBrainC: c('#ffd36b'), uBrainG: f(), uFood: f(-1), uFoodB: f(-1), uFoodC: c('#ffa62b'), uJej: f(), uLivG: f(), uFrontP: f(-1), uTox: c('#d4ff3a'), uToxK: f(), uGlowH: f(), uSysV: f(1), uChest: f(),
  }
  const decl = (code) => Object.keys(U).filter((k) => new RegExp('\\b' + k + '\\b').test(code)).filter((k) => !/^(uBeat|uAtria|uBreath|uHeart|uApex|uAtriaC)$/.test(k)).map((k) => { const v = U[k].value; return `uniform ${typeof v === 'number' ? 'float' : v.isColor || v.isVector3 ? 'vec3' : 'vec4'} ${k};` }).join('')
  const BU = 'uniform float uBeat;'
  const g = S.g = {}, geo = {}
  gltf.scene.updateMatrixWorld(true)
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return
    const q = o.geometry, src = q.attributes.position, p = new Float32Array(src.count * 3), v = V()
    for (let i = 0; i < src.count; i++) { v.fromBufferAttribute(src, i).applyMatrix4(o.matrixWorld); p[i * 3] = v.x; p[i * 3 + 1] = v.y; p[i * 3 + 2] = v.z }
    q.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo[o.name] = q
  })
  const code = { skeleton: 'bone', arteries: 'vessel', veins: 'vessel', pulmonary: 'pulm' }
  for (const name of Object.keys(geo)) {
    if (name === 'skin') continue
    const k = code[name] || name; let surf = SURF[k]; if (k === 'vessel') surf = surf.replace('ART', name === 'arteries' ? 'true' : 'false')
    const vert = SET + (DEF[k] || '') + 'P = living(P);', show = f(0)
    const mat = tissue({ key: name, surf: HEAD + surf, vhead: ATTR + decl(DEF[k] || ''), vert, fhead: FH + decl(surf) + (/uBeat/.test(surf) ? BU : ''), uniforms: { ...U, uShow: show } })
    const mesh = new THREE.Mesh(geo[name], mat); mesh.frustumCulled = false
    // 虚化态：只留轮廓的 X 光壳
    const gu = { uGhost: f(0), uCol: c('#8fb7d6'), uPow: f(2.4) }, gm = new THREE.Mesh(geo[name], raw({
      uniforms: { ...U, ...gu }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
      vertexShader: `varying vec3 n, v; varying float y; invariant gl_Position; ${LIVING} void main(){ vec4 m = modelViewMatrix*vec4(living(position),1.); n = normalMatrix*normal; v = -m.xyz; y = position.y; gl_Position = projectionMatrix*m; }`,
      fragmentShader: `varying vec3 n, v; varying float y; uniform float uGhost, uPow; uniform vec3 uCol; void main(){ float f = pow(clamp(1.-abs(dot(normalize(n),normalize(v))),0.,1.),uPow); gl_FragColor = vec4(uCol*f*uGhost*smoothstep(.72,1.02,y),1.); }` }))
    gm.renderOrder = 5; gm.frustumCulled = false; scene.add(mesh, gm)
    if (name === 'brain') { const z = new THREE.Mesh(geo[name], raw({ uniforms: U, colorWrite: false, transparent: true, vertexShader: `invariant gl_Position; ${LIVING} void main(){ vec4 m = modelViewMatrix*vec4(living(position),1.); gl_Position = projectionMatrix*m; }`, fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' })); z.renderOrder = 4.9; z.frustumCulled = false; scene.add(z); gm.userData.pre = z } // 虚化的脑只留最外层沟回
    g[name] = { mesh, ghost: gm, show, gu, set(s, h) { show.value = s; mesh.visible = s > .004; gu.uGhost.value = h; gm.visible = h > .004; if (gm.userData.pre) gm.userData.pre.visible = gm.visible && s < .5 } }
  }
  // 皮肤：玻璃壳，受主光塑形，腰以下没入黑暗
  const su = S.skin = { uOp: f(1), uTint: c('#a9c8dc'), uFrost: f(.05), uFlush: f(0), uWarm: c('#ff5a3c') }
  const skin = new THREE.Mesh(geo.skin, raw({
    uniforms: { ...U, ...su }, transparent: true, depthWrite: false, noise: true,
    vertexShader: `varying vec3 n, v, p, w; invariant gl_Position; ${LIVING} void main(){ p = position; w = normal; vec4 m = modelViewMatrix*vec4(living(position),1.); n = normalMatrix*normal; v = -m.xyz; gl_Position = projectionMatrix*m; }`,
    fragmentShader: /* glsl */`varying vec3 n, v, p, w; uniform float uOp, uFlush, uFrost; uniform vec3 uTint, uWarm;
      void main(){ vec3 N = normalize(n), W = normalize(w); float nv = clamp(dot(N,normalize(v)),0.,1.), f = pow(1.-nv,2.3), key = max(dot(W,normalize(vec3(-.5,.7,.6))),0.), rim = pow(max(dot(W,normalize(vec3(.7,.3,-.6))),0.),1.5);
        vec3 H = normalize(normalize(v)+normalize((viewMatrix*vec4(-.45,.6,.65,0.)).xyz)); float sp = pow(max(dot(N,H),0.),70.);
        float fl = uFlush*(.35+.65*smoothstep(.45,.7,fbm(p*26.)))*smoothstep(1.33,1.55,p.y);
        vec3 c = uTint*(f*(.16+.75*key+1.1*rim)+.012+.10*sp+uFrost*(key*key*.85+rim*.5+.12)) + uWarm*fl*(.10+.55*f); gl_FragColor = vec4(c*uOp*smoothstep(.74,1.06,p.y), clamp((f*.55+.03+uFrost*.9+fl*.18)*uOp*smoothstep(.74,1.06,p.y),0.,1.)); }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }))
  const pre = S.skinPre = new THREE.Mesh(geo.skin, raw({ uniforms: U, colorWrite: false, vertexShader: `varying float y; invariant gl_Position; ${LIVING} void main(){ y = position.y; vec4 m = modelViewMatrix*vec4(living(position),1.); gl_Position = projectionMatrix*m; }`, fragmentShader: 'varying float y; void main(){ gl_FragColor = vec4(0.); }' }))
  pre.renderOrder = 9.5; pre.frustumCulled = false; scene.add(pre); pre.material.transparent = true // 只让最外一层皮肤可见，避免鼻翼、耳廓、颈部皱褶透叠
  skin.renderOrder = 10; skin.frustumCulled = false; scene.add(skin); S.skinMesh = skin

  // ---------- 路径粒子 ----------
  const q = new Uint16Array(bin), nP = (meta.lung + meta.liver + 1) * 64, W = 64, Hh = meta.lung + meta.liver + 1, data = new Float32Array(W * Hh * 4), D = [0, 1, 2].map((i) => meta.hi[i] - meta.lo[i])
  for (let i = 0; i < nP; i++) { for (let k = 0; k < 3; k++) data[i * 4 + k] = meta.lo[k] + q[i * 3 + k] / 65535 * D[k]; data[i * 4 + 3] = 1 }
  const tex = new THREE.DataTexture(data, W, Hh, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; S.path = { data, W }
  S.pathAt = (row, t) => { const x = clamp(t) * 63, i = Math.min(62, Math.floor(x)), a = (row * W + i) * 4, u = x - i; return V(data[a] + (data[a + 4] - data[a]) * u, data[a + 1] + (data[a + 5] - data[a + 1]) * u, data[a + 2] + (data[a + 6] - data[a + 2]) * u) }
  const R = rand(3)
  // 末梢肺泡群：一口烟进去，整个肺亮起一层雾
  { const n = meta.acini, p = new Float32Array(n * 3), rr = new Float32Array(n * 2), o = nP * 3
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = meta.lo[k] + q[o + i * 3 + k] / 65535 * D[k]; rr[i * 2] = q[o + n * 3 + i] / 65535 * meta.run; rr[i * 2 + 1] = R() }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.BufferAttribute(p, 3)); ge.setAttribute('r', new THREE.BufferAttribute(rr, 2))
    const u = S.acini = { uA: f(0), uHaze: f(0), uC: c('#ff9d8c'), uH: c('#cfd6dc') }
    const m = new THREE.Points(ge, raw({ uniforms: { ...U, ...u }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 r; varying vec3 c; uniform float uA, uHaze, uFront, uSmoke, uTarT; uniform vec3 uC, uH; ${LIVING}
        void main(){ vec4 m = modelViewMatrix*vec4(living(position),1.); gl_Position = projectionMatrix*m; float s = smoothstep(uFront,uFront-.06,r.x)*uSmoke; float big = mix(.0016,.0125,s*uHaze); float q = big*uPx.y*projectionMatrix[1][1]/-m.z; gl_PointSize = clamp(q,1.,220.);
          float tw = .6+.4*sin(uTime*(1.+r.y*2.)+r.y*40.); c = mix(uC*.5*tw*uA*(1.-uTarT*.8), uH*.060*uHaze*(.5+r.y), s*step(.01,uHaze)); }`,
      fragmentShader: 'varying vec3 c; void main(){ float d = length(gl_PointCoord-.5)*2.; float a = max(0.,1.-d); gl_FragColor = vec4(c*a*a,1.); }' }))
    m.frustumCulled = false; m.renderOrder = 4; scene.add(m); S.aciniMesh = m }

  // kind: 行号范围；沿路径推进的一团粒子
  S.stream = (n, row0, rows, { size = .004, spread = .009, color = '#dfe4e8', add = true, taper = .1 } = {}) => {
    const ge = new THREE.BufferGeometry(), a = new Float32Array(n * 4), b = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[i * 4] = (row0 + Math.floor(R() * rows) + .5) / Hh; a[i * 4 + 1] = R(); a[i * 4 + 2] = R(); a[i * 4 + 3] = R(); const th = R() * 6.283, z = R() * 2 - 1, r = Math.cbrt(R()), s = Math.sqrt(1 - z * z); b[i * 3] = Math.cos(th) * s * r; b[i * 3 + 1] = z * r; b[i * 3 + 2] = Math.sin(th) * s * r }
    ge.setAttribute('position', new THREE.BufferAttribute(b, 3)); ge.setAttribute('a', new THREE.BufferAttribute(a, 4))
    const u = { tP: { value: tex }, uHead: f(-1), uTail: f(.35), uLoop: f(0), uSize: f(size), uSpread: f(spread), uTaper: f(taper), uC: c(color), uK: f(1), uMaxP: f(1), uMinP: f(0) }
    const m = new THREE.Points(ge, raw({ uniforms: { ...U, ...u }, noise: true, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 a; uniform sampler2D tP; uniform float uHead, uTail, uLoop, uSize, uSpread, uTaper, uMaxP, uMinP; varying float al; varying vec2 sd; ${LIVING}
        vec3 at(float t){ float x = clamp(t,0.,1.)*63.; float i = min(floor(x),62.); vec3 p = texelFetch(tP,ivec2(int(i),int(a.x*${Hh}.)),0).xyz, q = texelFetch(tP,ivec2(int(i)+1,int(a.x*${Hh}.)),0).xyz; return mix(p,q,x-i); }
        void main(){ float t = uLoop>0. ? fract(a.y+uTime*uLoop*(.7+.6*a.z)) : uHead-a.y*a.y*uTail; float k = smoothstep(uMinP,uMinP+.02,t)*smoothstep(uMaxP,uMaxP-.04,t)*step(0.,t);
          vec3 p = at(t) + (position+.35*sin(uTime*2.+a.z*60.+position.zxy*9.))*uSpread*mix(1.,uTaper,smoothstep(.1,.75,t)); vec4 m = modelViewMatrix*vec4(living(p),1.); gl_Position = projectionMatrix*m;
          float s = uSize*(.5+a.w)*mix(1.,mix(uTaper,1.,.35),smoothstep(.1,.8,t))*uPx.y*projectionMatrix[1][1]/-m.z*.5; gl_PointSize = k>0. ? clamp(s,1.2,260.) : 0.; al = k*min(1.,s*s*.6); sd = vec2(a.w,a.z); if(k<=0.) gl_Position = vec4(9.,9.,9.,1.); }`,
      fragmentShader: `uniform vec3 uC; uniform float uK; varying float al; varying vec2 sd; void main(){ vec2 q = gl_PointCoord-.5; float d = length(q)*2.; float a = max(0.,1.-d); a *= a; a *= .35+1.3*vn(vec3(q*4.+sd*30.,uTime*.5+sd.x*9.)); gl_FragColor = vec4(uC*a*uK*al,${add ? '1.' : 'a*uK*al'}); }` }))
    m.frustumCulled = false; m.renderOrder = 6; m.visible = false; scene.add(m); return { mesh: m, u }
  }
  S.smoke = S.stream(9000, 0, meta.lung, { size: .0085, spread: .0095, color: '#c9d0d6', taper: .12 }); S.smoke.u.uK.value = .10
  S.food = S.stream(2600, meta.lung + meta.liver, 1, { size: .0055, spread: .0075, color: '#ffa62b', taper: 1.4 }); S.food.u.uK.value = .45
  S.portal = S.stream(5200, meta.lung, meta.liver, { size: .0022, spread: .0045, color: '#ffb347', taper: .2 }); S.portal.u.uK.value = .9

  // 奖赏回路：腹侧被盖区 → 伏隔核 → 前额叶
  { const mk = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), 60, r, 8), u = S.reward = { uK: f(0), uC: c('#ffd36b') }
    const mt = raw({ uniforms: u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 q; uniform float uK; uniform vec3 uC; void main(){ float x = fract(q.x*2.-uTime*.7), p = exp(-pow((x-.5)/.10,2.)); float on = smoothstep(0.,.05,uK*1.1-q.x); gl_FragColor = vec4(uC*(.16+1.7*p)*on*min(1.,uK*4.),1.); }' })
    S.rewardMesh = new THREE.Group(); for (const s of [-1, 1]) S.rewardMesh.add(new THREE.Mesh(mk([[s * .004, 1.606, -.006], [s * .007, 1.612, .003], [s * .010, 1.619, .017], [s * .011, 1.630, .036], [s * .012, 1.646, .058], [s * .014, 1.662, .064]], .0009), mt), new THREE.Mesh(mk([[s * .010, 1.619, .017], [s * .017, 1.628, .030], [s * .026, 1.640, .046], [s * .034, 1.652, .046]], .0006), mt))
    S.rewardMesh.renderOrder = 8; S.rewardMesh.traverse((o) => { o.renderOrder = 8; o.frustumCulled = false }); scene.add(S.rewardMesh) }

  S.props = makeProps(scene, renderer)
  // 心搏波形：与 233 号项目同相位
  S.beat = (phase) => { const x = phase - Math.floor(phase), k = (c, w) => Math.exp(-Math.pow(((x - c + 1.5) % 1 - .5) / w, 2)); U.uAtria.value = k(.06, .06); U.uBeat.value = k(.22, .09) + .25 * k(.34, .08) }
  S.reset = () => {
    for (const k in g) g[k].set(0, 0); Object.assign(S.look, { exposure: 1, bloom: .14, vignette: .6, sat: 1.06 }); S.aperture = 0; scene.environmentIntensity = .55
    for (const k of ['uTar', 'uEmph', 'uTumor', 'uFat', 'uCirr', 'uAtro', 'uPlaque', 'uFatH', 'uTarT', 'uBloodG', 'uPulmG', 'uBrainG', 'uJej', 'uLivG', 'uToxK', 'uGlowH', 'uBreath']) U[k].value = 0
    U.uFront.value = U.uFrontV.value = U.uFood.value = U.uFoodB.value = U.uFrontP.value = -1; U.uChest.value = 0; U.uSysV.value = U.uSmoke.value = U.uLead.value = U.uPortal.value = 1; U.uRate.value = 1.1; U.uDimR.value.set(0, 0, 0, 0); U.uSpot.value.set(0, 1.608, -.006, 0)
    U.uBloodC.value.set('#35e8b4'); U.uSpotC.value.set('#7df0d0'); U.uBrainC.value.set('#ffd36b'); S.reward.uK.value = 0
    su.uOp.value = 1; su.uFrost.value = .05; su.uFlush.value = 0; S.acini.uA.value = S.acini.uHaze.value = 0; S.smoke.mesh.visible = S.food.mesh.visible = S.portal.mesh.visible = false; S.props.cig.visible = S.props.cup.visible = S.props.wisp.visible = false; S.smoke.u.uK.value = .10
  }
  S.sync = () => { S.aciniMesh.visible = S.acini.uA.value + S.acini.uHaze.value > .003; S.rewardMesh.visible = S.reward.uK.value > .003; S.skinMesh.visible = S.skinPre.visible = su.uOp.value > .003; const d = S.camera.position.clone().sub(S.fill.target.position); S.fill.position.copy(S.camera.position) }
  S.reset(); return S
}

// ---------- 道具：一支烟、一杯酒 ----------
function makeProps(scene) {
  const cig = new THREE.Group(), out = { cig }
  const u = out.cu = { uEmber: { value: .4 }, uAsh: { value: .012 } }
  const L = .066, body = new THREE.Mesh(new THREE.CylinderGeometry(.0039, .0039, L, 40, 60).rotateX(Math.PI / 2).translate(0, 0, L / 2), tissue({ key: 'cig', uniforms: u, fhead: 'uniform float uEmber, uAsh;', vhead: 'uniform float uAsh;',
    vert: `{ float a = smoothstep(${L}-uAsh-.001,${L}-uAsh+.002,P.z); float n = vn(P*900.)-.5; P.xy *= 1.-a*.10; P += normal*n*.0011*a; if(P.z>${L}-.0002) P.z -= .0012*vn(P*700.); }`,
    surf: `float z = vP.z, e = ${L}-uAsh; tAO=1.; if(z<.022){ float s = vn(vP*vec3(700.,700.,500.)); tc = mix(vec3(.74,.46,.20),vec3(.86,.62,.34),s); tc = mix(tc,vec3(.90,.88,.84),smoothstep(.0212,.0218,z)); tc *= smoothstep(.0205,.0202,abs(z-.0206)+.02)+.9*step(0.,z); }
      else { tc = vec3(.90,.89,.86)*(.95+.07*vn(vec3(z*4000.,1.,1.))); }
      float b = smoothstep(e-.0045,e,z+(vn(vP*600.)-.5)*.002); tc = mix(tc,vec3(.10,.06,.04),b); float as = smoothstep(e,e+.0012,z+(vn(vP*700.)-.5)*.0012); float n = fbm(vP*1100.); tc = mix(tc,mix(vec3(.14),vec3(.62,.60,.58),n),as);
      float em = exp(-pow((z-e-.0006)/.0011,2.))+as*smoothstep(.60,.25,n)*.55; tG = vec3(1.,.20,.03)*em*uEmber*(.5+1.*vn(vP*900.+uTime*.8))*7.; tR=.8; tW=0.; tS=vec3(.05);` }))
  cig.add(body); cig.position.set(0, 1.5365, .094); cig.rotation.x = .13; scene.add(cig)
  // 烟头青烟
  const n = 260, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), R = rand(5); for (let i = 0; i < n; i++) { p[i * 3] = i / n; p[i * 3 + 1] = R(); p[i * 3 + 2] = R() }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); out.wu = { uK: { value: 1 } }
  const wisp = out.wisp = new THREE.Points(g, raw({ uniforms: out.wu, vnoise: true, noise: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying float a; varying float s; void main(){ float t = fract(position.x+uTime*.16); vec3 q = vec3(0.,1.528,.158); float h = t*.30; vec3 w = vn3(vec3(h*9.-uTime*.35,uTime*.10,position.y*.35))-.5; q += vec3(w.x*(.004+h*.34),h,w.z*(.004+h*.30)+h*.05) + (vec3(position.y,0.,position.z)-.5)*(.0012+h*.05);
      vec4 m = modelViewMatrix*vec4(q,1.); gl_Position = projectionMatrix*m; gl_PointSize = (.0022+t*.030)*uPx.y*projectionMatrix[1][1]/-m.z; a = smoothstep(0.,.04,t)*pow(1.-t,1.6)*mix(1.,.16,sqrt(t)); s = position.y*40.; }`,
    fragmentShader: 'varying float a, s; uniform float uK; void main(){ vec2 q = gl_PointCoord-.5; float d = max(0.,1.-length(q)*2.); float n = vn(vec3(q*3.5+s,uTime*.4)); gl_FragColor = vec4(vec3(.62,.72,.84)*d*d*n*a*uK*.16,1.); }' })); wisp.frustumCulled = false; wisp.renderOrder = 7; scene.add(wisp)

  // 小酒盅：厚底玻璃，酒面随倾角流向唇边
  const cup = out.cup = new THREE.Group(), prof = [[0, 0], [.0125, 0], [.0145, .0012], [.0165, .010], [.0200, .034], [.0204, .0352], [.0196, .0352], [.0158, .012], [.0135, .0065], [0, .0058]].map(([x, y]) => new THREE.Vector2(x, y))
  const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), raw({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {}, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 n, v; varying vec3 w; void main(){ vec4 m = modelViewMatrix*vec4(position,1.); n = normalMatrix*normal; v = -m.xyz; w = position; gl_Position = projectionMatrix*m; }',
    fragmentShader: `varying vec3 n, v, w; void main(){ vec3 N = normalize(n), Vv = normalize(v); if(dot(N,Vv)<0.) N = -N; float f = pow(1.-dot(N,Vv),2.2); vec3 r = reflect(-Vv,N); float k = smoothstep(.55,.95,dot(r,normalize(vec3(-.6,.55,.6))))*.55 + smoothstep(.75,.98,dot(r,normalize(vec3(.8,.2,.4))))*.4 + smoothstep(.35,.0,abs(r.y-.25))*.12; gl_FragColor = vec4(vec3(.80,.90,1.)*(f*.55+.02)+k,f*.35+.04); }` }))
  const lu = out.lu = { uTilt: { value: 0 }, uFill: { value: .024 } }
  const liquid = new THREE.Mesh(new THREE.LatheGeometry([[0, .0062], [.0133, .0068], [.0157, .012], [.0193, .0345], [0, .0345]].map(([x, y]) => new THREE.Vector2(x, y)), 64, 0, Math.PI * 2), raw({ uniforms: lu, transparent: true, depthWrite: false, side: THREE.DoubleSide, noise: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 p, n, v; void main(){ p = position; vec4 m = modelViewMatrix*vec4(position,1.); n = normalMatrix*normal; v = -m.xyz; gl_Position = projectionMatrix*m; }',
    fragmentShader: `varying vec3 p, n, v; uniform float uTilt, uFill; void main(){ float lv = p.y + tan(uTilt)*-p.z - uFill; if(lv>0.) discard; vec3 N = normalize(n); float f = pow(1.-abs(dot(N,normalize(v))),2.); float line = smoothstep(.0012,0.,-lv); vec3 c = mix(vec3(.95,.34,.035),vec3(1.,.55,.14),f); gl_FragColor = vec4(c*(.42+.6*f+line*1.3+.35*pow(vn(p*160.+uTime*.6),3.)),.55+.3*f+line*.3); }` }))
  glass.renderOrder = 9; liquid.renderOrder = 8; cup.add(liquid, glass); scene.add(cup)
  // tilt：0 直立 → 1 倒进嘴里。杯沿始终贴着下唇
  out.setCup = (tilt, lift = 0, fill = .024) => { const a = tilt * .98; cup.rotation.set(-a, 0, 0); const rim = new THREE.Vector3(0, .0352, -.0200).applyEuler(cup.rotation); cup.position.set(0, 1.5345 - rim.y - lift * .05, .0985 - rim.z + lift * .05); lu.uTilt.value = -a; lu.uFill.value = fill }
  return out
}

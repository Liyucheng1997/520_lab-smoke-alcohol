// 体积烟：大量带噪声侵蚀的柔粒子，按到光源的距离受光，彼此遮挡（普通混合，不是相加）
import * as THREE from 'three'
import { raw } from './glsl.js'
import { C, rand } from './util.js'
export function smoke(scene, n, motion, { lit = '#e6e2dc', dark = '#5a5450', size = 1, alpha = .16, uniforms = {}, decl = '', order = 6 } = {}) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), R = rand(21), s = new Float32Array(n * 4); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv)
  for (let i = 0; i < n * 4; i++) s[i] = R(); g.setAttribute('s', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n
  const u = { uK: { value: 1 }, uLit: { value: C(lit) }, uDark: { value: C(dark) }, uSz: { value: size }, uAl: { value: alpha }, uL: { value: new THREE.Vector3(0, 0, 0) }, uLr: { value: 6 }, ...uniforms }
  const m = new THREE.Mesh(g, raw({ uniforms: u, noise: true, vnoise: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 s; varying vec2 q; varying float a, lt, sd; uniform float uSz, uK, uLr; uniform vec3 uL; ${decl}
      void main(){ vec3 o = vec3(0.); float k = 1., z = 1.; { ${motion} }\n vec4 m = modelViewMatrix*vec4(o,1.); float th = s.w*6.28+uTime*(s.z-.5)*.35; float c = cos(th), d = sin(th); m.xy += mat2(c,d,-d,c)*position.xy*uSz*z; gl_Position = projectionMatrix*m; q = uv-.5; a = k*uK*smoothstep(.1,.9,-m.z/uSz); sd = s.x*60.+s.y*17.; lt = 1./(1.+dot(o-uL,o-uL)/(uLr*uLr)*4.); if(a<.004) gl_Position = vec4(9.); }`,
    fragmentShader: `varying vec2 q; varying float a, lt, sd; uniform vec3 uLit, uDark; uniform float uAl;
      void main(){ float d = length(q)*2.; if(d>1.) discard; vec3 p = vec3(q*2.6+sd,uTime*.16+sd); vec3 w = vn3(p*1.3)-.5; float n = fbm(p+w*1.1), n2 = fbm(p+w*1.1+vec3(-.22,.26,0.)); float e = smoothstep(.30,.78,n+(1.-d)*.42-.12)*(1.-d*d); float sh = clamp(.5+(n-n2)*4.2,0.,1.);
        gl_FragColor = vec4(mix(uDark,uLit,sh)*(.10+1.15*lt), e*a*uAl); }` }))
  m.frustumCulled = false; m.renderOrder = order; m.userData.u = u; scene.add(m); return m
}

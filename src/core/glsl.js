// 全站共用的 GLSL 片段。噪声一律查 3D 纹理：Windows 的 D3D 编译器会把算术噪声到处内联，首次编译能卡近一分钟
import * as THREE from 'three'

export const NOISE = /* glsl */`
uniform highp sampler3D uNoise;
float vn(vec3 p){ vec3 i = floor(p), f = p-i; f = f*f*f*(f*(f*6.-15.)+10.); return textureLod(uNoise,(i+f+.5)/64.,0.).r; }
float fbm(vec3 p){ return vn(p)*.55+vn(p*2.03+7.1)*.28+vn(p*4.1+3.7)*.17; }
vec3 vn3(vec3 p){ return vec3(vn(p),vn(p+19.1),vn(p+37.7)); }
vec3 h33(ivec3 c){ c &= 63; return vec3(texelFetch(uNoise,c,0).r, texelFetch(uNoise,(c+ivec3(17,31,5))&63,0).r, texelFetch(uNoise,(c+ivec3(41,11,23))&63,0).r); }
vec3 vor(vec3 p){ // (F1, F2-F1, 单元随机数)
  vec3 b0 = floor(p-.5); float a = 9., b = 9., id = 0.;
  for(int k=0;k<8;k++){ vec3 c = b0+vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 h = h33(ivec3(c));
    vec3 r = c+.5+(h-.5)*.8-p; float d = dot(r,r); if(d<a){ b=a; a=d; id=h.x; } else if(d<b) b=d; }
  a = sqrt(a); return vec3(a, sqrt(b)-a, id);
}
float sat(float x){ return clamp(x,0.,1.); }
float ss(float a, float b, float x){ float t = clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
`

export const IGN = /* glsl */`float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }`

export function noiseTexture() {
  const n = 64, d = new Uint8Array(n * n * n); let x = 2463534242
  for (let i = 0; i < d.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; d[i] = x & 255 }
  const t = new THREE.Data3DTexture(d, n, n, n)
  t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true
  return t
}

// 所有材质共用同一份全局量，每帧只改一次
export const G = { uNoise: { value: null }, uTime: { value: 0 }, uPx: { value: new THREE.Vector2(1, 1) } }

/* 「湿组织」材质：物理材质 + 程序化凹凸 + 近似次表面散射。各场景只需给一段 surf 代码，写这些量：
   tc 底色  tH 高度（世界单位，用屏幕导数求法线）  tR 粗糙度  tW 水膜  tS 散射色  tG 自发光  tA 不透明度
   可用输入：vP 模型坐标  vN0 模型法线  vUv2 (instance/uv)  vI 实例数据 */
export function tissue({ surf, vert = '', vhead = '', fhead = '', uniforms = {}, opts = {}, key }) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: .5, metalness: 0, clearcoat: 1, clearcoatRoughness: .2, ...opts })
  m.userData.u = uniforms
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP, vN0, vW; varying vec2 vUv2; uniform float uTime;\n${NOISE}\n${vhead}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvec3 P = position; vUv2 = uv; vN0 = normal; vP = position;\n${vert}\nvN0 = objectNormal;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = P;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w_ = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          w_ = instanceMatrix*w_;
        #endif
        vW = (modelMatrix*w_).xyz; }`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP, vN0, vW; varying vec2 vUv2; uniform float uTime;
        float tH=0., tR=.5, tW=.8, tWR=.2, tA=1., tAO=1.; vec3 tc=vec3(.7), tS=vec3(.2,.06,.04), tG=vec3(0.);\n${NOISE}\n${IGN}\n${fhead}
        vec3 bump(vec3 N, float face){ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,N), r2=cross(N,sx); float det=dot(sx,r1)*face;
          vec3 g=sign(det)*(dFdx(tH)*r1+dFdy(tH)*r2); float m=length(g), lim=abs(det)*1.15; if(m>lim) g*=lim/m; vec3 r=abs(det)*N-g; float l=length(r); return l>1e-20 ? r/l : N; }`)
      .replace('#include <color_fragment>', `float NV = clamp(abs(dot(normalize(vViewPosition),normalize(vNormal+1e-9))),0.,1.);\n${surf}\ndiffuseColor = vec4(tc,tA);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(tR,.05,1.);')
      .replace('#include <normal_fragment_maps>', 'normal = bump(normal, faceDirection);')
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normalize(mix(nonPerturbedNormal,normal,.6));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += tG;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        { vec3 nx=dFdx(normal), ny=dFdy(normal); float var=min(.3,.6*(dot(nx,nx)+dot(ny,ny)));
          material.roughness=min(1.,sqrt(material.roughness*material.roughness+var)); material.clearcoat=tW*(1.-var*1.6); material.clearcoatRoughness=min(1.,sqrt(tWR*tWR+var)); }`)
      .replace('#include <opaque_fragment>', 'outgoingLight = min(max(outgoingLight,vec3(0.)), vec3(9.)); if(!(outgoingLight.r+outgoingLight.g+outgoingLight.b<100.)) outgoingLight = tc*.2;\n#include <opaque_fragment>')
      .replace('#include <aomap_fragment>', /* glsl */`{
        reflectedLight.indirectDiffuse *= tAO; reflectedLight.indirectSpecular *= tAO; clearcoatSpecularIndirect *= tAO; reflectedLight.directDiffuse *= mix(.55,1.,tAO); clearcoatSpecularDirect *= mix(.3,1.,tAO);
        #if NUM_DIR_LIGHTS > 0
        vec3 sss = vec3(0.);
        for(int i=0;i<NUM_DIR_LIGHTS;i++){ vec3 L=directionalLights[i].direction; float nl=dot(geometryNormal,L);
          float w=max(0.,(nl+.5)/1.5)-max(0.,nl), b=pow(clamp(dot(geometryViewDir,-normalize(L+geometryNormal*.4)),0.,1.),3.); sss+=directionalLights[i].color*(w*.6+b*.9); }
        reflectedLight.directDiffuse += sss*tS*mix(.35,1.,tAO);
        #endif
      }`)
  }
  m.customProgramCacheKey = () => 'tissue:' + key
  return m
}

// 简单自定义着色器材质
export const raw = ({ noise, vnoise, ...o }) => new THREE.ShaderMaterial({ ...o, uniforms: { ...G, ...(o.uniforms || {}) }, vertexShader: 'uniform float uTime; uniform vec2 uPx;\n' + (vnoise ? NOISE : '') + o.vertexShader, fragmentShader: 'uniform float uTime;\n' + (noise ? NOISE : '') + IGN + o.fragmentShader })

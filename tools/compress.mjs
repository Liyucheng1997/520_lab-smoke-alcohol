// 逐组减面 + 量化 + meshopt 压缩 → public/models/body.glb
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { meshopt, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { statSync } from 'node:fs'
await MeshoptEncoder.ready; await MeshoptSimplifier.ready
// 目标面数（千）。树状结构不减面，否则细枝会断
const K = { skin: 100, skeleton: 130, lungs: 84, airway: 44, heart: 90, arteries: 170, veins: 95, pulmonary: 50, brain: 230, gut: 90, liver: 42, kidneys: 9 }
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read('tools/cache/body.glb')
await doc.transform(weld())
for (const m of doc.getRoot().listMeshes()) {
  const p = m.listPrimitives()[0], idx = new Uint32Array(p.getIndices().getArray()), pos = p.getAttribute('POSITION').getArray(), nrm = p.getAttribute('NORMAL').getArray()
  let out = idx
  if (K[m.getName()]) out = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nrm, 3, [.4, .4, .4], null, Math.min(idx.length, K[m.getName()] * 3000), .02, ['Prune'])[0]
  // 丢掉不再引用的顶点
  const n = pos.length / 3, map = new Int32Array(n).fill(-1); let k = 0; const ni = new Uint32Array(out.length)
  for (let i = 0; i < out.length; i++) { const v = out[i]; if (map[v] < 0) map[v] = k++; ni[i] = map[v] }
  for (const s of p.listSemantics()) {
    const a = p.getAttribute(s), src = a.getArray(), e = a.getElementSize(), dst = new src.constructor(k * e)
    for (let v = 0; v < n; v++) if (map[v] >= 0) for (let c = 0; c < e; c++) dst[map[v] * e + c] = src[v * e + c]
    a.setArray(dst)
  }
  p.getIndices().setArray(ni); console.log(m.getName().padEnd(10), (idx.length / 3000 | 0) + 'k →', (ni.length / 3000 | 0) + 'k 面', (k / 1000 | 0) + 'k 点')
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeGeneric: 14 }))
await io.write('public/models/body.glb', doc); console.log((statSync('public/models/body.glb').size / 1e6).toFixed(1), 'MB')

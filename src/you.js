// 「你的身体」：把吸烟、饮酒的累计量换算成器官外观。
// 数字部分按文献直接换算；外观是趋势示意，不是对个人的诊断
import { ss, clamp, V } from './core/util.js'

export const ORGANS = {
  lungs: { name: '肺', cam: [.10, 1.33, .80, 0, 1.303, .01, 30], by: 'smoke' },
  liver: { name: '肝', cam: [-.16, 1.25, .58, -.012, 1.176, .02, 27], by: 'drink' },
  heart: { name: '心脏', cam: [.10, 1.32, .42, .022, 1.292, .02, 26], by: 'smoke' },
  vessel: { name: '动脉', by: 'smoke' },
  brain: { name: '大脑', cam: [.40, 1.68, .24, 0, 1.628, -.004, 27], by: 'drink' },
}

// s: 每天几支、抽了几年；d: 每天多少克酒精、喝了几年；then: 继续/停下，过了几年
export function harm({ cig, cigY, alc, alcY }, go = 'stop', yrs = 0) {
  const on = go === 'on', py = cig / 20 * (cigY + (on ? yrs : 0)), kg = alc * 365 * (alcY + (on ? yrs : 0)) / 1000, q = on ? 0 : yrs, r = (half) => Math.pow(.5, q / half)
  const cirr = ss(260, 820, kg) * ss(20, 60, alc), fat = ss(8, 58, alc) * (1 - Math.exp(-(alcY + (on ? yrs : 0)) / 1.2))
  const tar = 1 - Math.exp(-py / 17), plaque = clamp(1 - Math.exp(-py / 26) + .22 * ss(100, 700, kg))
  return { py, kg, q,
    tar: tar * (.70 + .30 * r(4)), emph: ss(12, 52, py), tumor: on ? ss(42, 62, py) : 0, // 碳末沉积消退很慢；肺泡毁损不可逆
    co: cig ? .5 * clamp(cig / 20, .3, 1) * r(.004) : 0, dmg: clamp(cig ? .35 + py / 60 : 0) * (.25 + .75 * r(.8)), stick: clamp(cig ? .25 + py / 70 : 0) * r(.6), plaque: plaque * (.80 + .20 * r(5)), con: cig ? .35 * r(.01) : 0,
    fat: fat * r(.07) * (1 - cirr * .7), cirr: cirr * (.90 + .10 * r(6)), ltumor: on ? ss(780, 1100, kg) : 0,
    atro: clamp(.62 * ss(60, 700, kg) + .30 * ss(8, 45, py)) * (.62 + .38 * r(1)), fatH: clamp(.25 * ss(100, 600, kg) + .35 * plaque) }
}

export function facts(o, go, yrs) {
  const on = go === 'on', y = o.cigY + (on ? yrs : 0), n = Math.round(o.cig * 365 * y), ay = o.alcY + (on ? yrs : 0), kg = o.alc * 365 * ay / 1000, f = (x) => Math.round(x).toLocaleString('zh-CN'), out = []
  if (o.cig) out.push([f(n), '支', '一共吸过'], [f(150 * o.cig / 20 * y), '个', '每个肺细胞平均多出的突变'], [f(n * 20 / 60 / 24), '天', '按每支 20 分钟估算的寿命损失'])
  if (o.alc) out.push([f(kg), '公斤', '一共喝下的纯酒精'], [(o.alc / 7).toFixed(1), '小时', '肝脏每天为它加的班'])
  return out
}

export function comment(org, h, o, go, yrs) {
  const stop = go === 'stop' && yrs > 0
  const none = { lungs: !o.cig, liver: !o.alc, heart: !o.cig && !o.alc, vessel: !o.cig && !o.alc, brain: !o.cig && !o.alc }[org]; if (none) return '没有烟，也没有酒。它本来就该是这个样子。'
  switch (org) {
    case 'lungs': return h.tumor > .05 ? '吸烟者患肺癌的风险，是不吸烟者的 15 到 30 倍。不是每个人都会，但没有人能提前知道是不是自己。' : stop ? (h.emph > .1 ? '破掉的肺泡长不回来，但恶化会慢下来。保护性的健康细胞会重新铺开。' : '纤毛重新开始清扫。10 到 15 年后，肺癌风险降到继续吸烟者的大约一半。') : h.emph > .15 ? '肺泡壁破了，小气囊合并成大泡。能换气的面积变小，稍一动就喘。' : '焦油和碳末沿着小叶的边缘沉积下来，粉色正在褪去。'
    case 'liver': return h.ltumor > .05 ? '肝硬化之后，肝癌的风险会显著升高。' : h.cirr > .15 ? (stop ? '已经形成的硬化大多不能完全逆转，但停下来，仍然能明显改善后面的日子。' : '反复的损伤留下瘢痕，把肝脏切成一个个结节。这就是肝硬化。') : h.fat > .12 ? '每天超过 60 克酒精的人，大约九成会得脂肪肝。它没有感觉。' : stop ? '单纯的脂肪肝通常可以恢复。肝脏是最愿意原谅你的器官。' : '脂肪开始在肝细胞里堆积。'
    case 'heart': return stop ? '停下 1 到 2 年，心梗风险就会大幅下降。大约 15 年，冠心病风险接近从不吸烟的人。' : '供血的冠状动脉上，斑块正在一点点加厚。心脏对此没有预警。'
    case 'vessel': return stop ? '一氧化碳几天内就会退出血液，内皮开始修补自己。斑块还在，但会稳定下来。' : h.plaque > .4 ? '斑块把管腔挤窄了。一旦破裂，血小板涌上来，几分钟就能堵死整条血管。' : '内皮受损的地方，脂质正往里钻。'
    case 'brain': return stop ? '停下几个月到几年，一部分脑容量会恢复。越早越多。' : '沟变宽，回变窄。平均每天只喝 1 到 2 个单位的人，影像上已经看得出差别。'
  }
}

export const MILES = {
  smoke: [[0, '现在', '灭掉这一支'], [.00004, '几分钟', '心率开始下降'], [.0027, '24 小时', '血液里的尼古丁降到零'], [.012, '几天', '一氧化碳恢复到不吸烟者的水平'], [.3, '1–12 个月', '咳嗽和气短减轻'], [1.5, '1–2 年', '心梗风险大幅下降'], [7, '5–10 年', '口腔癌、喉癌风险减半'], [12, '10–15 年', '肺癌风险降到大约一半'], [15, '15 年', '冠心病风险接近不吸烟的人']],
  drink: [[0, '现在', '放下这一杯'], [.0027, '一天', '肝脏清完最后一点酒精'], [.08, '几周', '脂肪肝开始消退'], [.35, '几个月', '酒精性肝炎可以恢复'], [1.2, '一年左右', '部分脑容量回来了'], [10, '十年', '肝脏和大脑，继续受益']],
}

export function applyOrgan(S, B, org, h, t, rot) { // S 人体, B 血管
  if (org === 'vessel') { const u = B.u; u.uPlaque.value = h.plaque; u.uDmg.value = h.dmg; u.uStick.value = h.stick; u.uCO.value = h.co; u.uCon.value = h.con; u.uFlowT.value = 60 + t * (1.4 - h.plaque * .7); B.pose(.5 - .4 * Math.sin(t * .08), -.16 + .05 * Math.sin(t * .3), .04, -6); B.tgt = null; B.baseFov = 62; B.focus = 2.8; B.aperture = .45; return B }
  S.reset(); S.skin.uOp.value = .5; const u = S.u, g = S.g; g.skeleton.set(0, .06)
  if (org === 'lungs') { g.lungs.set(1, 0); g.airway.set(1, 0); u.uTar.value = h.tar; u.uEmph.value = h.emph; u.uTumor.value = h.tumor; u.uTarT.value = h.tar * .4; u.uFront.value = -1; u.uBreath.value = (.5 + .5 * Math.sin(t * 1.25)) * (1 - h.emph * .55) }
  if (org === 'liver') { g.liver.set(1, 0); g.gut.set(0, .14); g.veins.set(0, .08); u.uFat.value = h.fat; u.uCirr.value = h.cirr; u.uTumor.value = h.ltumor; u.uBreath.value = .4 + .4 * Math.sin(t * 1.25) }
  if (org === 'heart') { g.heart.set(1, 0); g.pulmonary.set(1, 0); g.arteries.set(1, 0); u.uChest.value = 1; u.uPlaque.value = h.plaque; u.uFatH.value = h.fatH * 1.6; u.uGlowH.value = .6 }
  if (org === 'brain') { g.brain.set(1, 0); u.uAtro.value = h.atro; u.uBrainG.value = .22 * (1 - h.atro) }
  const [x, y, z, a, b, c, fov] = ORGANS[org].cam; S.camera.position.set(x, y, z); S.tgt = V(a, b, c); S.baseFov = fov; S.camera.lookAt(S.tgt); return S
}

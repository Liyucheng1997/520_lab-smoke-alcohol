import './style.css'
import * as THREE from 'three'
import { Engine } from './core/engine.js'
import { makeBody } from './sets/body.js'
import { compile, TR } from './film.js'
import { Sound } from './audio.js'
import { ORGANS, harm, facts, comment, MILES, applyOrgan } from './you.js'
import { REFS } from './data/refs.js'
import { clamp, lerp, ss, V } from './core/util.js'

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], body = document.body
const params = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches, small = Math.min(innerWidth, innerHeight) < 600
const Q = +(params.get('q') || (touch || small ? .5 : 1)), DEV = import.meta.env.DEV || params.has('dev')
let E
try { E = new Engine($('#stage'), Q) } catch (e) { $('#load').innerHTML = '<p>这台设备的浏览器打不开三维画面，请换用新版 Chrome、Edge 或 Safari。</p>'; throw e }
const snd = new Sound(), sets = {}, films = { smoke: compile('smoke'), alcohol: compile('alcohol') }
const st = { mode: 'load', kind: 'smoke', t: 0, play: false, clock: 0, hover: null, yaw: 0, pitch: 0, dyaw: 0, dpitch: 0, zoom: 1, mx: 0, my: 0, smx: 0, smy: 0, wipe: .5, org: 'lungs', go: 'stop', yrs: 0, o: { cig: 20, cigY: 15, alc: 0, alcY: 10 }, h: null, fade: 0, shot: null }
const mins = (s) => `${Math.floor(s / 60)} 分 ${String(Math.round(s % 60)).padStart(2, '0')} 秒`; for (const k in films) $(`[data-len=${k}]`).textContent = mins(films[k].dur)

// ---------- 场景工厂：先人体，其余在后台逐个建好 ----------
const mk = { bronchus: () => import('./sets/bronchus.js').then((m) => m.makeBronchus(E.r)), cilia: () => import('./sets/cilia.js').then((m) => m.makeCilia(E.r, Q > .6 ? 1 : .5)), alveoli: () => import('./sets/alveoli.js').then((m) => m.makeAlveoli(E.r)), blood: () => import('./sets/blood.js').then((m) => m.makeBlood(E.r, Q > .6 ? 1 : .6)), hb: () => import('./sets/blood.js').then((m) => m.makeHb(E.r)), synapse: () => import('./sets/synapse.js').then((m) => m.makeSynapse(E.r)), neurons: () => import('./sets/synapse.js').then((m) => m.makeNeurons(E.r)), dna: () => import('./sets/dna.js').then((m) => m.makeDNA(E.r)), stomach: () => import('./sets/gut.js').then((m) => m.makeStomach(E.r)), villi: () => import('./sets/gut.js').then((m) => m.makeVilli(E.r, Q > .6 ? 1 : .6)), hepato: () => import('./sets/hepato.js').then((m) => m.makeHepato(E.r, Q > .6 ? 1 : .6)) }
const jobs = {}
const compileSet = async (S) => { S.scene.traverse((o) => { o.userData.v = o.visible; o.visible = true }); E.r.setRenderTarget(E.A); const p = E.r.compileAsync(S.scene, S.camera); E.r.setRenderTarget(null); S.scene.traverse((o) => { o.visible = o.userData.v }); await p }
const need = (k) => jobs[k] ||= k === 'body' ? Promise.resolve() : mk[k]().then(async (S) => { await compileSet(S); sets[k] = S })
const order = { smoke: ['bronchus', 'cilia', 'alveoli', 'blood', 'hb', 'synapse', 'dna'], alcohol: ['stomach', 'villi', 'hepato', 'synapse', 'neurons', 'dna'] }
const idle = () => new Promise((r) => setTimeout(r, 60))
async function warm(first) { for (const k of [...order[first], ...order.smoke, ...order.alcohol]) if (!sets[k]) { await need(k); await idle() } }

// ---------- 镜头：在分镜之上叠加观众自己的转动 ----------
const tmp = V(), sph = new THREE.Spherical()
function viewer(S, amt = 1) {
  const cam = S.camera, a = E.aspect, k = a < 1.2 ? Math.pow(1.2 / a, .78) : 1, yaw = (st.yaw + st.smx * -.10) * amt, pit = (st.pitch + st.smy * .06) * amt
  cam.fov = 2 * Math.atan(Math.tan((S.baseFov || cam.fov) * Math.PI / 360) * Math.min(S.tgt ? k : 1.15, 1.9)) * 180 / Math.PI
  if (S.tgt) { tmp.copy(cam.position).sub(S.tgt); sph.setFromVector3(tmp); sph.theta += yaw; sph.phi = clamp(sph.phi + pit, .25, 2.85); sph.radius *= st.zoom; cam.position.setFromSpherical(sph).add(S.tgt); cam.lookAt(S.tgt); if (S.aperture && st.zoom !== 1) S.focus *= st.zoom } else { cam.rotateY(yaw * .5); cam.rotateX(-pit * .5) }
}

// ---------- 各模式的一帧 ----------
function homeView(S, t) {
  S.reset(); S.tgt = V(0, 1.30, 0); S.baseFov = 30; const a = -.35 + Math.sin(t * .09) * .55, r = small ? 2.05 : 1.62; S.camera.position.set(Math.sin(a) * r, 1.36, Math.cos(a) * r); S.camera.lookAt(S.tgt)
  const s = st.hs = lerp(st.hs || 0, st.hover === 'smoke' ? 1 : 0, .06), d = st.hd = lerp(st.hd || 0, st.hover === 'alcohol' ? 1 : 0, .06), n = 1 - Math.max(s, d) * .82; S.skin.uFrost.value = .07
  const g = S.g; g.skeleton.set(0, .10); g.bronchi.set(1, 0); g.airway.set(1, 0); g.heart.set(1, 0); g.arteries.set(n > .9 ? 1 : n, .05); g.veins.set(0, .10 * n); g.pulmonary.set(n > .9 ? 1 : n, 0); g.brain.set(1, 0); g.liver.set(d > .05 ? 1 : 0, .16); g.gut.set(d > .05 ? d : 0, .14); g.kidneys.set(0, .10); S.acini.uA.value = .8
  S.u.uBreath.value = .5 + .5 * Math.sin(t * 1.25); S.u.uFront.value = lerp(-.05, .66, s * (.5 + .5 * Math.sin(t * .9 - 1))); S.acini.uHaze.value = s * .7; S.smoke.mesh.visible = s > .05; S.smoke.u.uLoop.value = .16; S.smoke.u.uK.value = .10 * s
  S.food.mesh.visible = d > .05; S.food.u.uLoop.value = .14; S.food.u.uK.value = .5 * d; S.u.uFood.value = d > .05 ? 1 : -1; S.u.uFoodB.value = -.2; S.u.uLivG.value = 1.4 * d; if (S.u.uFood.value > 0) S.u.uFoodC.value.set('#ffa62b').multiplyScalar(d * .7); else S.u.uFoodC.value.set('#ffa62b')
}
const lastBeat = { n: 0 }
function drawFilm() {
  const F = films[st.kind], t = st.t, L = F.shots; let i = L.findIndex((s) => t < s.end); if (i < 0) i = L.length - 1; let a = L[i], b = null, x = 0
  const nx = L[i + 1], pv = L[i - 1]; if (nx && t > nx.start - TR / 2) { b = nx; x = (t - nx.start + TR / 2) / TR } else if (pv && t < a.start + TR / 2) { b = a; a = pv; x = (t - b.start + TR / 2) / TR }
  if (!sets[a.set] || (b && !sets[b.set])) { (b && !sets[b.set] ? need(b.set) : need(a.set)); return false }
  const set = (s) => { const S = sets[s.set], lt = Math.max(0, t - s.start); if (s.set === 'body') { S.reset(); S.u.uFoodC.value.set('#ffa62b'); S.smoke.u.uLoop.value = S.food.u.uLoop.value = S.portal.u.uLoop.value = 0; S.beat(F.phase(t)) } s.fn(S, lt, s.end - s.start, s.L); viewer(S); S.sync?.(); return S }
  const c = b?.at || [.5, .5]; E.comp.uniforms.uC.value.set(c[0], 1 - c[1]); E.time = 20 + t
  E.frame(sets[a.set], b && sets[b.set], { t: x, dive: a.set !== b?.set ? 1 : 0, fade: st.fade, setup: (k) => set(k ? b : a) }); st.shot = x > .5 ? b : a; if (b && x > .02 && st.dived !== b && st.play) { st.dived = b; if (a.set !== b.set) snd.dive() } return true
}
function drawYou(t) {
  const B = sets.blood; if (st.org === 'vessel' && !B) { need('blood'); return false } const S = sets.body, h0 = harm({ cig: 0, cigY: 0, alc: 0, alcY: 0 }), T = st.h, one = (h) => { const s = applyOrgan(S, B, st.org, h, t); if (s === S) S.beat(t * 1.2); s.camera.zoom = 1; viewer(s, 1); S.sync(); return s }
  E.time = t; const tgt = st.org === 'vessel' ? B : S; E.frame(tgt, tgt, { wipe: st.wipe, fade: st.fade, setup: (k) => one(k ? T : h0) }); return true
}

// ---------- 循环 ----------
let last = performance.now(), slow = 0, warmup = 0
function frame(dt) {
  st.clock += dt; const m = st.mode; st.smx = lerp(st.smx, st.mx, .05); st.smy = lerp(st.smy, st.my, .05)
  if (!st.drag) { const k = m === 'you' ? 1 : Math.exp(-dt * .9); st.yaw *= k; st.pitch *= k; if (m !== 'you') st.zoom = lerp(st.zoom, 1, .03) } if (m === 'you' && !st.drag && st.org !== 'vessel') st.yaw += dt * .05 * Math.cos(st.clock * .12)
  const wide = innerWidth > 820, sh = m === 'home' && wide ? [innerWidth * .20, 0] : m === 'home' ? [0, -innerHeight * .17] : m === 'you' && wide ? [160, -46] : m === 'you' ? [0, -innerHeight * .20] : [0, wide ? -18 : -innerHeight * .07]; const e = st.snap ? 1 : 1 - Math.exp(-dt * 3); st.snap = false; E.shift.x = lerp(E.shift.x, sh[0], e); E.shift.y = lerp(E.shift.y, sh[1], e)
  st.fade = Math.min(1, st.fade + dt * 1.1); let ok = true
  if (m === 'home') { const S = sets.body; E.time = st.clock; E.frame(S, null, { fade: st.fade, setup: () => { homeView(S, st.clock); S.beat(st.clock * 1.15); viewer(S); S.sync() } }) }
  if (m === 'film') { ok = drawFilm(); if (st.play && ok) { st.t += dt; const F = films[st.kind], n = Math.floor(F.phase(st.t)); if (n !== lastBeat.n) { lastBeat.n = n; snd.beat(.55 + .35 * (/heart|blood/.test(st.shot?.set) || st.shot?.ch.id === 's7')) } if (st.t >= F.dur) { st.t = F.dur; st.play = false; document.body.classList.add('ended'); snd.hush() } } hud(ok) }
  if (m === 'you') { drawYou(st.clock) }
  return ok
}
function loop(now) {
  requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; if (st.manual || document.hidden) return; frame(Math.min(raw, .05))
  if (raw < .25 && st.mode !== 'load') { slow = lerp(slow, raw, .03); if (++warmup > 90 && slow > 1 / 34 && E.r.getPixelRatio() > .75) { E.setQuality(E.r.getPixelRatio() * .82); warmup = 0; slow = 1 / 60 } } // 掉帧就降分辨率
}

// ---------- 影片界面 ----------
const el = { time: $('#f-time'), title: $('#f-title'), place: $('#f-place'), clock: $('.clock'), cap: $('#cap'), stat: $('#stat'), leg: $('#legend'), bpm: $('#f-bpm'), line: $('#line') }, ui = {}
const ecg = $('#ecg').getContext('2d')
function buildLine() { const F = films[st.kind]; el.line.innerHTML = ''; F.chapters.forEach((c) => { const d = document.createElement('div'); d.style.flex = `${c.end - c.start} 1 0`; d.innerHTML = `<u></u><span>${c.title}</span>`; el.line.append(d) }); ui.ch = ui.li = null }
function hud() {
  const F = films[st.kind], t = st.t, c = F.chapters.find((q) => t < q.end) || F.chapters.at(-1), l = F.lines.find((q) => t >= q.start - .05 && t < q.end + .35)
  if (ui.ch !== c) { ui.ch = c; el.time.textContent = c.time; el.title.textContent = c.title; el.place.textContent = c.place; el.clock.classList.remove('sw'); void el.clock.offsetWidth; el.clock.classList.add('sw'); [...el.line.children].forEach((d, i) => { d.className = i === c.i ? 'on' : ''; d.firstChild.style.width = i < c.i ? '100%' : '0' }); const s = c.stat; if (s) { el.stat.querySelector('b').textContent = s.n; el.stat.querySelector('span').textContent = s.u; el.stat.querySelector('p').innerHTML = `${s.d}<sup>${s.s}</sup>` } }
  el.line.children[c.i].firstChild.style.width = clamp((t - c.start) / (c.end - c.start)) * 100 + '%'; el.line.setAttribute('aria-valuenow', Math.round(t)); el.line.setAttribute('aria-valuemax', Math.round(F.dur))
  if (ui.li !== l) { ui.li = l; if (l) el.cap.textContent = l.text; el.cap.classList.toggle('off', !l); if (l && st.play) { snd.say(l.id, t - l.start); const n = F.lines[F.lines.indexOf(l) + 1]; if (n && snd.c) snd.load(n.id) } }
  const s = c.stat, on = !!s && t > c.lineAt[s.at || 0] + .8 && t < c.end - .5; if (ui.st !== on) { ui.st = on; el.stat.classList.toggle('on', on) }
  const g = st.shot?.leg; if (ui.leg !== g) { ui.leg = g; el.leg.innerHTML = (g || []).map(([k, n]) => `<li><i style="background:${k}"></i>${n}</li>`).join('') }
  if (!ui.bt || Math.abs(t - ui.bt) > .5) { ui.bt = t; el.bpm.textContent = F.bpm(t) }
  const w = 220, h = 56; ecg.clearRect(0, 0, w, h); ecg.strokeStyle = '#f5f5f7'; ecg.lineWidth = 2; ecg.beginPath(); for (let x = 0; x <= w; x += 2) { const p = F.phase(Math.max(0, t - (w - x) / w * 2.4)) % 1, k = (c, q) => Math.exp(-(((p - c) / q) ** 2)); const y = .10 * k(.10, .035) - .12 * k(.185, .012) + 1 * k(.21, .014) - .24 * k(.24, .014) + .22 * k(.47, .06); ecg[x ? 'lineTo' : 'moveTo'](x, h * .72 - y * h * .58) } ecg.stroke()
  const b = c.id === 's1' || c.id === 's2' ? .05 + .10 * ss(c.start + 1, c.start + 4, t) * (1 - ss(c.end - 3, c.end, t)) : c.id === 's9' ? .13 * (1 - ss(c.start + 4, c.start + 8, t)) : c.id === 'a2' || c.id === 'a1' ? .035 : .012; if (st.play) snd.breath(b, c.id === 's9' ? 300 : 480); else snd.breath(0)
}
function seek(t) { const F = films[st.kind]; st.t = clamp(t, 0, F.dur - .01); body.classList.remove('ended'); ui.li = null; st.dived = null; lastBeat.n = Math.floor(F.phase(st.t)); snd.hush() }
function play(v = !st.play) { if (v && body.classList.contains('ended')) seek(0); st.play = v; body.classList.toggle('playing', v); if (!v) snd.hush(); else { snd.init(); ui.li = null } }
const chapterStep = (d) => { const F = films[st.kind], i = F.chapters.findIndex((c) => st.t < c.end), c = F.chapters[clamp((i < 0 ? F.chapters.length - 1 : i) + (d < 0 && st.t - F.chapters[Math.max(i, 0)].start > 2.5 ? 0 : d), 0, F.chapters.length - 1)]; seek(c.start + .02) }

// ---------- 切换 ----------
async function go(mode, kind) {
  snd.init(); st.yaw = st.pitch = 0; st.zoom = 1; st.fade = 0
  if (mode === 'film') { st.kind = kind; body.dataset.kind = kind; buildLine(); st.t = 0; seek(0); snd.mood(kind); snd.ambience(.5); await Promise.all(films[kind].lines.slice(0, 2).map((l) => snd.load(l.id))); setTimeout(() => { warm(kind); films[kind].lines.forEach((l, i) => setTimeout(() => snd.load(l.id), 400 * i)) }, 100); const other = kind === 'smoke' ? 'alcohol' : 'smoke'; $('#end-t').textContent = kind === 'smoke' ? '这只是一口烟。' : '这只是一口酒。'; $('#end-p').textContent = kind === 'smoke' ? '每天一包的人，一天要重复两百次。' : '身体每一次，都要从头再来一遍。'; $('#end-other').textContent = kind === 'smoke' ? '喝一口酒' : '吸一口烟'; $('#end-other').onclick = () => go('film', other) }
  if (mode === 'you') { if (st.kind === 'alcohol' && !st.touched) { st.o = { cig: 0, cigY: 10, alc: 60, alcY: 10 }; st.org = 'liver' } play(false); body.classList.remove('ended'); syncYou(); snd.mood('home'); snd.ambience(.35); snd.breath(0); need('blood') }
  if (mode === 'home') { play(false); snd.mood('home'); snd.ambience(.3); snd.breath(0) }
  st.mode = body.dataset.mode = mode; st.snap = mode === 'film' ? false : false; if (mode === 'film') play(true)
}

// ---------- 你的身体 ----------
$('#organs').innerHTML = Object.entries(ORGANS).map(([k, o]) => `<button role="tab" data-v="${k}">${o.name}</button>`).join('')
const yrsOf = (x) => { const u = x / 1000; return st.go === 'stop' ? 15 * Math.pow(u, 3.6) : 30 * u }
function syncYou() {
  const o = st.o; for (const k of ['cig', 'cigY', 'alc', 'alcY']) { const i = $('#' + k); i.value = o[k]; i.style.setProperty('--p', o[k] / i.max * 100 + '%') } const out = $$('#panel output'); out[0].textContent = o.cig ? `${o.cig} 支` : '不吸'; out[1].textContent = `${o.cigY} 年`; out[2].textContent = o.alc ? `${o.alc} 克酒精` : '不喝'; out[3].textContent = `${o.alcY} 年`; $('#alc').title = '52 度白酒一两约含 20 克酒精；啤酒 500 毫升约 16 至 20 克；红酒一杯 150 毫升约 15 克'
  $$('#organs button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.org)); $$('#go button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.go)); const y = $('#yrs'); st.yrs = yrsOf(+y.value); y.style.setProperty('--p', y.value / 10 + '%'); y.style.setProperty('--c', st.go === 'on' ? 'var(--danger)' : 'var(--primary)')
  st.h = harm(o, st.go, st.yrs); $('#facts').innerHTML = facts(o, st.go, st.yrs).slice(0, 5).map(([n, u, d]) => `<div><dt>${n}<small>${u}</small></dt><dd>${d}</dd></div>`).join('')
  const by = !o.cig ? 'drink' : !o.alc ? 'smoke' : ORGANS[st.org].by; if (st.go === 'on') $('#when').innerHTML = st.yrs < .3 ? '今天' : `再过 ${Math.round(st.yrs)} 年`; else { const m = MILES[by].filter((q) => st.yrs >= q[0] - 1e-9).at(-1); $('#when').innerHTML = `${m[1]}<small>${m[2]}</small>` }
  $('#say').textContent = comment(st.org, st.h, o, st.go, st.yrs); $('#warn').classList.toggle('on', st.go === 'stop' && o.alc >= 60)
}
$('#panel').addEventListener('input', (e) => { st.o[e.target.id] = +e.target.value; st.touched = true; syncYou() }); $('#yrs').addEventListener('input', syncYou)
$('#organs').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v) { st.org = v; st.fade = .25; st.yaw = st.pitch = 0; st.zoom = 1; syncYou() } }); $('#go').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v) { st.go = v; syncYou() } })
{ const w = $('#wipe'), set = (x) => { st.wipe = clamp(x / innerWidth, .04, .96); w.style.left = st.wipe * 100 + '%' }; w.querySelector('i').addEventListener('pointerdown', (e) => { e.target.setPointerCapture(e.pointerId); e.target.onpointermove = (m) => set(m.clientX) }); w.querySelector('i').addEventListener('pointerup', (e) => { e.target.onpointermove = null }); const c = () => set(innerWidth > 820 ? innerWidth / 2 + 160 : innerWidth / 2); c(); addEventListener('resize', c); $('#you').dataset.lay = 'wide' }

// ---------- 事件 ----------
document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'), a = e.target.closest('[data-act]'), o = e.target.closest('[data-open]'); if (g) go(g.dataset.go === 'you' ? 'you' : 'film', g.dataset.go); if (o) $('#' + o.dataset.open).showModal(); if (e.target.closest('[data-close]') || e.target.tagName === 'DIALOG') $('#sources').close()
  if (a) ({ home: () => go('home'), play: () => play(), prev: () => chapterStep(-1), next: () => chapterStep(1), replay: () => { seek(0); play(true) }, mute: () => { const m = body.classList.toggle('muted'); snd.mute(m) } })[a.dataset.act]?.() })
addEventListener('keydown', (e) => { const k = e.key; if ($('#sources').open || (e.target.matches('input') && k !== 'Escape')) return; if (st.mode === 'film') { if (k === ' ') { e.preventDefault(); if (e.target.tagName === 'BUTTON') e.target.blur(); play() } if (k === 'ArrowRight') chapterStep(1); if (k === 'ArrowLeft') chapterStep(-1) } if (k === 'Escape' && st.mode !== 'home') go('home'); if (k === 'm' || k === 'M') snd.mute(body.classList.toggle('muted')) })
for (const b of $$('.choice')) { b.addEventListener('pointerenter', () => { st.hover = b.dataset.go }); b.addEventListener('pointerleave', () => { st.hover = null }); b.addEventListener('focus', () => { st.hover = b.dataset.go }); b.addEventListener('blur', () => { st.hover = null }) }
{ const cv = $('#stage'); let p = null, pts = new Map(), pd = 0; cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); p = [e.clientX, e.clientY]; st.drag = true }); cv.addEventListener('pointermove', (e) => { if (!touch) { st.mx = e.clientX / innerWidth * 2 - 1; st.my = e.clientY / innerHeight * 2 - 1 } if (!st.drag) return; pts.set(e.pointerId, e); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pd) st.zoom = clamp(st.zoom * pd / d, .45, 1.7); pd = d; return } st.yaw -= (e.clientX - p[0]) * .0052; st.pitch = clamp(st.pitch - (e.clientY - p[1]) * .0042, -1.1, 1.1); p = [e.clientX, e.clientY] })
  const up = (e) => { pts.delete(e.pointerId); pd = 0; if (!pts.size) st.drag = false; else p = [[...pts.values()][0].clientX, [...pts.values()][0].clientY] }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom = clamp(st.zoom * Math.exp(e.deltaY * .0009), .45, 1.7) }, { passive: false }) }
{ let was = false; const at = (e) => { const r = el.line.getBoundingClientRect(), F = films[st.kind]; for (let i = 0; i < el.line.children.length; i++) { const b = el.line.children[i].getBoundingClientRect(); if (e.clientX <= b.right || i === el.line.children.length - 1) { const c = F.chapters[i]; return lerp(c.start, c.end, clamp((e.clientX - b.left) / b.width)) } } }; el.line.addEventListener('pointerdown', (e) => { el.line.setPointerCapture(e.pointerId); was = st.play; st.play = false; seek(at(e)); el.line.onpointermove = (m) => seek(at(m)) }); el.line.addEventListener('pointerup', () => { el.line.onpointermove = null; if (was || !body.classList.contains('playing')) play(was) }) }
addEventListener('resize', () => E.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (st.play) { st.resume = true; play(false) } snd.c?.suspend() } else { snd.c?.resume(); if (st.resume) { st.resume = false; play(true) } } })
$('#refs').innerHTML = REFS.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${t}</a></li>`).join('')

// ---------- 启动 ----------
;(async () => {
  const bar = $('.bar i'); sets.body = await makeBody(E.r, (p) => { bar.style.width = clamp(p) * 82 + '%' }); bar.style.width = '88%'; await compileSet(sets.body); bar.style.width = '100%'; syncYou(); st.mode = body.dataset.mode = 'home'; requestAnimationFrame(loop)
  if (DEV) Object.assign(window, { ready: true, __st: st, __E: E, __sets: sets, __films: films, __go: go, __warm: warm, __frame: frame, __need: need, __jump: async (kind, t) => { if (st.kind !== kind || st.mode !== 'film') await go('film', kind); st.manual = true; play(false); st.fade = 1; const F = films[kind]; for (const s of F.shots) if (t > s.start - 2 && t < s.end + 2) await need(s.set); seek(t); ui.st = null; st.snap = true; frame(0) }, __you: async (o) => { st.touched = true; Object.assign(st, o); if (o.yr != null) $('#yrs').value = o.yr; if (st.mode !== 'you') await go('you'); Object.assign(st, { org: o.org ?? st.org }); await need('blood'); st.manual = true; st.fade = 1; syncYou(); st.snap = true; frame(0) } })
  if (!DEV || params.has('warm')) setTimeout(() => warm('smoke'), 1200)
})()

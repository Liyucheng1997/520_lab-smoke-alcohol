// 声音全部现场合成（心跳、呼吸、低频氛围、下潜声），旁白用预先合成的音频
export class Sound {
  constructor() { this.on = true; this.buf = new Map(); this.cur = null }
  init() {
    if (this.c) { this.c.resume(); return } const c = this.c = new (window.AudioContext || window.webkitAudioContext)(), m = this.m = c.createGain(); m.gain.value = this.on ? 1 : 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6; m.connect(lim).connect(c.destination)
    const len = c.sampleRate * 3, ir = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) } const rv = this.rv = c.createConvolver(); rv.buffer = ir; const rg = c.createGain(); rg.gain.value = .5; rv.connect(rg).connect(m)
    this.vo = c.createGain(); this.vo.gain.value = 1.05; this.vo.connect(m); this.bed = c.createGain(); this.bed.gain.value = 0; this.bed.connect(m); this.bed.connect(rv)
    // 氛围：几个缓慢漂移的低音
    this.pad = [[55, .16], [82.4, .09], [110.2, .055], [164.6, .03]].map(([f, g], i) => { const o = c.createOscillator(), a = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.type = i ? 'triangle' : 'sine'; o.frequency.value = f; a.gain.value = g; l.frequency.value = .05 + i * .031; lg.gain.value = g * .55; l.connect(lg).connect(a.gain); o.connect(a).connect(this.bed); o.start(); l.start(); return o })
    const nb = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = nb.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .97 + (Math.random() * 2 - 1) * .03; d[i] = b * 6 } this.noise = nb
    const n = c.createBufferSource(); n.buffer = nb; n.loop = true; const f = this.nf = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = .6; this.air = c.createGain(); this.air.gain.value = 0; n.connect(f).connect(this.air).connect(m); n.start()
  }
  mute(v) { this.on = !v; if (this.c) this.m.gain.setTargetAtTime(v ? 0 : 1, this.c.currentTime, .06) }
  ambience(v) { this.c && this.bed.gain.setTargetAtTime(v, this.c.currentTime, .8) }
  mood(k) { if (!this.c) return; const r = { smoke: 1, alcohol: 1.122, home: .944 }[k] || 1; this.pad.forEach((o, i) => o.frequency.setTargetAtTime([55, 82.4, 110.2, 164.6][i] * r, this.c.currentTime, 1.5)) }
  breath(v, f = 420) { if (this.c) { this.air.gain.setTargetAtTime(v, this.c.currentTime, .12); this.nf.frequency.setTargetAtTime(f, this.c.currentTime, .2) } }
  beat(g = 1) { const c = this.c; if (!c) return; for (const [dt, f, a] of [[0, 62, .55], [.16, 78, .34]]) { const t = c.currentTime + dt, o = c.createOscillator(), e = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(32, t + .13); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a * g, t + .012); e.gain.exponentialRampToValueAtTime(.001, t + .24); o.connect(e).connect(this.m); o.start(t); o.stop(t + .3) } }
  dive() { const c = this.c; if (!c) return; const t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; f.type = 'bandpass'; f.Q.value = .9; f.frequency.setValueAtTime(140, t); f.frequency.exponentialRampToValueAtTime(1500, t + .75); f.frequency.exponentialRampToValueAtTime(180, t + 1.7); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .7); g.gain.linearRampToValueAtTime(0, t + 1.7); n.connect(f).connect(g); g.connect(this.m); g.connect(this.rv); n.start(t); n.stop(t + 1.8) }
  async load(id) { if (!this.buf.has(id)) this.buf.set(id, fetch(`${import.meta.env.BASE_URL}audio/${id}.mp3`).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer() }).then((b) => this.c.decodeAudioData(b)).catch(() => null)); return this.buf.get(id) }
  async say(id, offset = 0) { if (!this.c) return; this.hush(); const tk = this.tk = {}, b = await this.load(id); if (!b || tk !== this.tk || offset > b.duration - .1) return; const s = this.c.createBufferSource(); s.buffer = b; const w = this.c.createGain(); w.gain.value = .10; s.connect(this.vo); s.connect(w).connect(this.rv); s.start(0, Math.max(0, offset)); this.cur = s }
  hush() { this.tk = null; try { this.cur?.stop() } catch {} this.cur = null }
}

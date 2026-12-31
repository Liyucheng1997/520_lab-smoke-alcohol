"""真实播放测试：量帧率、转场卡顿、旁白时序。python tools/live.py smoke|alcohol 起始秒 时长秒 [基址]"""
import sys, re, os
from playwright.sync_api import sync_playwright
SHIM = re.search(r'SHIM = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shoot.py'), encoding='utf-8').read(), re.S)[1]
kind, t0, dur = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]); base = sys.argv[4] if len(sys.argv) > 4 else 'http://localhost:5520/'
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required']); pg = b.new_page(viewport=dict(width=1600, height=900)); pg.add_init_script(SHIM); er = []
    pg.on('console', lambda m: er.append(m.text[:300]) if m.type == 'error' else None); pg.on('pageerror', lambda e: er.append('PE ' + str(e)[:300])); pg.on('requestfailed', lambda r: er.append('RF ' + r.url)); pg.on('response', lambda r: er.append(f'{r.status} {r.url}') if r.status >= 400 else None)
    pg.goto(base + '?dev'); pg.wait_for_function('window.ready===true', timeout=60000); print('加载用时 ms', pg.evaluate('Math.round(performance.now())'))
    pg.evaluate(f'''() => {{ const o = AudioBufferSourceNode.prototype.start; window.__say = []; AudioBufferSourceNode.prototype.start = function(...a) {{ if (this.buffer && this.buffer.duration < 12 && a.length > 1) __say.push([+__st.t.toFixed(2), +this.buffer.duration.toFixed(2)]); return o.apply(this, a) }} }}''')
    pg.click(f'.choice[data-go={kind}]'); pg.wait_for_timeout(9000 if t0 else 200)
    if t0: pg.evaluate(f'(() => {{ __st.t = {t0} }})()')
    r = pg.evaluate(f'''() => new Promise(ok => {{ const f = [], long = []; let l = performance.now(), s = l; (function q(n) {{ const d = n - l; l = n; f.push(d); if (d > 60) long.push([+__st.t.toFixed(1), Math.round(d), __st.shot?.set]); if (n - s < {dur * 1000}) requestAnimationFrame(q); else {{ f.sort((a, b) => a - b); ok({{ n: f.length, 中位: f[f.length >> 1].toFixed(1), p95: f[f.length * .95 | 0].toFixed(1), 卡顿: long.slice(0, 12), t: __st.t.toFixed(1), 像素比: __E.r.getPixelRatio(), 说话: __say }}) }} }})(l) }})'''); print(kind, r); print('错误', er[:8]); b.close()

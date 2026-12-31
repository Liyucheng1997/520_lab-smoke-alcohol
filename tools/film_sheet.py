"""影片逐镜头截图：python tools/film_sheet.py 输出目录 smoke|alcohol 起 止 [--size WxH] [--at .2,.8] —— 起止是镜头序号，便于并行"""
import sys, os, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__)); from PIL import Image
import re; SHIM = re.search(r'SHIM = """(.*?)"""', open(os.path.join(os.path.dirname(__file__), 'shoot.py'), encoding='utf-8').read(), re.S)[1]
out, kind, a, b = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
w, h = map(int, arg('--size', '1440x810').split('x')); at = [float(x) for x in arg('--at', '.22,.82').split(',')]; os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    br = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'])
    pg = br.new_page(viewport=dict(width=w, height=h)); pg.add_init_script(SHIM); logs = []
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text[:900]}') if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:900]))
    pg.goto('http://localhost:5520/'); pg.wait_for_function('window.ready===true', timeout=60000); fs = []
    n = pg.evaluate(f'__films.{kind}.shots.length')
    for i in range(a, min(b, n)):
        for q in at:
            s = pg.evaluate(f'(async()=>{{const s=__films.{kind}.shots[{i}],t=s.start+(s.end-s.start)*{q}; await __jump("{kind}",t); __frame(0); return [s.ch.id,s.set,+t.toFixed(1),+(s.end-s.start).toFixed(1)]}})()'); pg.wait_for_timeout(650)
            f = os.path.join(out, f'{kind}_{i:02d}_{int(q * 100)}.jpg'); pg.screenshot(path=f, type='jpeg', quality=86); fs.append(f); print(i, q, s, flush=True)
    print('\n'.join(dict.fromkeys(logs))[:2500]); br.close()
W = 800; H = int(W * h / w); sh = Image.new('RGB', (W * 2, H * ((len(fs) + 1) // 2)))
for i, f in enumerate(fs): sh.paste(Image.open(f).resize((W, H), Image.LANCZOS), ((i % 2) * W, i // 2 * H))
sh.save(os.path.join(out, f'sheet_{kind}_{a}.jpg'), quality=86)

"""无头截图：python tools/shoot.py 输出目录 脚本.json [--size 1600x900] [--page lab.html] [--mobile]
脚本是 [{"js": "...", "shot": "名字"}]，js 里可 await。"""
import json, sys, time, os
from playwright.sync_api import sync_playwright
SHIM = """(() => { let el=null; const fire=()=>setTimeout(()=>document.dispatchEvent(new Event('pointerlockchange')));
Object.defineProperty(Document.prototype,'pointerLockElement',{configurable:true,get:()=>el}); Element.prototype.requestPointerLock=function(){el=this;fire();return Promise.resolve()}; Document.prototype.exitPointerLock=function(){if(el){el=null;fire()}}; })()"""
out, steps = sys.argv[1], json.load(open(sys.argv[2], encoding='utf-8')); arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
w, h = map(int, arg('--size', '1600x900').split('x')); os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'])
    c = b.new_context(viewport=dict(width=w, height=h), device_scale_factor=float(arg('--dpr', '1')), has_touch='--mobile' in sys.argv, is_mobile='--mobile' in sys.argv); pg = c.new_page(); pg.add_init_script(SHIM)
    logs = []; pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text[:1500]}') if m.type in ('error', 'warning') or 'LOG' in m.text else None); pg.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:1500]))
    t0 = time.time(); pg.goto('http://localhost:5520/' + arg('--page', 'lab.html')); pg.wait_for_function('window.ready===true', timeout=60000)
    for s in steps:
        t = time.time()
        try: r = pg.evaluate('async () => { ' + s['js'] + ' }')
        except Exception as e: r = 'ERR ' + str(e)[:900]
        if s.get('wait'): pg.wait_for_timeout(s['wait'])
        if s.get('shot'): pg.screenshot(path=os.path.join(out, s['shot'] + '.jpg'), type='jpeg', quality=88)
        print(s.get('shot', '-'), r if r is not None else '', f'{time.time() - t:.1f}s')
    print('\n'.join(dict.fromkeys(logs))[:6000]); b.close()

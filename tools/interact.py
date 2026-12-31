"""走一遍真实操作：首页 → 影片（暂停/跳章/拖动/静音/播完）→ 你的身体（换器官/拖分界线/改数字/继续与停下）→ 来源 → 返回"""
import sys, re, os
from playwright.sync_api import sync_playwright
SHIM = re.search(r'SHIM = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shoot.py'), encoding='utf-8').read(), re.S)[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--mute-audio']); pg = b.new_page(viewport=dict(width=1440, height=810)); pg.add_init_script(SHIM); er = []
    pg.on('console', lambda m: er.append(m.text[:300]) if m.type == 'error' else None); pg.on('pageerror', lambda e: er.append('PE ' + str(e)[:300]))
    pg.goto(sys.argv[1] + '?dev'); pg.wait_for_function('window.ready===true', timeout=60000); T = lambda: pg.evaluate('+__st.t.toFixed(2)'); ok = lambda n, c: print('通过' if c else '失败', n)
    pg.click('[data-open=sources]'); ok('来源弹窗', pg.is_visible('#sources')); pg.click('[data-close]'); ok('关闭弹窗', not pg.is_visible('#sources'))
    pg.click('.choice[data-go=alcohol]'); pg.wait_for_timeout(2500); a = T(); ok('自动播放', a > 1); pg.keyboard.press('Space'); pg.wait_for_timeout(200); a = T(); pg.wait_for_timeout(500); ok('空格暂停', T() == a)
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(300); ok('右键跳到第二章', pg.inner_text('#f-title') == '胃'); r = pg.locator('#line').bounding_box(); pg.mouse.click(r['x'] + r['width'] * .60, r['y'] + 15); pg.wait_for_timeout(2500); ok('点时间轴跳转', pg.inner_text('#f-title') in ('全身', '大脑')); pg.keyboard.press('m'); ok('静音', pg.evaluate("document.body.classList.contains('muted')")); pg.keyboard.press('m')
    pg.click('[data-act=play]'); pg.evaluate('__st.t = __films.alcohol.dur - 1.5'); pg.wait_for_function("document.body.classList.contains('ended')", timeout=20000); pg.wait_for_timeout(1500); ok('播完出现结束页', pg.is_visible('#end-t')); pg.click('#end [data-go=you]'); pg.wait_for_timeout(1500)
    ok('从酒进入默认看肝', pg.inner_text('#organs .on') == '肝'); pg.click('#organs [data-v=lungs]'); pg.locator('#cig').fill('20'); pg.locator('#cigY').fill('20'); ok('数字联动', '146,000' in pg.inner_text('#facts')); w = pg.locator('#wipe i').bounding_box(); pg.mouse.move(w['x'] + 24, w['y'] + 24); pg.mouse.down(); pg.mouse.move(w['x'] - 150, w['y'] + 24, steps=5); pg.mouse.up(); ok('拖动分界线', pg.evaluate('__st.wipe') < .52)
    pg.click('#go [data-v=on]'); pg.locator('#yrs').fill('1000'); ok('继续 30 年', '30 年' in pg.inner_text('#when')); pg.click('#go [data-v=stop]'); ok('停下 15 年', '15 年' in pg.inner_text('#when')); pg.locator('#alc').fill('100'); ok('戒断安全提示', pg.is_visible('#warn')); pg.mouse.move(900, 300); pg.mouse.wheel(0, -400); pg.wait_for_timeout(200); ok('滚轮缩放', pg.evaluate('__st.zoom') < 1)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(900); ok('Esc 回首页', pg.is_visible('#home h1')); print('错误', er[:6]); b.close()

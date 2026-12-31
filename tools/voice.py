"""逐句合成旁白 → public/audio/<章节>_<句>.mp3，并把每句时长写进 src/data/voice.json。
用 123_AI视频自动化 的 F5-TTS 环境运行；已有且文本没变的句子跳过。"""
import hashlib, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
AI = os.environ.get('F5_HOME', r'F:\我的编程项目\123_AI视频自动化'); sys.path.insert(0, AI); ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import numpy as np, soundfile as sf
from src import tts_f5 as T, config
OUT, META = os.path.join(ROOT, 'public/audio'), os.path.join(ROOT, 'src/data/voice.json'); os.makedirs(OUT, exist_ok=True)
S = json.load(open(os.path.join(ROOT, 'src/data/script.json'), encoding='utf-8')); old = json.load(open(META, encoding='utf-8')) if os.path.exists(META) else {}
force = set(sys.argv[1:]); jobs = [(f"{c['id']}_{i}", l.get('say', l['t'])) for J in S.values() for c in J for i, l in enumerate(c['lines'])]; ref, rt = T._resolve_voice(); T._get_model()


def one(j):
    k, t = j; h = hashlib.sha1(t.encode()).hexdigest()[:10]; f = os.path.join(OUT, k + '.mp3')
    if k not in force and old.get(k, {}).get('h') == h and os.path.exists(f): return k, old[k]
    w, sr = T._synth_one(t, ref, rt); a = np.abs(w); on = np.where(a > .02)[0]; w = w[max(0, on[0] - int(.04 * sr)):on[-1] + int(.12 * sr)]; w[:int(.01 * sr)] *= np.linspace(0, 1, int(.01 * sr)); w[-int(.05 * sr):] *= np.linspace(1, 0, int(.05 * sr)); tmp = f + '.wav'; sf.write(tmp, w, sr)
    subprocess.run([config.FFMPEG, '-y', '-loglevel', 'error', '-i', tmp, '-af', 'highpass=f=70,loudnorm=I=-18:TP=-2', '-ar', '44100', '-b:a', '80k', f], check=True); os.remove(tmp); print(k, round(len(w) / sr, 2), t, flush=True); return k, dict(h=h, d=round(len(w) / sr, 2), n=len(t))


with ThreadPoolExecutor(4) as p: r = dict(p.map(one, jobs))
json.dump(r, open(META, 'w', encoding='utf-8'), ensure_ascii=False, indent=0); print('总长', round(sum(x['d'] for x in r.values())), '秒；语速异常：', [k for k, x in r.items() if not 3.2 < x['n'] / x['d'] < 7.5])

# 一口之后

一口烟、一口酒进入身体以后发生了什么。用真实解剖模型做的三维影片，加一个可以输入自己烟龄、酒龄的“你的身体”。

在线观看：<https://liyucheng1997.github.io/520_lab-one-puff-one-sip/>

- **吸一口烟**（2 分 30 秒，9 章）：口腔 → 支气管 → 纤毛 → 肺泡 → 血红蛋白 → 突触 → 冠状动脉 → DNA → 留下的
- **喝一口酒**（2 分 08 秒，8 章）：食管 → 胃 → 小肠绒毛 → 肝细胞 → 全身动脉 → 大脑 → DNA → 留下的
- **你的身体**：肺、肝、心脏、动脉、大脑，左边“从未开始”，右边是你；可以往后推演“继续”或“从今天停下”

操作：空格暂停，← → 换章，M 静音，Esc 返回；任何时候都能拖动画面转视角、滚轮缩放，时间轴可以随意拖。

## 运行

```bash
npm install
npm run dev       # http://localhost:5520
npm run build     # 产物在 dist/，可放到任何静态托管
```

## 结构

| 位置 | 内容 |
| --- | --- |
| `src/core/engine.js` | 渲染管线：MSAA HDR → 景深 → 下潜转场 / 左右对比 → 辉光 → 调色 |
| `src/core/glsl.js` | “湿组织”材质：程序化凹凸、水膜、近似次表面散射 |
| `src/sets/` | 十二个场景。`body` 是真实人体，其余为细胞与分子尺度，全部由代码生成 |
| `src/film.js` | 分镜。每个镜头都是“时间 → 画面”的纯函数，所以能随意拖动和倒退 |
| `src/you.js` | 累计量 → 器官外观与数字的换算 |
| `src/data/script.json` | 台本；`voice.json` 是每句旁白的时长，镜头长度由它决定 |
| `tools/build_body.py`、`compress.mjs` | 从 Z-Anatomy 重建结果抽取器官，在肺叶、肝脏内部生长支气管树与门静脉树，再减面压缩（依赖 233 号项目的中间文件，产物已在 `public/models/`） |
| `tools/build_alveoli.py` | 肺泡囊建模 |
| `tools/voice.py` | 旁白合成。改了台本后重跑，只会重录改过的句子 |
| `tools/film_sheet.py`、`live.py`、`interact.py` | 逐镜头截图、真实播放测帧率、整套交互测试 |

## 数据说明

数字来源列在网页的“数据与模型来源”里。颜色、速度、分子大小经过夸张，便于看清；“你的身体”的外观是趋势示意，不是诊断。

## 许可

人体模型来自 [Z-Anatomy](https://github.com/Z-Anatomy) / BodyParts3D（DBCLS），**CC BY-SA 4.0**。`public/models/` 是其衍生作品，沿用同一许可。

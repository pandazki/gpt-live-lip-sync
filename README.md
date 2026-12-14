# GPT Live Lip Sync

在浏览器里用声音驱动 2D 角色说话、挑眉和点头。支持本地音频和 GPT-Live 1.1 实时通话。

[运行](#运行) · [局部动作](#局部动作) · [添加新动作](#让星星笑着举手) · [换角色](#换角色)

https://github.com/user-attachments/assets/04a06a00-013a-4a13-b8d2-57ddadd89d9a

[小岚和星星 · 36 秒有声演示](https://github.com/pandazki/gpt-live-lip-sync/raw/refs/heads/main/docs/demo.mp4) · 第 21 秒起同框。Kokoro 配音，口型由声音驱动，换角和指定动作按脚本编排。

## 口型一览

![卷发女孩和毛绒星星的八张连续对话截图](docs/overview.png)

## 局部动作

![同一套动作配置。女孩和星星依次挑眉、眨眼，最后女孩的耳环和星星的顶角一起摆动。](docs/parts.webp)

[女孩](public/characters/clay/character.json)和[星星](public/characters/star/character.json)共用一套动作。把驱动和图上的区域配成一对，写进 `character.json` 的 `parts` 数组。

| 驱动 | 什么时候动 | 可以用在哪 |
| --- | --- | --- |
| `accent` | 角色说话时出现重音 | 挑眉、竖耳朵 |
| `blink` | 定时眨眼，优先选说话的停顿 | 双眼、眼皮 |
| `swing` | 头部偏转后，部位跟着摆动再回落 | 耳环、星尖、发梢 |
| `breath` | 随呼吸起伏 | 围巾、胸前挂件 |
| `smile` | 切换笑脸 | 眼角、脸颊、举手 |
| `manual` | 点按钮或用代码触发 | 眨一只眼、打招呼 |

视频前半段，角色停顿后说到重音时会轻轻点头，带动耳环（约 1 秒、9 秒）和星尖（约 15 秒）。第 21 秒起的同框动作按脚本触发。

### 让星星笑着举手

![左边是默认星星，右边的星星在微笑时还会举起画面右侧的角。](docs/raise.webp)

在[星星配置](public/characters/star/character.json)的 `parts` 数组末尾追加下面的对象。刷新页面，打开「举手」旁的开关，点「换个笑脸」。同一个 `smile` 信号会同时带动嘴角和画面右侧的星角。

<details>
<summary>展开「举手」配置</summary>

```json
{
  "id": "raise",
  "label": "举手",
  "driver": "smile",
  "regions": [{
    "rect": [1016, 336, 220, 284],
    "feather": [104, 178],
    "pivot": [994, 582],
    "move": [0, -57],
    "rotate": -12
  }]
}
```

`rect` 选中底图上的区域，`feather` 让边缘平滑过渡。`pivot` 是旋转中心，`move` 和 `rotate` 决定抬多高、转几度。换一张图需要重测坐标，见[动作区域和挂点](.agents/skills/make-lip-sync-character/references/parts.md)。

</details>

## 运行

```sh
git clone https://github.com/pandazki/gpt-live-lip-sync.git
cd gpt-live-lip-sync
npm ci
npm start
```

需要 Node.js 22.9+。打开 [同框对比](http://127.0.0.1:8890/?character=clay&with=star)，点「摆动」看耳环和星尖。点「播放对话」，同一条音轨会同时驱动两个角色。本地试听无需密钥。

也可以单独试 [卷发女孩](http://127.0.0.1:8890/?character=clay) 或 [毛绒星星](http://127.0.0.1:8890/)。点动作名称预览一次，旁边的开关控制自动播放。局部动作需要 WebGL 2。

要实时通话，复制 `.env.example` 为 `.env`，填入 `OPENAI_API_KEY` 后重启。通话会将麦克风音频发给 OpenAI，按时长计费。

## 换角色

在 Codex 里附上参考图，用 [`$make-lip-sync-character`](.agents/skills/make-lip-sync-character/SKILL.md) 制作无嘴底图和六个嘴型，按参考图标出眼睛、眉毛和配饰的位置。

<p>
  <img src="public/characters/clay/body.png" alt="卷发女孩的无嘴底图" width="36%">
  <img src="public/characters/clay/mouths.png" alt="静止、抿嘴、半开、大开、圆口、微笑六种嘴型" width="58%">
</p>

[MIT](LICENSE)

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

在 Codex 里打开仓库，附上参考图，把下面这段话发给[角色制作 Skill](.agents/skills/make-lip-sync-character/SKILL.md)。

> 用 `$make-lip-sync-character` 把这张图做成角色 `momo`。保留原画风，配好口型、头动、呼吸和眨眼。根据图里的眉毛、耳朵或配饰加上合适的动作。和星星用同一段声音试听，给我预览链接。

![两行分别是女孩和星星。前三列展示无嘴底图、六格口型和按配置标出的动作区域，最后一列用同一段 Juni 录音驱动两个角色。](docs/character-kit.webp)

每个角色只需在 `public/characters/<id>/` 下放三个文件。两个角色可以共用同一段[语音](public/audio/juni.wav)和同一套动作。

| 文件 | 换图时要做什么 | 示例 |
| --- | --- | --- |
| `body.png` | 去掉嘴和嘴的投影，保留眼睛、眉毛和配饰 | [女孩](public/characters/clay/body.png) · [星星](public/characters/star/body.png) |
| `mouths.png` | 按原画风做静止、抿嘴、半开、大开、圆口、微笑六格 | [女孩](public/characters/clay/mouths.png) · [星星](public/characters/star/mouths.png) |
| `character.json` | 按新底图重测嘴的位置和宽度、头部转轴、[动作区域和挂点](.agents/skills/make-lip-sync-character/references/parts.md) | [女孩](public/characters/clay/character.json) · [星星](public/characters/star/character.json) |

女孩用 `head.lockY` 让肩膀在点头时保持稳定。星星没有肩膀，可以省略这条线。两者共用 `swing`，女孩的挂点在两侧耳垂，星星的转轴在顶角根部。

假设新角色的目录名是 `momo`，运行 `npm run character -- check momo` 检查素材。启动服务后，用 `/?character=momo` 单独预览，或用 `/?character=momo&with=star` 和星星同框。

[MIT](LICENSE)

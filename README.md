# GPT Live Lip Sync

在浏览器里用声音驱动 2D 角色的口型。支持本地音频和 GPT-Live 1.1 实时通话。

https://github.com/user-attachments/assets/3e185f64-3dcd-47ed-a2c2-aa95390ede07

[给小猫起名字 · 20 秒有声演示](https://github.com/pandazki/gpt-live-lip-sync/raw/refs/heads/main/docs/demo.mp4) · 对话为 AI 合成，两个角色都用 Juni 回答。

## 口型一览

![卷发女孩和毛绒星星的八张连续对话截图](docs/overview.png)

## 运行

```sh
git clone https://github.com/pandazki/gpt-live-lip-sync.git
cd gpt-live-lip-sync
npm ci
npm start
```

需要 Node.js 22.9+。打开 [卷发女孩](http://127.0.0.1:8890/?character=clay) 或 [毛绒星星](http://127.0.0.1:8890/)，本地试听无需密钥。点「播放对话」试试，可分别开关「说话头动」和「待机呼吸」。

要实时通话，复制 `.env.example` 为 `.env`，填入 `OPENAI_API_KEY` 后重启。通话会将麦克风音频发给 OpenAI，按时长计费。

## 换角色

在 Codex 里附上参考图，用 [`$make-lip-sync-character`](.agents/skills/make-lip-sync-character/SKILL.md) 制作无嘴底图和六个嘴型，按角色体形配置头动与呼吸。

[人像配置](public/characters/clay/character.json) · [星星配置](public/characters/star/character.json)

<p>
  <img src="public/characters/clay/body.png" alt="卷发女孩的无嘴底图" width="36%">
  <img src="public/characters/clay/mouths.png" alt="静止、抿嘴、半开、大开、圆口、微笑六种嘴型" width="58%">
</p>

[MIT](LICENSE)

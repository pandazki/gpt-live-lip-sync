# GPT Live Lip Sync

给一只天生皱眉的毛绒星星配上声音。只让嘴动，眉毛和脑袋一起留在原位。

Real-time lip sync for 2D mascots in the browser. Try the bundled voices offline, connect GPT-Live, or [make your own character](.agents/skills/make-lip-sync-character/SKILL.md).

https://github.com/user-attachments/assets/93da5e57-35e0-4e46-a623-276a8b74e596

[播放或下载有声 MP4 · 10 秒](https://github.com/pandazki/gpt-live-lip-sync/raw/refs/heads/main/docs/demo.mp4) · [角色制作 Skill](.agents/skills/make-lip-sync-character/SKILL.md) · [示例角色包](public/characters/star)

录屏用的是 **Juni**。画面来自浏览器，声音来自预先录好的 GPT-Live 1.1 合成语音，口型由浏览器在播放时实时计算。后半段点了「换个笑脸」。

## 先听听看

使用 Node.js 22.9 或更高版本。在项目根目录运行以下命令。

```sh
git clone https://github.com/pandazki/gpt-live-lip-sync.git
cd gpt-live-lip-sync
npm ci
npm start
```

打开 **[127.0.0.1:8890](http://127.0.0.1:8890/)**。安装依赖后，以下功能可以离线使用，无需 API 密钥。

- **试听声音** 用同样的两句话比较 Juni、Coral 和 Harema。每次切换都会从头试听。
- **播放对话** 听小岚说说它为什么老皱眉。提问使用设备上可用的本地普通话语音，没有合适的声音时显示问题字幕。只有回答驱动嘴型。
- **选本地音频试听** 选择浏览器能解码的两分钟以内的音频。文件在当前页面解码，不上传。清晰的单人干声效果最好。

## 换成自己的角色

在 Codex 中打开这个仓库，附上一张你有权使用的正面角色图，调用项目自带的 [`$make-lip-sync-character`](.agents/skills/make-lip-sync-character/SKILL.md)。

> 用 $make-lip-sync-character 把这只小怪兽做成可说话的角色。保留毛边和不高兴的眉毛，做一张无嘴底图和六个同材质的嘴型。导入后用 Juni 试听，给我预览地址。

Skill 包含 [生图提示词和修复方法](.agents/skills/make-lip-sync-character/references/prompts.md) 以及导入脚本。生图需要可用的图像生成工具。已有 PNG 的话，可以直接导入。

| 文件 | 规格 |
| --- | --- |
| [body.png](public/characters/star/body.png) | 无嘴底图，正方形透明 PNG，边长 1024 至 4096 像素 |
| [mouths.png](public/characters/star/mouths.png) | 1536 × 1024 透明图集，三列两排，每格 512 × 512。上排为静止、抿嘴、半开，下排为大开、圆口、微笑 |
| [character.json](public/characters/star/character.json) | 标题和静止嘴的中心 x、y、可见宽度。以底图左上角为原点，单位为底图像素 |

例如，要把 1536 像素底图上的嘴放在 (768, 1000)，宽度设为 246 像素，可以运行下面的命令。请换成自己的文件和测量值。

```sh
npm run character -- add mochi work/mochi/body.png work/mochi/mouths.png 768 1000 246 "麻薯"
npm run character -- check mochi
```

如果有六张独立嘴型，把图集路径换成包含 `rest.png`、`pressed.png`、`mid.png`、`open.png`、`round.png` 和 `smile.png` 的目录。导入器支持边长为 512、1024 或 2048 像素的正方形分图，按顺序打包并检查轮廓。已有角色不会被覆盖。

打开 [/?character=mochi](http://127.0.0.1:8890/?character=mochi)。位置不合适时修改新角色目录中的 `character.json` 后刷新。换图会更新画面和标题，演示语音和通话人设保持原样。**通过检查后仍需目测画风和位置**，尤其是嘴边的清晰度、绒毛密度和阴影。

## 实时通话

1. 准备用于 GPT-Live 1.1 的 OpenAI API 密钥和可用额度。第一次配置时将 `.env.example` 复制为 `.env`，在本机编辑器中填写 `OPENAI_API_KEY`。也可以直接使用环境变量。
2. 重启 `npm start`。选择音色，点「开始实时通话」，允许麦克风访问。
3. 试着问「小岚，你干嘛老是皱着眉头啊？」再说「那我先睡了，你呢？」

实时模式通过本机 Node 服务把麦克风声音转发给 OpenAI，会产生 API 费用。服务只监听 `127.0.0.1`，每次限一通、最长两分钟。密钥留在服务端。`.env` 已被 Git 忽略。请勿把开发服务器直接暴露到公网。

## 口型怎么动

1. [声音分析](public/wool-voice.js) 每 10 毫秒处理一次 24 kHz 单声道样本。能量、频带分布和高频噪声共同控制开合、圆唇和横向拉伸。
2. [播放调度](public/wool-app.js) 用 Web Audio 的时钟对齐声音和口型。利用已排队的音频平滑短促切换，停顿时嘴会合上。
3. [嘴部渲染](public/wool-stage.js) 从六张透明贴片提取上下轮廓，用 WebGL 2 在同一张网格上混合形状与纹理。缺少 WebGL 2 时回退到 Canvas 2D 切帧，过渡会更明显。

这是一套独立实现的声音特征驱动方案，无需人脸关键点、音素标注或模型权重。音乐、多人重叠说话也可能触发嘴型。当前适合正脸、单片实心嘴的角色，侧脸、镂空线框和分离式鸟喙需要重新设计嘴部。

```sh
npm test
npm run character -- check star
```

## 许可

[MIT](LICENSE) · 示例角色素材由 AI 辅助制作，演示中的角色语音为 AI 合成。请在分享自己的角色包之前确认参考图和音频的使用权限。

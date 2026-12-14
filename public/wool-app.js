import { HeadPose } from "./head-motion.js";
import { Plush } from "./wool-stage.js";
import { VoiceTrack } from "./wool-voice.js";
const el = (id) => document.getElementById(id),
  set = (id, msg) => {
    if (el(id).textContent !== msg) el(id).textContent = msg;
  };
const options = ["sample", "chat", "live", "choose"];
let actors,
  run,
  liveEnabled = false,
  cheer = 0,
  smile = false,
  amount = Number(el("amount").value) / 100,
  last = 0,
  prev = 0;
const pose = new HeadPose();
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
function motionSwitch(button, onChange = () => {}) {
  const on = () => button.getAttribute("aria-checked") === "true";
  const set = (value) => {
    button.setAttribute("aria-checked", String(value));
    onChange(value);
  };
  set(!reduceMotion.matches);
  reduceMotion.addEventListener("change", (e) => set(!e.matches));
  button.onclick = () => set(!on());
  return on;
}
const motion = motionSwitch(el("motion")),
  breathing = motionSwitch(el("breathing"));

// Compare any two installed characters with one audio clock and one set of cues.
function partControls(actors) {
  const container = el("parts");
  const groups = new Map();
  for (const actor of actors) {
    if (!actor.parts) continue;
    for (const part of actor.rig.parts) {
      const key =
        actors.length > 1 && part.driver !== "manual" ? part.driver : part;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...part, motion: actor.parts });
    }
  }
  container.hidden = !groups.size;
  for (const group of groups.values()) {
    const labels = [...new Set(group.map((p) => p.label))];
    const label =
      labels.length > 1 && group[0].driver === "swing"
        ? "摆动"
        : labels.join(" / ");
    const item = document.createElement("div");
    item.className = "part";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.textContent = label;
    trigger.title = "预览" + labels.join("和");
    trigger.setAttribute("aria-label", trigger.title);
    trigger.onclick = () => group.forEach((p) => p.motion.preview(p.id));
    item.append(trigger);
    container.append(item);
    if (group[0].driver === "manual") continue;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "motion-toggle";
    toggle.title = "自动" + label;
    toggle.setAttribute("aria-label", toggle.title);
    toggle.setAttribute("role", "switch");
    toggle.append(document.createElement("span"));
    motionSwitch(toggle, (value) =>
      group.forEach((p) => p.motion.enable(p.id, value)),
    );
    item.append(toggle);
  }
}
const rest = { open: 0, level: 0, hiss: 0, wide: 0, round: 0 };
// Keep the last displayed mouth for a brief release on an abrupt stop.
let expression = rest,
  release = null;
const takes = {
  juni: {
    name: "Juni",
    friend: "friend",
    previewAt: 10.3,
    lines: [
      [
        0,
        3.97,
        "哎，我昨天领养了只小猫，你帮我起个名呗。",
        "行啊，它长什么样啊？",
      ],
      [
        6.34,
        10.6,
        "全身都是白的，就脑袋顶上有一小撮黑毛。",
        "嗯……那叫芝麻怎么样？",
      ],
      [12.7, 15.1, "可我家狗就叫芝麻呀。", "哈，那就叫汤圆呗。"],
      [17.62, 17.62, "可我家狗就叫芝麻呀。", "芝麻，汤圆，正好一对儿。"],
    ],
  },
  coral: {
    name: "Coral",
    lines: [
      [
        0,
        4,
        "今天忙了一天，能夸我两句吗？",
        "当然可以呀，你已经很努力了。今天的你也超级值得被夸。",
      ],
    ],
  },
  harema: {
    name: "Harema",
    lines: [
      [
        0,
        4,
        "今天忙了一天，能鼓励我一下吗？",
        "当然啦，你已经做得很好了。现在只要放轻松就好。",
      ],
    ],
  },
};
// Other examples can use an installed Mandarin voice for the opening line.
// Only the character's track drives the mouth and head.
window.speechSynthesis?.getVoices();
function sayQuestion(r, line) {
  const synth = window.speechSynthesis;
  const voice = synth
    ?.getVoices()
    .find((v) => v.localService && /^zh[-_]CN/i.test(v.lang));
  if (!voice) return;
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = 1.08;
  synth.speak(utterance);
  r.speaking = true;
}
let selection = "juni";
const choices = [...document.querySelectorAll("[data-voice]")];
for (const btn of choices)
  btn.onclick = () => {
    if (run?.kind === "live" || run?.kind === "choose") return;
    if (run) stop();
    selection = btn.dataset.voice;
    choices.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    set("vname", takes[selection].name);
    replay("sample");
  };
const note = el("note").textContent;

const captions = (q, a) => {
  set("question", q);
  set("answer", a);
};
function buttons() {
  document.body.classList.toggle("on", !!run);
  for (const b of choices)
    b.disabled = !actors || run?.kind === "live" || run?.kind === "choose";
  for (const key of options) {
    const active = run?.kind === key;
    el(key).disabled =
      !actors || (!!run && !active) || (key === "live" && !liveEnabled);
    el(key).classList.toggle("active", active);
    set(
      key,
      active
        ? key === "live"
          ? "结束通话"
          : "■　停止"
        : {
            sample: "▶　试听声音",
            chat: "播放对话",
            live: liveEnabled ? "开始实时通话" : "实时通话未启用",
            choose: "选本地音频试听",
          }[key],
    );
  }
}
async function status() {
  const data = await fetch("/status")
    .then((r) => r.json())
    .catch(() => ({}));
  liveEnabled = !!data.live;
  buttons();
  set(
    "note",
    liveEnabled
      ? note
      : "本地试听无需密钥。需要实时通话时，在本机的 .env 文件中设置 OPENAI_API_KEY 后重启服务。",
  );
  return data;
}
function stop(message = "准备好了") {
  const r = run;
  if (!r) return;
  if (expression.level > 0) release = { from: expression, elapsed: 0 };
  run = null;
  clearTimeout(r.timer);
  if (r.speaking) window.speechSynthesis.cancel();
  if (r.ws?.readyState === 1) r.ws.send("stop");
  if (r.ws && r.ws.readyState < 2) r.ws.close();
  r.stream?.getTracks().forEach((t) => t.stop());
  r.ctx.close().catch(() => {});
  set("state", message);
  buttons();
}
function begin(kind) {
  if (run) {
    stop();
    return;
  }
  const ctx = new AudioContext({
    sampleRate: 24000,
    latencyHint: "interactive",
  });
  ctx.resume();
  run = { kind, ctx, track: new VoiceTrack(), at: Infinity, until: 0 };
  set("state", "正在准备");
  set("clock", "00:00");
  buttons();
  return run;
}
function schedule(r, buffer, at, level = 1, analyze = true, offset = 0) {
  const node = r.ctx.createBufferSource(),
    gain = r.ctx.createGain();
  gain.gain.value = level;
  node.buffer = buffer;
  if (analyze) r.track.append(buffer.getChannelData(0), at, level);
  node.connect(gain).connect(r.ctx.destination);
  node.start(at, offset);
  return at + buffer.duration - offset;
}
async function replay(kind, file) {
  const r = begin(kind);
  if (!r) return;
  try {
    const load = async (n) => {
      const res = await fetch("./audio/" + n + ".wav");
      if (!res.ok) throw Error("Missing audio");
      const buf = await res.arrayBuffer();
      return r.ctx.decodeAudioData(buf);
    };
    const take = takes[selection];
    const [a, friend] = file
      ? [await r.ctx.decodeAudioData(await file.arrayBuffer())]
      : await Promise.all([
          load(selection),
          take.friend ? load(take.friend) : null,
        ]);
    if (r !== run) return;
    if (a.duration > 120) throw Error("音频请控制在两分钟以内");
    const gain = file ? 1 : 1.1;
    const offset = kind === "sample" ? take.previewAt || 0 : 0;
    const delay = kind === "chat" && !friend ? take.lines[0][1] : 0;
    // Analyze the complete response track so seeking to the preview preserves timing.
    r.track.append(a.getChannelData(0), 0, gain);
    r.at = r.ctx.currentTime + 0.1;
    r.track.origin = r.at + delay - offset;
    r.take = take;
    r.offset = offset;
    schedule(r, a, r.at + delay, gain, false, offset);
    if (friend) schedule(r, friend, r.at, gain, false, offset);
    if (delay) sayQuestion(r, take.lines[0][2]);
    if (file) {
      captions("本地音频", file.name);
      set("name", file.name);
    }
    set("state", file ? "本地试听" : "AI 语音回放");
    r.timer = setTimeout(
      () => {
        if (run === r) stop("播放完毕");
      },
      (a.duration - offset + delay) * 1000 + 300,
    );
  } catch (e) {
    if (run === r)
      stop(e.message.startsWith("音频请") ? e.message : "音频无法播放");
  }
}
async function live() {
  const r = begin("live");
  if (!r) return;
  try {
    const state = await status();
    if (run !== r) return;
    if (!state.live || state.active) {
      stop(state.active ? "上一通还在结束，请稍后再试" : "本地授权过期");
      return;
    }
    set("state", "等待麦克风授权");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        autoGainControl: true,
        noiseSuppression: true,
      },
    });
    if (run !== r) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    r.stream = stream;
    await r.ctx.audioWorklet.addModule("capture.js");
    if (run !== r) return;
    const mic = new AudioWorkletNode(r.ctx, "capture"),
      mute = r.ctx.createGain();
    mute.gain.value = 0;
    r.ctx
      .createMediaStreamSource(stream)
      .connect(mic)
      .connect(mute)
      .connect(r.ctx.destination);
    set("state", "正在连接");
    const ws = (r.ws = new WebSocket(
      "ws://" + location.host + "/live/" + selection,
    ));
    ws.binaryType = "arraybuffer";
    mic.port.onmessage = ({ data }) => {
      if (
        r === run &&
        Number.isFinite(r.at) &&
        ws.readyState === 1 &&
        ws.bufferedAmount < 65536
      )
        ws.send(data);
    };
    r.timer = setTimeout(() => {
      if (run === r) stop("未能接通");
    }, 17500);
    const partial = {};
    ws.onmessage = ({ data }) => {
      if (r !== run) return;
      if (typeof data === "string") {
        const { type, value } = JSON.parse(data);
        if (type === "ready") {
          r.at = r.ctx.currentTime;
          clearTimeout(r.timer);
          set("state", "通话中");
          captions("现在可以说话了", "我在听。");
          r.timer = setTimeout(() => {
            if (run === r) stop("已达两分钟");
          }, 119000);
        } else if (type === "in" || type === "out") {
          const now = performance.now(),
            line = partial[type];
          const next = (
            (line && now - line.at < 2100 ? line.text : "") + value
          ).slice(-42);
          partial[type] = { text: next, at: now };
          set(type === "in" ? "question" : "answer", next);
        } else if (type === "end") stop(value);
        return;
      }
      const pcm = new Int16Array(data),
        buffer = r.ctx.createBuffer(1, pcm.length, 24000);
      buffer.copyToChannel(
        Float32Array.from(pcm, (x) => x / 32768),
        0,
      );
      let t = r.ctx.currentTime;
      if (r.until < t + 0.012) r.until = t + 0.15;
      r.until = schedule(r, buffer, r.until);
    };
    ws.onerror = ws.onclose = () => {
      if (run === r) stop("连接已关闭");
    };
    stream.getAudioTracks()[0].onended = () => {
      if (run === r) stop("麦克风已断开");
    };
  } catch (e) {
    if (run === r)
      stop(e.name === "NotAllowedError" ? "请授权麦克风" : "连接失败");
  }
}
el("sample").onclick = () => replay("sample");
el("chat").onclick = () => replay("chat");
el("live").onclick = live;
el("choose").onclick = () => {
  if (run) stop();
  else el("file").click();
};
el("file").onchange = () => {
  const file = el("file").files[0];
  if (file) replay("choose", file);
  el("file").value = "";
};
el("amount").oninput = (e) => {
  amount = e.target.value / 100;
  set("value", e.target.value + "%");
};
el("mood").onclick = () => {
  smile = !smile;
  el("mood").setAttribute("aria-pressed", String(smile));
  set("mood", smile ? "换回小臭脸" : "换个笑脸");
};
addEventListener("pagehide", () => stop());
const bars = el("bars").getContext("2d"),
  wave = new Array(90).fill(0);
function loop(ms) {
  requestAnimationFrame(loop);
  const r = run,
    dt = Math.min(0.08, (ms - last) / 1000);
  last = ms;
  if (!actors) return;
  const time = r ? r.ctx.currentTime : 0;
  let s = r ? r.track.sample(time) : rest;
  if (release) {
    release.elapsed += dt;
    const t = Math.min(1, release.elapsed / 0.13);
    const blend = t * t * (3 - 2 * t);
    const next = {};
    for (const key of Object.keys(rest))
      next[key] = release.from[key] * (1 - blend) + s[key] * blend;
    s = next;
    if (t === 1) release = null;
  }
  expression = s;
  cheer += (Number(smile) - cheer) * (1 - Math.exp(-dt / 0.078));
  if (Math.abs(cheer - Number(smile)) < 0.001) cheer = Number(smile);
  const head = actors.some((actor) => actor.present && actor.rig.head);
  const cue = r ? r.track.pose(time) : null;
  const target = head && motion() ? cue : null;
  pose.update(target, dt, s.level > 0.06, head && breathing());
  for (const actor of actors) {
    actor.paint(
      s,
      amount,
      cheer,
      actor.rig.head ? pose : null,
      dt,
      cue?.pitch ?? 0,
    );
  }
  if (r && Number.isFinite(r.at)) {
    const t = Math.max(0, time - r.at);
    set(
      "clock",
      String(Math.floor(t / 60)).padStart(2, "0") +
        ":" +
        String(Math.floor(t % 60)).padStart(2, "0"),
    );
    if (r.kind === "chat" || r.kind === "sample") {
      const position = t + r.offset;
      const lines = r.take.lines;
      const line = lines.findLast((l) => l[0] <= position) || lines[0];
      const listening =
        position < line[1] && (r.kind === "chat" || r.take.friend);
      if (!listening && r.speaking) {
        window.speechSynthesis.cancel();
        r.speaking = false;
      }
      captions(
        r.offset && line === lines[1] ? "给小猫起个名字？" : line[2],
        listening ? "我在听。" : line[3],
      );
    }
  }
  if (ms - prev < 25) return;
  prev = ms;
  wave.shift();
  wave.push(s.level);
  bars.clearRect(0, 0, 900, 80);
  wave.forEach((v, i) => {
    let h = 5 + v * 62;
    bars.fillStyle = v > 0.015 ? "#454c95" : "#c4c6d8";
    bars.beginPath();
    bars.roundRect(i * 10, (80 - h) / 2, 5, h, 3);
    bars.fill();
  });
}
async function boot() {
  try {
    const params = new URLSearchParams(location.search);
    const main = params.get("character") || "star",
      other = params.get("with");
    const ids = other ? [main, other] : [main];
    const stage = el("actor").parentNode;
    stage.classList.toggle("pair", !!other);
    const pair = el("compare");
    pair.href = other
      ? "?character=" + encodeURIComponent(main)
      : "?character=" +
        encodeURIComponent(main) +
        "&with=" +
        (main === "star" ? "clay" : "star");
    pair.textContent = other ? "单独预览" : "同框对比";
    actors = await Promise.all(
      ids.map(async (id, i) => {
        const target = i ? el("actor").cloneNode(false) : el("actor");
        if (i) {
          target.removeAttribute("id");
          stage.append(target);
        }
        const actor = await Plush.create(target, id);
        actor.target.setAttribute("aria-label", actor.rig.name);
        return actor;
      }),
    );
    const title = actors.map((a) => a.rig.name).join(" × ");
    document.querySelector("h1").textContent = title;
    document.title = title + " · GPT Live Lip Sync";
    el("motion").hidden = el("breathing").hidden = !actors.some(
      (a) => a.present && a.rig.head,
    );
    partControls(actors);
    await status();
    set("state", "准备好了");
    requestAnimationFrame(loop);
  } catch (e) {
    set("state", "素材载入失败");
    set("answer", e.message);
    console.error(e);
  }
}
boot();

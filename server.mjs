import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import WS, { WebSocketServer } from "ws";
const port = Number(process.env.PORT || 8890);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("Invalid PORT");
const host = "127.0.0.1:" + port;
const types = {
  json: "application/json",
  html: "text/html; charset=utf-8",
  css: "text/css",
  js: "text/javascript",
  png: "image/png",
  wav: "audio/wav",
};
export function serve(key = "") {
  let active = false;

  function available() {
    return Boolean(key);
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; connect-src 'self' ws://" +
        host +
        "; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'",
    );
    res.setHeader("Cache-Control", "no-store");
    const url = req.url.split("?")[0];
    if (req.headers.host !== host || req.method !== "GET") {
      res.writeHead(403);
      res.end();
      return;
    }
    if (url === "/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ live: available(), active }));
      return;
    }
    const file = url === "/" ? "/index.html" : url;
    const type = types[file.split(".").pop()];
    const allowed =
      /^\/(?:index\.html|[a-z-]+\.(?:js|css)|audio\/[a-z-]+\.wav|characters\/[a-z0-9][a-z0-9-]{0,47}\/(?:character\.json|body\.png|mouths\.png))$/;
    if (!allowed.test(file) || !type) {
      res.writeHead(404);
      res.end();
      return;
    }
    try {
      let data = await readFile(new URL("./public" + file, import.meta.url));
      res.writeHead(200, {
        "Content-Type": type,
        "Content-Length": data.length,
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  const hub = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false,
  });
  server.on("upgrade", (r, s, head) => {
    if (
      !available() ||
      active ||
      !["/live", "/live/juni", "/live/coral", "/live/harema"].includes(r.url) ||
      r.headers.host !== host ||
      r.headers.origin !== "http://" + host
    ) {
      s.destroy();
      return;
    }
    hub.handleUpgrade(r, s, head, (client) => {
      active = true;
      const upstream = new WS("wss://api.openai.com/v1/live/sessions", {
        headers: { Authorization: "Bearer " + key },
        perMessageDeflate: false,
        handshakeTimeout: 12000,
      });
      let started = false,
        closing = false,
        killer;
      const emit = (type, value) => {
        if (client.readyState === 1)
          client.send(JSON.stringify({ type, value }));
      };
      const send = (x) => {
        if (upstream.readyState === 1) upstream.send(JSON.stringify(x));
      };
      const stop = (msg) => {
        if (closing) return;
        closing = true;
        clearTimeout(limit);
        if (msg) emit("end", msg);
        if (upstream.readyState === 1 && started) {
          send({ type: "session.close" });
          killer = setTimeout(() => upstream.terminate(), 15000);
        } else upstream.terminate();
      };
      const limit = setTimeout(
        () => stop("本轮已达 2 分钟，通话已结束。"),
        120000,
      );
      upstream.on("open", () =>
        send({
          type: "session.start",
          session: {
            model: "gpt-live-1.1",
            instructions:
              "你是小岚，负责值夜班的毛绒星星，天生倒八字眉，嘴硬心软。说地道的大陆普通话。声线年轻、偏中音，松弛清爽，带一点少年气。语调微微偏低，句尾下收，像个酷酷的年轻朋友。冷幽默要一本正经，笑点之前稍稍停顿。晚安时声音轻一点，藏着温柔。不要撒娇、卖萌、嗲声、拖长音或播音腔。不讽刺用户。等对方说完再答，通常只说一两句。朋友难过时收起玩笑，认真听。问你为何皱眉时只说“我没生气。这眉毛是缝上去的。出厂设置。”说要睡了再问你呢时只说“你睡吧。我值夜班，负责把噩梦拦在门外。”说完就停。其他场景自然发挥，不重复示例。不使用任何工具。",
            audio: {
              format: { type: "audio/pcm", rate: 24000 },
              output: { voice: r.url.split("/")[2] || "juni" },
            },
            delegation: { type: "client" },
          },
        }),
      );
      upstream.on("message", (raw) => {
        let e = JSON.parse(raw);
        if (e.type === "session.closed") {
          clearTimeout(limit);
          emit("usage", e.usage?.seconds);
          upstream.close();
          return;
        }
        if (closing) return;
        switch (e.type) {
          case "session.started":
            started = true;
            emit("ready", e.session?.model);
            break;
          case "session.output_audio.delta":
            if (client.readyState === 1)
              client.send(Buffer.from(e.delta, "base64"));
            break;
          case "session.input_transcript.delta":
            emit("in", e.delta);
            break;
          case "session.output_transcript.delta":
            emit("out", e.delta);
            break;
          case "error":
            stop("Live 请求失败，请检查额度和模型权限。");
            break;
        }
      });
      upstream.on("error", () => stop("无法连接 OpenAI，请检查网络和密钥。"));
      upstream.on("close", () => {
        clearTimeout(killer);
        clearTimeout(limit);
        active = false;
        if (client.readyState === 1) client.close();
      });
      client.on("message", (data, binary) => {
        if (!binary) {
          if (data.toString() === "stop") stop();
          return;
        }
        if (started && !closing && data.length === 960)
          send({
            type: "session.input_audio.append",
            audio: data.toString("base64"),
          });
      });
      client.on("error", () => stop());
      client.on("close", () => stop());
    });
  });
  server.listen(port, "127.0.0.1", () =>
    console.log(
      "http://" + host + "  " + (available() ? "可通话" : "本地回放"),
    ),
  );
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const key = process.env.OPENAI_API_KEY?.trim() || "";

  serve(key);
}

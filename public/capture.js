class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Int16Array(480);
    this.pos = 0;
  }
  process(inputs) {
    let channel = inputs[0][0];
    if (channel)
      for (let v of channel) {
        this.buf[this.pos++] = Math.max(
          -32768,
          Math.min(32767, Math.round(v * 32768)),
        );
        if (this.pos === 480) {
          this.port.postMessage(this.buf.buffer, [this.buf.buffer]);
          this.buf = new Int16Array(480);
          this.pos = 0;
        }
      }
    return true;
  }
}
registerProcessor("capture", Capture);

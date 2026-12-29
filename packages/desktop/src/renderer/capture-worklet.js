// Turns the microphone's float samples into 100 ms chunks of 16-bit PCM. Runs on the audio thread.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(1600);
    this.filled = 0;
    this.peak = 0;
    this.port.onmessage = () => {
      this.flush();
      this.port.postMessage({ flushed: true });
      this.done = true;
    };
  }

  flush() {
    if (!this.filled) return;
    const samples = this.buffer.slice(0, this.filled).buffer;
    this.port.postMessage({ samples, peak: this.peak }, [samples]);
    this.filled = 0;
    this.peak = 0;
  }

  process(inputs) {
    if (this.done) return false;
    const channel = inputs[0][0];
    if (!channel) return true;
    for (const value of channel) {
      const v = Math.max(-1, Math.min(1, value));
      this.peak = Math.max(this.peak, Math.abs(v));
      this.buffer[this.filled++] = v < 0 ? v * 32768 : v * 32767;
      if (this.filled === this.buffer.length) this.flush();
    }
    return true;
  }
}
registerProcessor('saymd-capture', Capture);

// AudioContext resamples the microphone to the negotiated input rate.
class PCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.batch = new Int16Array(sampleRate / 50);
    this.offset = 0;
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (samples)
      for (const sample of samples) {
        this.batch[this.offset++] = Math.round(
          Math.max(-1, Math.min(1, sample)) * 32767,
        );
        if (this.offset === this.batch.length) {
          this.port.postMessage(new Uint8Array(this.batch.buffer));
          this.offset = 0;
        }
      }
    return true;
  }
}
registerProcessor("aura-pcm", PCM);

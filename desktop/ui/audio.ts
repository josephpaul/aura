export class AudioEngine {
  private input?: AudioContext;
  private output?: AudioContext;
  private stream?: MediaStream;
  private node?: AudioWorkletNode;
  private epoch = 0;
  private next = 0;
  private sources = new Set<AudioBufferSourceNode>();
  flush() {
    for (const source of this.sources) source.stop();
    this.sources.clear();
    this.next = 0;
  }
  private volume?: GainNode;
  mute(enabled: boolean) {
    if (this.volume) this.volume.gain.value = enabled ? 0 : 1;
  }
  async enable() {
    this.output = new AudioContext({ sampleRate: 24000 });
    this.volume = this.output.createGain();
    this.volume.connect(this.output.destination);
    await this.output.resume();
  }
  async capture(
    rate: number,
    begin: () => void,
    send: (data: Uint8Array) => void,
    failed: () => void,
  ) {
    const epoch = ++this.epoch;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
      video: false,
    });
    if (epoch !== this.epoch) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    stream.getAudioTracks()[0].onended = failed;
    const input = (this.input = new AudioContext({ sampleRate: rate }));
    await input.audioWorklet.addModule("pcm.js");
    if (epoch !== this.epoch) return;
    const node = (this.node = new AudioWorkletNode(input, "aura-pcm"));
    node.port.onmessage = (e) => {
      if (epoch === this.epoch) send(e.data);
    };
    node.onprocessorerror = failed;
    input.createMediaStreamSource(stream).connect(node);
    node.connect(input.destination);
    await input.resume();
    if (epoch === this.epoch) begin();
  }
  release() {
    this.epoch++;
    this.node?.disconnect();
    this.node?.port.close();
    this.node = undefined;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    void this.input?.close();
    this.input = undefined;
  }
  play(data: string) {
    const ctx = this.output;
    if (!ctx) return;
    const bytes = atob(data);
    if (!bytes.length || bytes.length % 2 || this.next - ctx.currentTime > 8)
      throw Error();
    const pcm = new Int16Array(
      Uint8Array.from(bytes, (c) => c.charCodeAt(0)).buffer,
    );
    const buffer = ctx.createBuffer(1, pcm.length, 24000);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 32768;
    const source = ctx.createBufferSource();
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    source.buffer = buffer;
    source.connect(this.volume!);
    this.next = Math.max(ctx.currentTime, this.next);
    source.start(this.next);
    this.next += buffer.duration;
  }
  close() {
    this.flush();
    this.release();
    void this.output?.close();
    this.output = undefined;
    this.volume = undefined;
    this.next = 0;
  }
}

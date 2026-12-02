export const RATE = 16000;
export const CHUNK = 4000;

const WORKLET = `
class VocalStackCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${RATE};
    this.out = new Float32Array(${CHUNK});
    this.fill = 0;
    this.t = 0;
    this.prev = 0;
    this.peak = 0;
    this.blocks = 0;
    this.stopped = false;
    this.port.onmessage = (e) => { if (e.data === 'stop') this.stopped = true; };
  }
  emit(sample) {
    this.out[this.fill++] = sample;
    if (this.fill === ${CHUNK}) {
      this.port.postMessage(this.out.buffer, [this.out.buffer]);
      this.out = new Float32Array(${CHUNK});
      this.fill = 0;
    }
  }
  process(inputs) {
    if (this.stopped) return false;
    const channels = inputs[0];
    if (!channels || !channels.length) return true;
    const frames = channels[0].length;
    const mono = new Float32Array(frames);
    for (const channel of channels) for (let i = 0; i < frames; i++) mono[i] += channel[i] / channels.length;
    for (let i = 0; i < frames; i++) this.peak = Math.max(this.peak, Math.abs(mono[i]));
    if (this.ratio === 1) {
      for (let i = 0; i < frames; i++) this.emit(mono[i]);
    } else {
      while (this.t + 1 < frames) {
        const i = Math.floor(this.t);
        const f = this.t - i;
        const a = i < 0 ? this.prev : mono[i];
        this.emit(a + (mono[i + 1] - a) * f);
        this.t += this.ratio;
      }
      this.t -= frames;
      this.prev = mono[frames - 1];
    }
    if (++this.blocks % 8 === 0) {
      this.port.postMessage({ level: this.peak });
      this.peak = 0;
    }
    return true;
  }
}
registerProcessor('vocalstack-capture', VocalStackCapture);
`;

export type Capturer = { stop: () => void };

export function canRecord(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.AudioWorkletNode === 'function';
}

export function canCaptureTab(): boolean {
  const ua = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[]; mobile?: boolean } }).userAgentData;
  const chromium = (ua?.brands ?? []).some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand));
  return chromium && !ua?.mobile && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
}

export async function requestStream(kind: 'mic' | 'tab'): Promise<MediaStream> {
  if (kind === 'tab') {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: 'include',
      selfBrowserSurface: 'exclude',
    } as DisplayMediaStreamOptions);
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw Object.assign(new Error('no-tab-audio'), { name: 'NoTabAudio' });
    }
    stream.getVideoTracks().forEach((t) => {
      t.stop();
      stream.removeTrack(t);
    });
    return stream;
  }
  return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
}

export async function capture(stream: MediaStream, handler: { chunk: (s: Float32Array) => void; level?: (l: number) => void; ended?: () => void }): Promise<Capturer> {
  let context: AudioContext;
  let source: MediaStreamAudioSourceNode;
  try {
    context = new AudioContext({ sampleRate: RATE });
    source = context.createMediaStreamSource(stream);
  } catch {
    context = new AudioContext();
    source = context.createMediaStreamSource(stream);
  }
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const node = new AudioWorkletNode(context, 'vocalstack-capture', { numberOfOutputs: 1, outputChannelCount: [1] });
  node.port.onmessage = (event) => {
    if (event.data instanceof ArrayBuffer) handler.chunk(new Float32Array(event.data));
    else if (event.data?.level !== undefined) handler.level?.(Math.min(1, event.data.level));
  };
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(node).connect(mute).connect(context.destination);
  await context.resume();
  const ended = () => handler.ended?.();
  stream.getAudioTracks().forEach((t) => t.addEventListener('ended', ended));
  return {
    stop() {
      node.port.postMessage('stop');
      node.port.onmessage = null;
      stream.getTracks().forEach((t) => {
        t.removeEventListener('ended', ended);
        t.stop();
      });
      source.disconnect();
      node.disconnect();
      void context.close();
    },
  };
}

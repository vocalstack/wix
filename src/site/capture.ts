export const RATE = 16000;
export const CHUNK = 4000;

const WORKLET = `
class VocalStackCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${RATE};
    this.out = new Float32Array(${CHUNK});
    this.fill = 0; this.t = 0; this.prev = 0; this.peak = 0; this.blocks = 0; this.stopped = false;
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
    if (++this.blocks % 8 === 0) { this.port.postMessage({ level: this.peak }); this.peak = 0; }
    return true;
  }
}
registerProcessor('vocalstack-capture', VocalStackCapture);
`;

export function canCaptureTab(): boolean {
  const ua = (navigator as any).userAgentData;
  const brands: { brand: string }[] = ua?.brands || [];
  const chromium = brands.some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand));
  return chromium && !ua?.mobile && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
}

const pages = new WeakMap<MediaStream, { url: string | null; title: string | null }>();

export function capturedPage(stream: MediaStream): { url: string | null; title: string | null } | null {
  return pages.get(stream) ?? null;
}

export async function requestStream(kind: 'mic' | 'tab', deviceId = ''): Promise<MediaStream> {
  if (!navigator.mediaDevices) throw Object.assign(new Error('no-media'), { name: 'NotSupportedError' });
  if (kind === 'tab') {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: 'include',
      selfBrowserSurface: 'exclude',
    } as any);
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw Object.assign(new Error('no-tab-audio'), { name: 'NoTabAudio' });
    }
    const video = stream.getVideoTracks()[0] as (MediaStreamTrack & { getCaptureHandle?: () => { origin?: string } | null }) | undefined;
    const origin = video?.getCaptureHandle?.()?.origin ?? '';
    const label = video?.label && !/^(web-contents-media-stream|screen|window):/i.test(video.label) ? video.label : '';
    if (origin || label) pages.set(stream, { url: /^https?:\/\//.test(origin) ? origin : null, title: label || null });
    stream.getVideoTracks().forEach((t) => {
      t.stop();
      stream.removeTrack(t);
    });
    return stream;
  }
  return navigator.mediaDevices.getUserMedia({
    audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
}

export async function microphones(): Promise<{ id: string; label: string }[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'audioinput' && d.deviceId).map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}

export type Capturer = { stop: () => void };

export async function capture(stream: MediaStream, handler: { chunk: (s: Float32Array) => void; level?: (l: number) => void; ended?: () => void }): Promise<Capturer> {
  let context: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode;
  try {
    context = new window.AudioContext({ sampleRate: RATE });
    source = context.createMediaStreamSource(stream);
  } catch {
    context?.close().catch(() => undefined);
    context = new window.AudioContext();
    source = context.createMediaStreamSource(stream);
  }
  const ctx = context;
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const node = new window.AudioWorkletNode(ctx, 'vocalstack-capture', { numberOfOutputs: 1, outputChannelCount: [1] });
  node.port.onmessage = (event) => {
    if (event.data instanceof ArrayBuffer) handler.chunk(new Float32Array(event.data));
    else if (event.data?.level !== undefined) handler.level?.(Math.min(1, event.data.level));
  };
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(node).connect(mute).connect(ctx.destination);
  await ctx.resume();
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
      ctx.close().catch(() => undefined);
    },
  };
}

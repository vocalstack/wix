const CAPTURE = 0x4f676753;
const LEAD_S = 0.25;

export const liveAudioSupported = () => typeof (window as any).AudioDecoder === 'function' && typeof window.AudioContext === 'function';

class OggDemuxer {
  buffer = new Uint8Array(0);
  partial: Uint8Array[] = [];
  constructor(private onPacket: (p: Uint8Array) => void) {}

  push(bytes: Uint8Array): void {
    const joined = new Uint8Array(this.buffer.length + bytes.length);
    joined.set(this.buffer);
    joined.set(bytes, this.buffer.length);
    this.buffer = joined;
    let offset = 0;
    while (this.buffer.length - offset >= 27) {
      const view = new DataView(this.buffer.buffer, this.buffer.byteOffset + offset);
      if (view.getUint32(0) !== CAPTURE) {
        const next = this.find(offset + 1);
        if (next < 0) {
          offset = this.buffer.length - 3;
          break;
        }
        offset = next;
        continue;
      }
      const segments = this.buffer[offset + 26];
      const headerLength = 27 + segments;
      if (this.buffer.length - offset < headerLength) break;
      const lacing = this.buffer.subarray(offset + 27, offset + headerLength);
      const bodyLength = lacing.reduce((a, b) => a + b, 0);
      if (this.buffer.length - offset < headerLength + bodyLength) break;
      let at = offset + headerLength;
      for (let i = 0; i < segments; i++) {
        this.partial.push(this.buffer.subarray(at, at + lacing[i]));
        at += lacing[i];
        if (lacing[i] < 255) {
          const size = this.partial.reduce((a, b) => a + b.length, 0);
          const packet = new Uint8Array(size);
          let p = 0;
          for (const piece of this.partial) {
            packet.set(piece, p);
            p += piece.length;
          }
          this.partial = [];
          this.onPacket(packet);
        }
      }
      offset += headerLength + bodyLength;
    }
    this.buffer = this.buffer.slice(Math.max(0, offset));
  }

  find(from: number): number {
    for (let i = from; i <= this.buffer.length - 4; i++) {
      if (this.buffer[i] === 0x4f && this.buffer[i + 1] === 0x67 && this.buffer[i + 2] === 0x67 && this.buffer[i + 3] === 0x53) return i;
    }
    return -1;
  }
}

function packetDuration(packet: Uint8Array): number {
  const config = packet[0] >> 3;
  let frameUs: number;
  if (config < 12) frameUs = [10000, 20000, 40000, 60000][config % 4];
  else if (config < 16) frameUs = [10000, 20000][config % 2];
  else frameUs = [2500, 5000, 10000, 20000][config % 4];
  const code = packet[0] & 3;
  const frames = code === 0 ? 1 : code === 3 ? (packet[1] || 0) & 0x3f : 2;
  return frameUs * Math.max(1, frames);
}

export default class LiveAudio {
  context: AudioContext | null = null;
  decoder: any = null;
  channels = 1;
  timestamp = 0;
  playAt = 0;
  demuxer = new OggDemuxer((p) => this.packet(p));

  async start(): Promise<void> {
    this.context = new window.AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
    await this.context.resume();
    this.configure(1);
  }

  configure(channels: number): void {
    try {
      this.decoder?.close?.();
    } catch {}
    this.channels = channels;
    const Decoder = (window as any).AudioDecoder;
    this.decoder = new Decoder({ output: (d: any) => this.play(d), error: () => this.configure(this.channels) });
    this.decoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: channels });
  }

  push(buffer: ArrayBuffer): void {
    if (this.decoder) this.demuxer.push(new Uint8Array(buffer));
  }

  packet(packet: Uint8Array): void {
    const head = String.fromCharCode(...packet.subarray(0, 8));
    if (head === 'OpusHead') {
      const ch = packet[9] || 1;
      if (ch !== this.channels) this.configure(ch);
      return;
    }
    if (head === 'OpusTags' || !packet.length || this.decoder?.state !== 'configured') return;
    const duration = packetDuration(packet);
    const Chunk = (window as any).EncodedAudioChunk;
    this.decoder.decode(new Chunk({ type: 'key', timestamp: this.timestamp, duration, data: packet }));
    this.timestamp += duration;
  }

  play(data: any): void {
    const ctx = this.context;
    if (!ctx || ctx.state === 'closed') {
      data.close();
      return;
    }
    const buffer = ctx.createBuffer(data.numberOfChannels, data.numberOfFrames, data.sampleRate);
    for (let c = 0; c < data.numberOfChannels; c++) {
      const plane = new Float32Array(data.numberOfFrames);
      data.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
      buffer.copyToChannel(plane, c);
    }
    data.close();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    if (this.playAt < ctx.currentTime + 0.02) this.playAt = ctx.currentTime + LEAD_S;
    source.start(this.playAt);
    this.playAt += buffer.duration;
  }

  stop(): void {
    try {
      this.decoder?.close();
    } catch {}
    this.decoder = null;
    this.context?.close().catch(() => undefined);
    this.context = null;
    this.playAt = 0;
  }
}

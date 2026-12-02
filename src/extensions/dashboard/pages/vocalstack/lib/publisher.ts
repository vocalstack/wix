export const BUFFER_LIMIT = 400;

export type LiveSentence = { sentenceId: number; text: string; start: number; status?: string };

export type PublisherHandlers = {
  ready?: () => void;
  sentence?: (s: LiveSentence) => void;
  draft?: (text: string) => void;
  done?: (reason?: string) => void;
  error?: (frame: { message?: string }) => void;
  dropped?: () => void;
};

export class Publisher {
  private socket: WebSocket | null = null;
  private ready = false;
  private buffer: Float32Array[] = [];
  private samples = 0;
  private started = performance.now();
  private lastClock = 0;
  private finishing = false;
  private finished: (() => void) | null = null;

  constructor(private on: PublisherHandlers = {}) {}

  connect(url: string): void {
    this.ready = false;
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      try {
        this.frame(JSON.parse(event.data));
      } catch {
        return;
      }
    });
    socket.addEventListener('close', () => {
      if (this.socket === socket && !this.finishing) this.on.dropped?.();
      this.finished?.();
    });
  }

  private frame(frame: any): void {
    switch (frame?.type) {
      case 'session.ready':
        this.ready = true;
        this.flush();
        this.on.ready?.();
        break;
      case 'transcript.sentence':
        this.on.sentence?.(frame.sentence);
        break;
      case 'transcript.draft':
        this.on.draft?.((frame.segments ?? []).map((s: { text: string }) => s.text).join(' '));
        break;
      case 'session.done':
        this.on.draft?.('');
        this.on.done?.(frame.reason);
        this.finished?.();
        break;
      case 'error':
        if (!frame.retryable) this.on.error?.(frame);
        break;
    }
  }

  send(samples: Float32Array): void {
    this.samples += samples.length;
    this.buffer.push(samples);
    if (this.buffer.length > BUFFER_LIMIT) this.buffer.shift();
    this.flush();
  }

  private flush(): void {
    const socket = this.socket;
    if (!this.ready || socket?.readyState !== WebSocket.OPEN) return;
    while (this.buffer.length) socket.send(this.buffer.shift()!.buffer as ArrayBuffer);
    const now = performance.now();
    if (now - this.lastClock >= 500) {
      this.lastClock = now;
      socket.send(JSON.stringify({ type: 'clock', pcm: this.samples, wall: (now - this.started) / 1000 }));
    }
  }

  async finish(timeout = 15000): Promise<void> {
    this.finishing = true;
    const socket = this.socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      this.flush();
      const finished = new Promise<void>((resolve) => {
        this.finished = resolve;
      });
      socket.send(JSON.stringify({ type: 'eof' }));
      await Promise.race([finished, new Promise((r) => setTimeout(r, timeout))]);
      socket.close();
    }
    this.socket = null;
  }

  close(): void {
    this.finishing = true;
    this.socket?.close();
    this.socket = null;
  }
}

export const BUFFER_LIMIT = 400;

export type PublisherHandlers = {
  loading?: () => void;
  ready?: () => void;
  sentence?: (s: any) => void;
  draft?: (text: string) => void;
  done?: (reason: string) => void;
  error?: (frame: { code?: string; message?: string }) => void;
  dropped?: () => void;
};

export default class Publisher {
  socket: WebSocket | null = null;
  ready = false;
  buffer: Float32Array[] = [];
  samples = 0;
  started = performance.now();
  lastClock = 0;
  finishing = false;
  finished: (() => void) | null = null;

  constructor(private on: PublisherHandlers = {}) {}

  connect(url: string): void {
    this.ready = false;
    let socket: WebSocket;
    try {
      socket = new window.WebSocket(url);
    } catch {
      this.on.dropped?.();
      return;
    }
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      let frame: any;
      try {
        frame = JSON.parse(event.data);
      } catch {
        return;
      }
      this.frame(frame);
    });
    socket.addEventListener('close', () => {
      if (this.socket === socket && !this.finishing) this.on.dropped?.();
      this.finished?.();
    });
  }

  frame(frame: any): void {
    switch (frame.type) {
      case 'session.loading':
        this.on.loading?.();
        break;
      case 'session.ready':
        this.ready = true;
        this.flush();
        this.on.ready?.();
        break;
      case 'transcript.sentence':
        this.on.sentence?.(frame.sentence);
        break;
      case 'transcript.draft':
        this.on.draft?.((frame.segments || []).map((s: any) => s.text).join(' '));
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

  flush(): void {
    const socket = this.socket;
    if (!this.ready || socket?.readyState !== window.WebSocket.OPEN) return;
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
    if (socket && socket.readyState === window.WebSocket.OPEN) {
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

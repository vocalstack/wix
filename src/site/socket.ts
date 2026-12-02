import { sleep } from './core';

export type Socket = { close: () => void; send: (frame: unknown) => void };

export function reconnecting(url: string | (() => string), on: { message: (frame: any) => void; binary?: (data: ArrayBuffer) => void; failed?: () => void }): Socket {
  let socket: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  const open = () => {
    try {
      socket = new window.WebSocket(typeof url === 'function' ? url() : url);
    } catch {
      on.failed?.();
      return;
    }
    socket.binaryType = 'arraybuffer';
    socket.addEventListener('open', () => {
      attempt = 0;
    });
    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') {
        on.binary?.(event.data as ArrayBuffer);
        return;
      }
      let frame: any;
      try {
        frame = JSON.parse(event.data);
      } catch {
        return;
      }
      on.message(frame);
    });
    socket.addEventListener('close', async (event) => {
      if (closed) return;
      if (event.code === 4003 || event.code === 1008 || event.code === 1009) {
        on.failed?.();
        return;
      }
      const wait = event.code === 1012 ? 300 : event.code === 4001 ? 60000 : Math.min(30000, 1000 * 2 ** attempt++);
      await sleep(wait);
      if (!closed) open();
    });
  };
  open();
  return {
    close: () => {
      closed = true;
      socket?.close();
    },
    send: (frame) => {
      if (socket?.readyState === window.WebSocket.OPEN) socket.send(JSON.stringify(frame));
    },
  };
}

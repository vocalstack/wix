export function everyFrame(media: HTMLMediaElement, tick: (time: number) => void): () => void {
  let frame = 0;
  const once = () => tick(media.currentTime);
  const loop = () => {
    once();
    frame = media.paused || media.ended ? 0 : window.requestAnimationFrame(loop);
  };
  const start = () => {
    if (!frame) frame = window.requestAnimationFrame(loop);
  };
  const events = ['timeupdate', 'seeked', 'pause', 'ended'];
  media.addEventListener('play', start);
  media.addEventListener('playing', start);
  events.forEach((n) => media.addEventListener(n, once));
  if (!media.paused) start();
  return () => {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    media.removeEventListener('play', start);
    media.removeEventListener('playing', start);
    events.forEach((n) => media.removeEventListener(n, once));
  };
}

export function wordIndexAt(starts: number[], time: number): number {
  let at = -1;
  for (let i = 0; i < starts.length; i++) {
    if (starts[i] > time) break;
    at = i;
  }
  return at;
}

export function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

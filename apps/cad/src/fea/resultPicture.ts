// A result as a picture to send on: the view as it is, with the colour scale, the highest and lowest values and their marks drawn onto it.

export interface PicturePoint { /** client pixels of the page */ x: number; y: number; label: string; /** on a face turned away: drawn faint, as on screen */ behind?: boolean }
export interface PictureSpec {
  title: string;
  /** the scale's values, low to high */ ticks: string[];
  /** its colours, low to high */ colours: string[];
  lines: string[];
  /** in the picture's own pixels once drawn */ points: PicturePoint[];
}

/** Draws onto a picture `w` x `h` pixels, `k` picture pixels to a screen pixel. */
export function drawLegend(c: CanvasRenderingContext2D, w: number, h: number, k: number, s: PictureSpec): void {
  const px = (n: number): number => n * k;
  c.save();
  c.font = `${px(12)}px system-ui, sans-serif`;
  const text = (t: string, x: number, y: number): void => { c.lineWidth = px(3); c.lineJoin = 'round'; c.strokeStyle = '#fff'; c.strokeText(t, x, y); c.fillStyle = '#111'; c.fillText(t, x, y); };
  for (const p of s.points) {
    c.globalAlpha = p.behind ? 0.4 : 1;
    // white under dark, so the ring reads on any part
    for (const [colour, width] of [['#fff', 4], ['#111', 2]] as const) { c.beginPath(); c.arc(p.x, p.y, px(5), 0, Math.PI * 2); c.lineWidth = px(width); c.strokeStyle = colour; c.stroke(); }
    const wide = c.measureText(p.label).width, right = p.x + px(10) + wide <= w;
    text(p.label, right ? p.x + px(10) : p.x - px(10) - wide, p.y - px(8));
    c.globalAlpha = 1;
  }
  const wide = Math.max(px(220), ...[s.title, ...s.lines].map((t) => c.measureText(t).width));
  const bar = s.colours.length ? 38 : 0, x = px(12), tall = px(32 + bar + 16 * s.lines.length), y = h - tall - px(12);
  c.fillStyle = 'rgba(255,255,255,0.92)';
  c.fillRect(x, y, wide + px(20), tall);
  text(s.title, x + px(10), y + px(18));
  if (bar) {
    const g = c.createLinearGradient(x + px(10), 0, x + px(10) + wide, 0);
    s.colours.forEach((colour, i) => g.addColorStop(i / Math.max(1, s.colours.length - 1), colour));
    c.fillStyle = g;
    c.fillRect(x + px(10), y + px(26), wide, px(12));
    s.ticks.forEach((t, i) => {
      const at = i / Math.max(1, s.ticks.length - 1);
      text(t, x + px(10) + at * (wide - c.measureText(t).width), y + px(54));
    });
  }
  s.lines.forEach((line, i) => text(line, x + px(10), y + px(34 + bar + 16 * i)));
  c.restore();
}

/** The captured view with the legend on it. `view` is where the captured canvas sits on the page. */
export async function composePicture(shot: Blob, view: { left: number; top: number; width: number }, s: PictureSpec): Promise<Blob | null> {
  const img = await createImageBitmap(shot);
  const canvas = document.createElement('canvas');
  canvas.width = img.width; canvas.height = img.height;
  const c = canvas.getContext('2d');
  if (!c) return null;
  // the view's canvas is see-through where the page's own background shows
  c.fillStyle = '#eef1f5'; c.fillRect(0, 0, img.width, img.height);
  c.drawImage(img, 0, 0);
  img.close();
  const k = view.width ? canvas.width / view.width : 1;
  drawLegend(c, canvas.width, canvas.height, k, { ...s, points: s.points.map((p) => ({ ...p, x: (p.x - view.left) * k, y: (p.y - view.top) * k })) });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

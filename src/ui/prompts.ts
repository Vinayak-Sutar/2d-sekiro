import { input, Action, Device } from '../core/input';
import { WITH } from '../core/gamepad';
import type { Brand } from '../core/gamepad';
import type { World } from '../world';

/** Button glyphs per device. Prompts switch to whatever device was used last. */
const GLYPHS: Record<Device, Partial<Record<Action, string>>> = {
  keyboard: {
    left: 'A', right: 'D', up: 'W', down: 'S', jump: 'Space', attack: 'L-Click', parry: 'R-Click', dash: 'Shift',
    skill: 'I', heal: 'Z', ripple: 'E', fang: 'R', s1: '1', s2: '2', s3: '3', s4: '4', magic: '1-4', t1: '5', t2: '6', t3: '7', t4: '8', tools: '5-8', book: 'Tab', bosses: 'B', hook: 'F', sheathe: 'T', pause: 'Esc', debug: 'F1',
  },
  gamepad: { left: '◀', right: '▶', up: '▲', down: '▼' }, // the rest depends on the pad: see padGlyph
  touch: {
    left: '◀', right: '▶', up: 'stick ▲', down: 'stick ▼', jump: 'Jump', attack: 'Strike', parry: 'Deflect', dash: 'Dash',
    skill: 'Skill', heal: 'Heal', ripple: 'Ripple', fang: 'Fang', s1: 'Spell 1', s2: 'Spell 2', s3: 'Spell 3', s4: 'Spell 4', magic: 'Spells', t1: 'Knives', t2: 'Dart', t3: 'Smoke', t4: 'Fire Pot', tools: 'Tools', book: 'Spells', hook: 'Hook', sheathe: 'Sheathe', pause: '❚❚', debug: '—',
  },
};

const PAD_COLORS: Record<Brand, Record<string, string>> = {
  xbox: { A: '#4f9a5a', B: '#b8443a', X: '#3f6fb0', Y: '#c9a23a' },
  playstation: { '✕': '#5f7fc0', '○': '#b8443a', '□': '#b0608f', '△': '#3f9a80' },
  nintendo: { A: '#5a5550', B: '#5a5550', X: '#5a5550', Y: '#5a5550' },
};

/** The controller's own name for what does `a`: follows its make and the player's own setup. */
function padGlyph(a: Action): string {
  const pads = input.pads;
  if (a === 'left' || a === 'right' || a === 'up' || a === 'down') return GLYPHS.gamepad[a]!;
  const by = WITH[a];
  if (by) return `${pads.labels(by)[0] ?? '—'} + ${pads.labels(a)[0] ?? '—'}`;
  return pads.labels(a)[0] ?? '—';
}

export const glyph = (a: Action, d: Device = input.lastDevice) => (d === 'gamepad' ? padGlyph(a) : GLYPHS[d][a] ?? a);

type Seg = { key: boolean; text: string };

function parse(text: string, d: Device): Seg[] {
  const out: Seg[] = [];
  const re = /\{(\w+)(\*?)\}/g; // {s1*}: the face button alone, without its trigger
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ key: false, text: text.slice(last, m.index) });
    out.push({ key: true, text: m[2] && d === 'gamepad' ? input.pads.labels(m[1] as Action)[0] ?? '—' : glyph(m[1] as Action, d) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ key: false, text: text.slice(last) });
  return out;
}

const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';

function measure(ctx: CanvasRenderingContext2D, segs: Seg[], size: number): number {
  let w = 0;
  for (const s of segs) {
    if (s.key) { ctx.font = `bold ${size * 0.85}px ${FONT}`; w += ctx.measureText(s.text).width + size * 0.9; }
    else { ctx.font = `italic ${size}px ${FONT}`; w += ctx.measureText(s.text).width; }
  }
  return w;
}

/** Draw a line of text where {action} tokens become key caps. Centred on x. */
export function drawPromptLine(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, size: number, color: string, d: Device = input.lastDevice) {
  const segs = parse(text, d);
  const total = measure(ctx, segs, size), colors = PAD_COLORS[input.pads.brand];
  let cx = x - total / 2;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (const s of segs) {
    if (s.key) {
      ctx.font = `bold ${size * 0.85}px ${FONT}`;
      const tw = ctx.measureText(s.text).width;
      const bw = tw + size * 0.6, bh = size * 1.25;
      const bx = cx + size * 0.15, by = y - bh / 2;
      const round = d === 'gamepad' && s.text.length === 1 && colors[s.text];
      ctx.fillStyle = '#16120f';
      ctx.beginPath();
      if (round) ctx.arc(bx + bw / 2, y, bh / 2 + 0.5, 0, Math.PI * 2);
      else ctx.roundRect(bx, by, bw, bh, 2.5);
      ctx.fill();
      ctx.fillStyle = round ? colors[s.text] : '#f1e4c2';
      ctx.beginPath();
      if (round) ctx.arc(bx + bw / 2, y, bh / 2 - 0.8, 0, Math.PI * 2);
      else ctx.roundRect(bx + 0.8, by + 0.8, bw - 1.6, bh - 1.6, 2);
      ctx.fill();
      ctx.fillStyle = round ? '#fff' : '#16120f';
      ctx.fillText(s.text, bx + (bw - tw) / 2, y + 0.5);
      cx += tw + size * 0.9;
    } else {
      ctx.font = `italic ${size}px ${FONT}`;
      ctx.fillStyle = color;
      ctx.fillText(s.text, cx, y);
      cx += ctx.measureText(s.text).width;
    }
  }
  return total;
}

/** World-space tutorial scrolls; they brighten as Sen approaches. */
export function drawSigns(ctx: CanvasRenderingContext2D, w: World) {
  const p = w.player;
  for (const s of w.level.signs) {
    const d = Math.hypot(p.cx - s.x, (p.cy - s.y) * 1.5);
    if (d > 420) continue;
    const a = d < 150 ? 1 : Math.max(0.18, 1 - (d - 150) / 200);
    const size = 7.5;
    const segs = parse(s.text, input.lastDevice);
    const tw = measure(ctx, segs, size);
    const pw = tw + 16, ph = 16;
    ctx.globalAlpha = a;
    // hanging cords
    ctx.strokeStyle = 'rgba(30,24,20,0.7)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(s.x - pw * 0.35, s.y - ph / 2); ctx.lineTo(s.x - pw * 0.3, s.y - ph / 2 - 10);
    ctx.moveTo(s.x + pw * 0.35, s.y - ph / 2); ctx.lineTo(s.x + pw * 0.3, s.y - ph / 2 - 10);
    ctx.stroke();
    // scroll paper
    ctx.fillStyle = 'rgba(241,228,194,0.92)';
    ctx.fillRect(s.x - pw / 2, s.y - ph / 2, pw, ph);
    ctx.fillStyle = '#2b1f17';
    ctx.fillRect(s.x - pw / 2 - 3, s.y - ph / 2 - 1.5, 3, ph + 3);
    ctx.fillRect(s.x + pw / 2, s.y - ph / 2 - 1.5, 3, ph + 3);
    ctx.fillStyle = '#c2352b';
    ctx.fillRect(s.x - pw / 2 + 3, s.y + ph / 2 - 2, 4, 2);
    drawPromptLine(ctx, s.x, s.y, s.text, size, '#2b1f17');
    ctx.globalAlpha = 1;
  }
}

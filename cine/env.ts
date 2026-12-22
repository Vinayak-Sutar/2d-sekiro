/**
 * Just enough of a browser for the game to run in Node: a Skia canvas, pictures from disk, no controllers.
 * Import this before anything from ../src.
 */
import { createCanvas, Image as SkImage, Path2D as SkPath, DOMMatrix as SkMatrix, GlobalFonts } from '@napi-rs/canvas';
import * as fs from 'node:fs';
import * as path from 'node:path';

const g = globalThis as any;
export const ROOT = process.env.GAME_ROOT ?? path.resolve('..');
const store: Record<string, string> = {};
g.localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
g.window = g;
g.innerWidth = 1920; g.innerHeight = 1080; g.devicePixelRatio = 1;
g.addEventListener = () => {}; g.removeEventListener = () => {};
Object.defineProperty(g, 'navigator', { value: { getGamepads: () => [], userActivation: { hasBeenActive: false } }, configurable: true });
g.Path2D = SkPath; g.DOMMatrix = SkMatrix;
class NoCanvas {}
g.HTMLCanvasElement = NoCanvas; g.HTMLInputElement = NoCanvas;
g.document = {
  createElement: (tag: string) => (tag === 'canvas' ? createCanvas(1, 1) : { style: {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} } }),
  getElementById: () => null, addEventListener() {}, visibilityState: 'visible', baseURI: 'file:///', activeElement: null,
};
/** pictures come from src/art, whatever address the bundle made for them */
let waiting = 0;
g.Image = function Picture() { // (a canvas that fills itself in once its file is read)
  const c = createCanvas(1, 1) as any;
  Object.defineProperty(c, 'src', { set(v: string) {
    const file = path.join(ROOT, 'src', 'art', ...String(v).split('/').slice(-2)), im = new SkImage() as any;
    waiting++;
    im.onload = () => { c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); waiting--; c.onload?.(); };
    im.onerror = (e: unknown) => console.error('picture', file, e);
    im.src = fs.readFileSync(file);
  } });
  return c;
};
/** wait for the pictures the modules asked for */
export async function pictures() { for (let i = 0; i < 400 && waiting > 0; i++) await new Promise((r) => setTimeout(r, 10)); if (waiting) throw new Error(`${waiting} pictures never came`); }
export { createCanvas, GlobalFonts };

/** repeatable randomness: the same shot films the same way every time */
export function seed(n: number) {
  let s = n >>> 0 || 1;
  Math.random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

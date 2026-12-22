/** What the battlefield's picture is made of, in time: `bash cine/run.sh fieldcost` */
import { createCanvas, pictures, seed } from './env';
import { World } from '../src/world';
import '../src/skills';
import { buildField } from '../src/level/field';
import { outfit } from '../src/character/warrior';
await pictures(); outfit.head = 'wanderer'; seed(5);
const w: any = new World(buildField()); w.camera.viewW = 640; w.camera.viewH = 360; w.camera.snap(16 * 32, 400);
const cv = createCanvas(1280, 720), c = cv.getContext('2d') as any; c.setTransform(2, 0, 0, 2, 0, 0);
const time = (name: string, go: () => void) => { const f = () => { go(); (cv as any).data(); }; f(); f(); const t0 = performance.now(); for (let i = 0; i < 10; i++) f(); console.log(name.padEnd(12), ((performance.now() - t0) / 10).toFixed(1)); };
const b = w.back, v = w.viewRect(1), back = () => b.drawBack(c, w.camera, 640, 360, 1 / 60);
time('nothing', () => {}); time('back', back);
for (const part of ['smoke', 'flights', 'fires']) { const was = b[part]; b[part] = () => {}; time('no ' + part, back); b[part] = was; }
const s = b.strips; b.strips = [{ depth: 0, y: 0, frames: [createCanvas(1, 1)] }].slice(1); time('sky only', () => { b.strips = [{ depth: 0, y: -900, frames: [createCanvas(4, 4)] }]; back(); }); b.strips = s;
time('all of draw', () => w.draw(c, 1)); c.save(); c.translate(-v.x, -v.y); time('props', () => b.drawWall(c, v)); time('ground', () => w.levelR.draw(c, v.x, v.y, v.w, v.h, 0)); time('one man', () => w.allies[0].draw(c, 1, w)); time('flag bearer', () => w.allies[5].draw(c, 1, w)); c.restore();
process.exit(0);

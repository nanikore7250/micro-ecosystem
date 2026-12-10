// Headless balance check: runs the simulation core from index.html without a browser.
// Usage: node tools/balance.mjs [ticks=60000] [runs=3] [width=1280] [height=800]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'index.html'), 'utf8');
const m = html.match(/<script id="sim">([\s\S]*?)<\/script>/);
if (!m) throw new Error('sim script not found');
const SIM = new Function(m[1] + '\nreturn SIM;')();

const [ticks = 60000, runs = 3, w = 1280, h = 800] = process.argv.slice(2).map(Number);
const names = ['plant', 'grazer', 'pred', 'decomp'];
let failures = 0;

for (let run = 1; run <= runs; run++) {
  const world = new SIM.World(w, h).seed();
  const mins = [Infinity, Infinity, Infinity, Infinity], maxs = [0, 0, 0, 0];
  const counts = { immigrate: [0, 0, 0, 0], extinct: [0, 0, 0, 0], boom: [0, 0, 0, 0] };
  const t0 = performance.now();
  for (let t = 1; t <= ticks; t++) {
    world.step();
    for (const e of world.events) if (counts[e.t]) counts[e.t][e.sp]++;
    world.events.length = 0;
    if (t > 3000) for (let sp = 0; sp < 4; sp++) {
      const n = world.pop[sp].length;
      if (n < mins[sp]) mins[sp] = n;
      if (n > maxs[sp]) maxs[sp] = n;
    }
    if (t % (ticks / 12) === 0) {
      const p = world.pop.map(a => a.length);
      const ga = world.averages(1), pa = world.averages(2);
      console.log(`run${run} t=${String(t).padStart(6)} day=${(t / SIM.C.dayLength).toFixed(1).padStart(4)} ` +
        p.map((n, i) => `${names[i]}=${String(n).padStart(3)}`).join(' ') +
        ` det=${String(world.det.length).padStart(3)} spores=${String(world.spores.length).padStart(3)}` +
        ` | G spd=${ga.speed.toFixed(2)} sz=${ga.size.toFixed(2)} sen=${ga.sense.toFixed(2)}` +
        ` | P spd=${pa.speed.toFixed(2)} sz=${pa.size.toFixed(2)} sen=${pa.sense.toFixed(2)}` +
        ` gen=${world.stats.maxGen.join('/')}`);
    }
  }
  const ms = (performance.now() - t0) / ticks;
  const nan = world.pop.flat().some(e => !Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.energy));
  console.log(`run${run} summary: ${ms.toFixed(3)} ms/tick | min=${mins.join('/')} max=${maxs.join('/')} | ` +
    `immigrations=${counts.immigrate.join('/')} extinctions=${counts.extinct.join('/')} booms=${counts.boom.join('/')} | NaN=${nan}`);
  // Round-trip persistence check
  const json = JSON.stringify(world.toJSON());
  const back = SIM.World.fromJSON(JSON.parse(json), w, h);
  for (let i = 0; i < 600; i++) back.step();
  console.log(`run${run} save size=${(json.length / 1024).toFixed(1)}KB, restored+600 ticks ok: ${back.pop.map(a => a.length).join('/')}`);
  if (nan) failures++;
}
process.exit(failures ? 1 : 0);

// Runs one job against the private source. The public log gets numbers only: suite names, commands
// and their output go to $LOGS, which is encrypted before it leaves the runner.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [group, shard = '1/1'] = process.argv.slice(2);
const SRC = process.env.SRC, LOGS = process.env.LOGS;
const LOCAL_ONLY = new URL('./local-only.mjs', import.meta.url).href;
mkdirSync(LOGS, { recursive: true });
const [index, total] = shard.split('/').map(Number);
const results = [];

function run(label, cmd, args, minutes) {
  return new Promise((done) => {
    const started = Date.now(), file = join(LOGS, `${label.replace(/[^\w.-]/g, '_')}.log`);
    const out = createWriteStream(file);
    const child = spawn(cmd, args, { cwd: SRC, env: { ...process.env, NODE_OPTIONS: `--import=${LOCAL_ONLY}` }, detached: true });
    child.stdout.pipe(out, { end: false }); child.stderr.pipe(out, { end: false });
    let timedOut = false;
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
    const timer = setTimeout(() => { timedOut = true; kill(); }, minutes * 60_000);
    child.on('error', (err) => out.write(String(err)));
    child.on('close', (code) => {
      clearTimeout(timer); kill();
      out.end(() => {
        const text = readFileSync(file, 'utf8');
        const row = { label, ok: code === 0, code, timedOut, seconds: Math.round((Date.now() - started) / 1000),
          skips: text.split('\n').filter((l) => /^\s*(SKIP|SKIPPED)\b/.test(l)).length };
        results.push(row);
        console.log(`step ${results.length}: ${row.ok ? 'passed' : timedOut ? 'timed out' : 'failed'} in ${row.seconds}s${row.skips ? `, ${row.skips} skipped` : ''}`);
        done(row.ok);
      });
    });
  });
}

const suites = () => {
  const dir = join(SRC, 'scripts/tests');
  const all = readdirSync(dir).filter((f) => f.endsWith('.test.ts')).sort();
  const isE2e = (f) => f.endsWith('-e2e.test.ts');
  const usesD1 = (f) => /getPlatformProxy|wrangler/.test(readFileSync(join(dir, f), 'utf8'));
  const pick = group === 'e2e' ? all.filter(isE2e) : all.filter((f) => !isE2e(f));
  const mine = pick.filter((_, i) => i % total === index - 1);
  return { mine, d1: mine.filter(usesD1), pure: mine.filter((f) => !usesD1(f)) };
};
const suite = (f, minutes) => run(f, 'pnpm', ['exec', 'tsx', `scripts/tests/${f}`], minutes);
const migrate = () => run('migrate', 'pnpm', ['db:migrate:local'], 5);
const build = () => run('build', 'pnpm', ['exec', 'astro', 'build'], 15);

if (group === 'types') await run('check-strict', 'pnpm', ['check:strict'], 20);
if (group === 'unit') {
  const { d1, pure } = suites();
  if (await migrate()) for (const f of d1) await suite(f, 10);
  const queue = [...pure];
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await suite(queue.shift(), 5); }));
}
if (group === 'e2e') {
  const { mine } = suites();
  if ((await migrate()) && (await build())) for (const f of mine) await suite(f, 15);
}
if (group === 'consumer') { if (await migrate()) await run('consumer-e2e', 'pnpm', ['e2e'], 15); }

const failed = results.filter((r) => !r.ok).length;
writeFileSync(join(LOGS, 'summary.json'), JSON.stringify({ group, shard, results }, null, 1));
console.log(`${results.length} steps, ${results.length - failed} passed, ${failed} failed`);
process.exit(failed || !results.length ? 1 : 0);

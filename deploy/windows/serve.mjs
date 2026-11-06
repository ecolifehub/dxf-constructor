// Xidmətin giriş nöqtəsi: app.mjs-i işə salır və dayananda yenidən qaldırır.
// NSSM bu hesabda dayanmış prosesi özü qaldırmır, ona görə nəzarət burada aparılır.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('./app.mjs', import.meta.url));
const RESTART_DELAY_MS = 1000;
// Dərhal çökən proses CPU-nu yükləməsin deyə daha gec qaldırılır.
const CRASH_LOOP_DELAY_MS = 5000;
const STABLE_RUN_MS = 10000;

let child = null;
let stopping = false;

function start() {
  const startedAt = Date.now();
  child = fork(APP);
  child.on('error', (error) => console.error(`app.mjs başlamadı: ${error.message}`));
  child.on('exit', (code, signal) => {
    if (stopping) return;
    const stable = Date.now() - startedAt >= STABLE_RUN_MS;
    const delay = stable ? RESTART_DELAY_MS : CRASH_LOOP_DELAY_MS;
    console.error(`app.mjs dayandı (kod ${code ?? signal}), ${delay} ms sonra yenidən başlayır`);
    setTimeout(start, delay);
  });
}

function stop() {
  stopping = true;
  child?.kill();
  process.exit(0);
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
start();

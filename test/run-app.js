// Starter den lokale server og kører app-testene (beregninger, scenarier, layout).
import { spawn } from 'node:child_process';
const dev = spawn('node', ['scripts/dev.js'], { env: { ...process.env, PORT: '3101' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => dev.stdout.once('data', r));
const t = spawn('node', ['test/app.cjs'], { stdio: 'inherit' });
t.on('exit', c => { dev.kill(); process.exit(c); });

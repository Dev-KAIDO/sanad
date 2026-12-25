import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';

const rootDir = process.cwd();

function checkBinary(name, versionCmd) {
  try {
    const out = execSync(versionCmd, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
      .split('\n')[0];
    console.log(`[OK] ${name}: ${out}`);
    return true;
  } catch {
    console.log(`[WARN] ${name}: not found on PATH`);
    return false;
  }
}

console.log('=== SANAD Environment Check ===');
const nodeOk = checkBinary('Node.js', 'node -v');
const npmOk = checkBinary('npm', 'npm -v');
checkBinary('Docker', 'docker --version');
checkBinary('Flutter', 'flutter --version');

const envChecks = [
  { label: 'apps/api/.env', path: path.join(rootDir, 'apps', 'api', '.env') },
  { label: 'apps/web/.env', path: path.join(rootDir, 'apps', 'web', '.env') },
];

for (const entry of envChecks) {
  if (existsSync(entry.path)) {
    console.log(`[OK] ${entry.label} exists (contents not printed for security)`);
  } else {
    console.log(`[INFO] ${entry.label} not created yet — copy from .env.example`);
  }
}

if (!nodeOk || !npmOk) {
  process.exit(1);
}

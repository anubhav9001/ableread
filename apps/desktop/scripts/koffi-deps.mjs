// Each Windows build needs koffi's binary for the processor it is built for. npm installs only the
// one for the processor Node runs on (x64 or ARM64) and refuses the other, so this fetches the
// matching package with `npm pack` and unpacks it next to the other one, where koffi looks for it.
// Run by `npm run dist` (x64) and `npm run dist:arm64` (arm64): `node scripts/koffi-deps.mjs <arch>`.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const koffi = JSON.parse(readFileSync(path.join(root, 'node_modules', 'koffi', 'package.json'), 'utf8'));
const arch = process.argv[2];
if (arch !== 'x64' && arch !== 'arm64') {
  console.error('Usage: node scripts/koffi-deps.mjs x64|arm64');
  process.exit(1);
}
const name = `@koromix/koffi-win32-${arch}`;
const version = koffi.optionalDependencies[name];
const target = path.join(root, 'node_modules', '@koromix', `koffi-win32-${arch}`);

const installed = existsSync(path.join(target, 'package.json')) && JSON.parse(readFileSync(path.join(target, 'package.json'), 'utf8')).version;
if (installed === version) {
  console.log(`${name}@${version} is already in node_modules.`);
} else {
  const work = mkdtempSync(path.join(tmpdir(), `koffi-${arch}-`));
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const file = execFileSync(npm, ['pack', `${name}@${version}`, '--silent'], { cwd: work, shell: process.platform === 'win32' }).toString().trim().split(/\r?\n/).pop();
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  // Windows' own tar: Git Bash's GNU tar reads "C:" in a path as a remote host.
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-xzf', path.join(work, file), '-C', target, '--strip-components=1']);
  rmSync(work, { recursive: true, force: true });
  console.log(`Added ${name}@${version} to node_modules.`);
}

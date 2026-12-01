// The ARM64 build needs koffi's Windows ARM64 binary. npm installs only the one for this PC's
// processor (x64) and refuses the other, so this fetches the matching package with `npm pack` and
// unpacks it next to the x64 one, where koffi looks for it. Run by `npm run dist:arm64`.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const koffi = JSON.parse(readFileSync(path.join(root, 'node_modules', 'koffi', 'package.json'), 'utf8'));
const name = '@koromix/koffi-win32-arm64';
const version = koffi.optionalDependencies[name];
const target = path.join(root, 'node_modules', '@koromix', 'koffi-win32-arm64');

const installed = existsSync(path.join(target, 'package.json')) && JSON.parse(readFileSync(path.join(target, 'package.json'), 'utf8')).version;
if (installed === version) {
  console.log(`${name}@${version} is already in node_modules.`);
} else {
  const work = mkdtempSync(path.join(tmpdir(), 'koffi-arm64-'));
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const file = execFileSync(npm, ['pack', `${name}@${version}`, '--silent'], { cwd: work, shell: process.platform === 'win32' }).toString().trim().split(/\r?\n/).pop();
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  execFileSync('tar', ['-xzf', path.join(work, file), '-C', target, '--strip-components=1']);
  rmSync(work, { recursive: true, force: true });
  console.log(`Added ${name}@${version} to node_modules.`);
}

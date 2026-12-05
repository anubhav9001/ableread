// Draws the app icons from the logo SVGs in this folder. Run from the repo root:
//   npx electron docs/brand/make-icons.mjs
// Windows: apps/desktop/assets/icon.ico (16-256 px; 32 px and under use logo-small.svg) and icon.png.
// Android: legacy mipmap ic_launcher.png, plus the adaptive icon's foreground (logo-android-foreground.svg).
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const res = path.join(root, 'apps/mobile/android/app/src/main/res');
const dataUrl = (name) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(here, name)).toString('base64');

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><title>icons</title>');
  const render = (name, size) => win.webContents.executeJavaScript(`(async () => {
    const img = new Image(); img.src = ${JSON.stringify(dataUrl(name))}; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = ${size};
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, ${size}, ${size});
    return { png: c.toDataURL('image/png').split(',')[1], rgba: Array.from(g.getImageData(0, 0, ${size}, ${size}).data) };
  })()`);
  const write = (file, buf) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); console.log(path.relative(root, file)); };

  // Windows .ico: BMP entries below 256 px (every tool reads those), PNG at 256 px.
  const entries = [];
  for (const size of [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]) {
    const { png, rgba } = await render(size <= 32 ? 'logo-small.svg' : 'logo.svg', size);
    if (size === 256) { entries.push({ size, data: Buffer.from(png, 'base64') }); continue; }
    const header = Buffer.alloc(40);
    header.writeUInt32LE(40, 0); header.writeInt32LE(size, 4); header.writeInt32LE(size * 2, 8);
    header.writeUInt16LE(1, 12); header.writeUInt16LE(32, 14);
    const pixels = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const s = (y * size + x) * 4, d = ((size - 1 - y) * size + x) * 4;
      pixels[d] = rgba[s + 2]; pixels[d + 1] = rgba[s + 1]; pixels[d + 2] = rgba[s]; pixels[d + 3] = rgba[s + 3];
    }
    const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
    entries.push({ size, data: Buffer.concat([header, pixels, mask]) });
  }
  const dir = Buffer.alloc(6 + 16 * entries.length);
  dir.writeUInt16LE(1, 2); dir.writeUInt16LE(entries.length, 4);
  let offset = dir.length;
  entries.forEach((e, i) => {
    const p = 6 + 16 * i;
    dir[p] = e.size % 256; dir[p + 1] = e.size % 256;
    dir.writeUInt16LE(1, p + 4); dir.writeUInt16LE(32, p + 6);
    dir.writeUInt32LE(e.data.length, p + 8); dir.writeUInt32LE(offset, p + 12);
    offset += e.data.length;
  });
  write(path.join(root, 'apps/desktop/assets/icon.ico'), Buffer.concat([dir, ...entries.map((e) => e.data)]));
  write(path.join(root, 'apps/desktop/assets/icon.png'), Buffer.from((await render('logo.svg', 512)).png, 'base64'));
  write(path.join(here, 'logo-512.png'), Buffer.from((await render('logo.svg', 512)).png, 'base64'));

  // Android: 48 dp legacy icon and 108 dp adaptive foreground, per density.
  for (const [density, scale] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    write(path.join(res, `mipmap-${density}/ic_launcher.png`), Buffer.from((await render('logo.svg', 48 * scale)).png, 'base64'));
    write(path.join(res, `mipmap-${density}/ic_launcher_foreground.png`), Buffer.from((await render('logo-android-foreground.svg', 108 * scale)).png, 'base64'));
  }
  app.quit();
});

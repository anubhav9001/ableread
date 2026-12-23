// Draws the Microsoft Store package's icons from the logo SVGs in this folder. Run from the repo root:
//   npx electron docs/brand/make-store-icons.mjs
// Writes apps/desktop/assets/appx, which electron-builder puts in the package (electron-builder.store.mjs).
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../../apps/desktop/assets/appx');
const svg = (name) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(here, name)).toString('base64');
const NAVY = '#17306B'; // the logo's own background

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><title>icons</title>');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  /** The logo, `part` of the height, in the middle. Tiles are navy to the edges; icons keep the logo's round corners. */
  const draw = async (file, width, height, { tile = false, part = 1 } = {}) => {
    const size = Math.round(height * part);
    const image = svg(size <= 32 ? 'logo-small.svg' : 'logo.svg');
    const png = await win.webContents.executeJavaScript(`(async () => {
      const img = new Image(); img.src = ${JSON.stringify(image)}; await img.decode();
      const c = document.createElement('canvas'); c.width = ${width}; c.height = ${height};
      const g = c.getContext('2d');
      if (${tile}) { g.fillStyle = '${NAVY}'; g.fillRect(0, 0, ${width}, ${height}); }
      g.drawImage(img, ${Math.round((width - size) / 2)}, ${Math.round((height - size) / 2)}, ${size}, ${size});
      return c.toDataURL('image/png').split(',')[1];
    })()`);
    fs.writeFileSync(path.join(out, file), Buffer.from(png, 'base64'));
  };

  for (const scale of [100, 125, 150, 200, 400]) {
    const px = (n) => Math.round((n * scale) / 100);
    await draw(`StoreLogo.scale-${scale}.png`, px(50), px(50));
    await draw(`Square44x44Logo.scale-${scale}.png`, px(44), px(44));
    await draw(`SmallTile.scale-${scale}.png`, px(71), px(71), { tile: true, part: 0.8 });
    await draw(`Square150x150Logo.scale-${scale}.png`, px(150), px(150), { tile: true, part: 0.7 });
    await draw(`Wide310x150Logo.scale-${scale}.png`, px(310), px(150), { tile: true, part: 0.7 });
    await draw(`LargeTile.scale-${scale}.png`, px(310), px(310), { tile: true, part: 0.7 });
  }
  // Taskbar, Start and Alt+Tab. "Unplated": Windows draws no coloured square behind the icon, in the dark or light theme.
  for (const size of [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256]) {
    for (const form of ['', '_altform-unplated', '_altform-lightunplated']) {
      await draw(`Square44x44Logo.targetsize-${size}${form}.png`, size, size);
    }
  }
  console.log(`${fs.readdirSync(out).length} icons in ${out}`);
  app.quit();
});

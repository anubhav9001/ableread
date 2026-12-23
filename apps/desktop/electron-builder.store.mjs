// Settings for the Microsoft Store package: `npm run dist:store` (see docs/microsoft-store/README.md).
// They start from the installer's settings in package.json and change only what the Store needs.
import { readFileSync, writeFileSync } from 'node:fs';

const { build, version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// The Store refuses a version that starts with 0, and its numbers may only go up. So the package's
// first number is always one more than AbleRead's: 0.16.0 is 1.16.0.0, and 1.0.0 will be 2.0.0.0.
// AbleRead itself goes on showing its own version.
const [major, minor, patch] = version.split('-')[0].split('.').map(Number);
const storeVersion = `${major + 1}.${minor}.${patch}.0`;

export default {
  ...build,
  directories: { output: 'release/store', buildResources: 'assets' }, // the icons are in assets/appx
  extraMetadata: { description: 'AbleRead by Saksham: an accessible reader for DAISY, EPUB and eBraille books' },
  toolsets: { winCodeSign: '1.1.0' },
  win: { ...build.win, target: ['appx'] },
  appx: {
    // From Partner Center, AbleRead, Product identity. They must match exactly.
    identityName: 'SakshamTrust.AbleRead',
    publisher: 'CN=79E5299A-F592-43F5-9597-FD7541C954F6',
    publisherDisplayName: 'Saksham Trust',
    applicationId: 'AbleRead',
    displayName: 'AbleRead',
    backgroundColor: '#17306B',
    showNameOnTiles: true,
    languages: ['en-US'],
    minVersion: '10.0.17763.0',
    maxVersionTested: '10.0.26100.0',
    artifactName: `AbleRead-Store-${storeVersion}-\${arch}.\${ext}`,
  },
  appxManifestCreated: (file) => {
    const before = readFileSync(file, 'utf8');
    const after = before.replace(/(<Identity\b[^>]*\bVersion=")[^"]*"/, `$1${storeVersion}"`);
    if (!after.includes(`Version="${storeVersion}"`)) throw new Error('Could not set the Store version in the package manifest.');
    writeFileSync(file, after);
  },
};

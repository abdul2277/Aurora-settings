'use strict';
// Runs after npm install. Electron's own installer can stop half-way on newer Node versions
// (the zip extraction exits early), or be skipped when npm blocks install scripts. If the
// Electron binary is missing, this downloads it the same way (checksum-verified, cached)
// and unpacks it with the system's own unzip tool.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

let pkgDir;
try { pkgDir = path.dirname(require.resolve('electron/package.json')); } catch (_) { process.exit(0); }
const dist = path.join(pkgDir, 'dist');
const exeName = { win32: 'electron.exe', darwin: 'Electron.app/Contents/MacOS/Electron' }[process.platform] || 'electron';
const pathTxt = path.join(pkgDir, 'path.txt');
if (fs.existsSync(path.join(dist, exeName)) && fs.existsSync(pathTxt)) process.exit(0);

(async () => {
  const { downloadArtifact } = require('@electron/get');
  const { version } = require(path.join(pkgDir, 'package.json'));
  console.log(`aurora-shell: fetching Electron ${version} binary...`);
  const zip = await downloadArtifact({ version, artifactName: 'electron', platform: process.platform, arch: process.arch });
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  const r = process.platform === 'win32'
    ? spawnSync(path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', dist], { stdio: 'inherit' })
    : spawnSync('unzip', ['-q', '-o', zip, '-d', dist], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('could not unpack ' + zip);
  fs.writeFileSync(pathTxt, exeName);
  console.log('aurora-shell: Electron ready at', path.join(dist, exeName));
})().catch((e) => { console.error('aurora-shell: Electron setup failed:', e.message); process.exit(1); });

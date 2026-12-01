// Mints a throwaway keystore with a PUBLISHED 1.0.6 install so the suite can prove 1.0.7 reads it.
// The artifact it writes is kept out of the repository (tests/env/ is gitignored) and lives next to the
// password that opens it, which is why neither ever appears in a committed file.
//
//   npm i --no-save --no-audit mxw-sdk-js@1.0.6                            (in any scratch directory)
//   node tests/fixtures/uuid11-keystore-compat/mint-legacy-keystore.js --sdk /path/to/scratch/node_modules/mxw-sdk-js
'use strict';
const fs = require('fs'), path = require('path');
const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const sdkPath = flag('--sdk');
if (!sdkPath) { console.error('usage: mint-legacy-keystore.js --sdk <path to an installed mxw-sdk-js 1.0.6>'); process.exit(2); }
const resolved = path.resolve(sdkPath);
const version = JSON.parse(fs.readFileSync(path.join(resolved, 'package.json'), 'utf8')).version;
if (version !== '1.0.6') { console.error('refusing: ' + resolved + ' is mxw-sdk-js ' + version + ', this artifact is meant to be written by 1.0.6'); process.exit(2); }
const mod = require(resolved); const mxw = mod.mxw || mod;
const PASSWORD = 'local-legacy-mint-' + Date.now();
(async () => {
    const w = await mxw.Wallet.createRandom();
    const json = await w.encrypt(PASSWORD, () => { /* progress */ });
    const outDir = path.join(__dirname, '..', '..', 'env');
    fs.mkdirSync(outDir, { recursive: true });
    const out = path.join(outDir, 'legacy-keystore-1.0.6.json');
    fs.writeFileSync(out, JSON.stringify({ writtenBy: 'mxw-sdk-js ' + version + ' on node ' + process.version, writtenOn: new Date().toISOString(), bytes: String(json).length, address: w.address, password: PASSWORD, json: json }, null, 2) + '\n');
    console.log('wrote ' + out + ' (' + String(json).length + ' bytes, address ' + w.address + ')');
    console.log('this file is gitignored (tests/env/) - it holds a live private key encrypted with a password stored beside it, so never commit it and delete it when you are done.');
})().catch((e) => { console.error('mint failed: ' + (e && e.message)); process.exit(1); });

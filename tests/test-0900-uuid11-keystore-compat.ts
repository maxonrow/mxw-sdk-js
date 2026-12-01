'use strict';

// The 1.0.7 promotion gate.
//
// What this suite pins, in the order it runs:
//   1. the package keeps `uuid` hoisted to 11.x and the source asks uuid for its NAMED `v4` - never
//      `uuid/v4`, never `uuid.default.v4`. uuid 11 has no default namespace, so a default-style import
//      compiles and then throws at run time inside keystore creation. That is the bug this release
//      exists to fix, and the scan below is what keeps it from coming back silently.
//   2. keystore CREATION works under the hoisted uuid 11, the keystore round-trips, and its wire shape
//      is the shape 1.0.6 wrote.
//   3. the helpers every consumer's wire format depends on - sha256, keccak256, base64, toUtf8Bytes,
//      hashMessage, pbkdf2, computePublicKey, computeAddress, SigningKey.computeSharedSecret - are
//      byte-identical to the published 1.0.6.
//   4. signing is byte-identical to 1.0.6 for the same key and message and verifyMessage recovers the
//      same address, so signed payloads keep working across the bump.
//   5. secret-storage.decrypt keeps its declared json-STRING contract.
//
// Goldens: tests/fixtures/uuid11-keystore-compat/goldens-1.0.6.json - measured from the published
// mxw-sdk-js 1.0.6 on its own dependency tree. The fixture stores OUTPUTS ONLY: no private key, no
// mnemonic, no keystore payload, no password. See tests/fixtures/uuid11-keystore-compat/README.md.

import { describe, it } from 'mocha';
import { expect } from 'chai';
import { mxw } from '../src.ts/index';
import { decrypt as secretStorageDecrypt } from '../src.ts/utils/secret-storage';
import * as fs from 'fs';
import * as path from 'path';

const utils: any = (mxw as any).utils;
const Wallet: any = (mxw as any).Wallet;
const hex = (v: any): string => utils.hexlify(v);
const keys = (o: any): string => Object.keys(o).sort().join(',');

const FIXTURE = path.join(__dirname, 'fixtures', 'uuid11-keystore-compat', 'goldens-1.0.6.json');
const LEGACY_KEYSTORE = path.join(__dirname, 'env', 'legacy-keystore-1.0.6.json');
const goldens = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
const inputs = goldens.provenance.inputs;
const SHAPE: any = goldens.keystoreShape106;
const MSG: string = inputs.message;
const PROBE: string = inputs.sha256Input;

// The wallet this suite derives its key-dependent goldens from is the test wallet this repository
// already commits, in tests/test-0200-wallet.ts. It is read from there rather than copied, so the
// repository keeps exactly one copy of it and this file adds no key material of its own.
const testWalletSource = fs.readFileSync(path.join(__dirname, 'test-0200-wallet.ts'), 'utf8');
const mnemonicMatch = testWalletSource.match(/has\.property\("mnemonic"\)\.is\.eq\("([a-z ]{20,120})"\)/);
if (!mnemonicMatch) {
    throw new Error('the test mnemonic these goldens are pinned to moved out of tests/test-0200-wallet.ts');
}
const MNEMONIC: string = mnemonicMatch[1];

const walk = (dir: string, out: string[]): string[] => {
    fs.readdirSync(dir).forEach((name: string) => {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) { walk(full, out); }
        else if (/\.(ts|js)$/.test(name)) { out.push(full); }
    });
    return out;
};

describe('Suite: uuid-11 interop and 1.0.6 keystore compatibility (the 1.0.7 promotion gate)', function () {

    it('package.json keeps uuid on 11.x', function () {
        const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
        expect(pkg.dependencies.uuid).to.match(/^\^11/);
    });

    it('no source file reaches uuid through uuid/v4 or a default namespace', function () {
        const files = walk(path.join(__dirname, '..', 'src.ts'), []);
        expect(files.length).to.be.above(10);
        const named: string[] = [];
        const bad: string[] = [];
        files.forEach((f: string) => {
            const src = fs.readFileSync(f, 'utf8');
            if (/from\s+['"]uuid\/v4['"]/.test(src) || /require\(\s*['"]uuid\/v4['"]\s*\)/.test(src)) { bad.push(path.relative(__dirname, f) + ' requires uuid/v4'); }
            if (/uuid_1\.default\.v4|uuid\.default\.v4|import\s+uuid\s+from\s+['"]uuid['"]/.test(src)) { bad.push(path.relative(__dirname, f) + ' uses the uuid default namespace'); }
            if (/import\s*\{[^}]*\bv4\b[^}]*\}\s*from\s+['"]uuid['"]/.test(src)) { named.push(path.relative(__dirname, f)); }
        });
        expect(bad, 'uuid import sites: ' + bad.join(' | ')).to.have.length(0);
        expect(named.length, 'expected a named `v4` import in the keystore code').to.be.above(0);
    });

    it('creates a keystore under the hoisted uuid 11 and reads it back', async function () {
        this.timeout(120000);
        const w: any = await Wallet.createRandom();
        const json: string = await w.encrypt('promotion-gate-probe-password', () => { /* progress */ });
        expect(typeof json).to.equal('string');
        expect(json.length, 'keystore size drifted from the 1.0.6 golden').to.equal(SHAPE.bytes);
        const back: any = await Wallet.fromEncryptedJson(json, 'promotion-gate-probe-password');
        expect(back.address).to.equal(w.address);
    });

    it('writes the 1.0.6 keystore shape (top-level keys, the Crypto section, kdf and cipher)', async function () {
        this.timeout(120000);
        const w: any = await Wallet.createRandom();
        const mine: any = JSON.parse(await w.encrypt('promotion-gate-probe-password', () => { /* progress */ }));
        expect(keys(mine)).to.equal(SHAPE.topKeys.join(','));
        expect(keys(mine.Crypto)).to.equal(SHAPE.cryptoKeys.join(','));
        expect(keys(mine.Crypto.cipherparams)).to.equal(SHAPE.cipherparamsKeys.join(','));
        expect(keys(mine['x-mxw'])).to.equal(SHAPE.xMxwKeys.join(','));
        expect(mine.Crypto.kdf).to.equal(SHAPE.kdf);
        expect(mine.Crypto.cipher).to.equal(SHAPE.cipher);
        expect(mine.version).to.equal(SHAPE.version);
    });

    it('decrypts a keystore minted by the published 1.0.6 to the same address', async function () {
        this.timeout(120000);
        // Minted locally on demand, kept out of the repository: tests/env/ is gitignored. Produce it with
        //   node tests/fixtures/uuid11-keystore-compat/mint-legacy-keystore.js --sdk <path to a 1.0.6 install>
        if (!fs.existsSync(LEGACY_KEYSTORE)) {
            console.log('     skipped: no local 1.0.6 keystore. Run mint-legacy-keystore.js to mint one (see the README).');
            this.skip();
        }
        const artifact = JSON.parse(fs.readFileSync(LEGACY_KEYSTORE, 'utf8'));
        const back: any = await Wallet.fromEncryptedJson(artifact.json, artifact.password);
        expect(back.address).to.equal(artifact.address);
        // The same artifact through the module underneath, using the declared string contract.
        const key: any = await secretStorageDecrypt(artifact.json, artifact.password, () => { /* progress */ });
        expect(key.address).to.equal(artifact.address);
    });

    it('derives the same wallet as 1.0.6 from the repository test wallet', async function () {
        const w: any = await Wallet.fromMnemonic(MNEMONIC);
        expect(w.address).to.equal(goldens.crypto.address);
    });

    it('hashing, base64, utf8 and pbkdf2 helpers are unchanged from 1.0.6', function () {
        expect(utils.sha256(PROBE)).to.equal(goldens.crypto.sha256);
        expect(utils.keccak256(PROBE)).to.equal(goldens.crypto.keccak256);
        expect(utils.base64.encode(Buffer.from(PROBE)).toString()).to.equal(goldens.crypto.base64);
        expect(hex(utils.toUtf8Bytes(PROBE))).to.equal(goldens.crypto.toUtf8BytesHex);
        expect(hex(utils.arrayify(utils.hashMessage(MSG)))).to.equal(goldens.crypto.hashMessageHex);
        expect(hex(utils.pbkdf2(utils.sha256(inputs.pbkdf2.component1), utils.sha256(inputs.pbkdf2.component2),
            inputs.pbkdf2.iterations, inputs.pbkdf2.keylen, inputs.pbkdf2.algo))).to.equal(goldens.crypto.pbkdf2);
    });

    it('public key, address and shared-secret derivation are unchanged from 1.0.6', async function () {
        const w: any = await Wallet.fromMnemonic(MNEMONIC);
        // Two different helpers, both used by consumers: computeAddress takes a key or a public key,
        // getAddress normalises an existing address string. getAddress(privateKey) is not either of them.
        expect(utils.computePublicKey(w.privateKey)).to.equal(goldens.crypto.publicKeyOfTestWallet);
        expect(utils.computeAddress(w.privateKey)).to.equal(goldens.crypto.addressOfTestWalletPrivateKey);
        expect(utils.computeAddress(utils.computePublicKey(w.privateKey))).to.equal(goldens.crypto.addressOfTestWalletPublicKey);
        expect(utils.getAddress(w.address)).to.equal(w.address);
        const secret = new utils.SigningKey(w.privateKey).computeSharedSecret(goldens.crypto.publicKeyOfTestWallet);
        expect(hex(secret)).to.equal(goldens.crypto.sharedSecretOfTestWallet);
    });

    it('signs byte-identically to 1.0.6 and verifyMessage recovers the same address', async function () {
        const w: any = await Wallet.fromMnemonic(MNEMONIC);
        const digest = utils.arrayify(utils.hashMessage(MSG));
        const sig = await new utils.SigningKey(w.privateKey).signDigest(digest);
        expect(JSON.parse(JSON.stringify(sig))).to.deep.equal(goldens.signature.digestSignature);
        expect(utils.verifyMessage(MSG, sig)).to.equal(goldens.signature.verifyMessage);
    });

    it('secret-storage.decrypt is declared as a json-STRING contract', function () {
        // 1.0.6 also accepted a Buffer at run time; 1.0.7 types the parameter `json: string`, so a
        // Buffer is a compile error for a TypeScript consumer. The string is the contract both versions
        // guarantee, and anything calling this module directly has to pass a string.
        const src = fs.readFileSync(path.join(__dirname, '..', 'src.ts', 'utils', 'secret-storage.ts'), 'utf8');
        expect(/export function decrypt\(\s*json:\s*string/.test(src), 'decrypt(json: string, ...) declaration moved').to.equal(true);
        expect(goldens.secretStorageDecrypt106AcceptedShapes.string).to.equal('accepted');
    });

    it('BigNumber stays integer-safe through the shared prototype (the landmine probe)', function () {
        const bn = new utils.BigNumber(inputs.bigNumberInput);
        expect(bn.toString()).to.equal(goldens.crypto.bigNumberToString);
        expect(String(bn)).to.equal(goldens.crypto.bigNumberViaString);
        const big = new utils.BigNumber(inputs.bigNumberDecimalInput);
        expect(big.toString()).to.equal(goldens.crypto.bigNumberDecimalString);
        expect(String(big)).to.equal(goldens.crypto.bigNumberDecimalViaString);
    });
});

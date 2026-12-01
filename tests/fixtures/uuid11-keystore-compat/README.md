# `test-0900-uuid11-keystore-compat` — the 1.0.7 promotion gate

    npm run test-uuid11-keystore-compat

11 cases, ~5 s, no network, no new dependency. It imports `../src.ts/index` like the rest of the suite,
so it tests the source that would be published.

## Why it exists

This package used `uuid` in a shape uuid 11 does not provide, which breaks **keystore creation** in any
consumer that hoists `uuid` to 11.x: the call reached `uuid.default.v4`, and uuid 11 has no default
namespace. 1.0.7-rc.0/1/2 exist to fix that. This suite is the gate that shows the fix works and that
nothing else moved.

## What it pins

| Case | Proven |
|---|---|
| `package.json` keeps `uuid` on `^11` | the hoist stays in |
| source scan: one named `{ v4 }` import, zero `uuid/v4` requires, zero `uuid.default.v4` or default-namespace imports | the shape that broke cannot come back silently |
| create a keystore under uuid 11, read it back, same address, 759 bytes | the fix works |
| keystore wire shape: `Crypto,address,id,version,x-mxw` / `Crypto.{cipher,cipherparams,ciphertext,kdf,kdfparams,mac}` / `x-mxw.{client,filename,mnemonicCiphertext,mnemonicCounter,path,version}` / `kdf: scrypt`, `cipher: aes-128-ctr` | the on-disk format is unchanged from 1.0.6 |
| a keystore minted by the published 1.0.6 decrypts to the same address, through `Wallet.fromEncryptedJson` **and** through `secret-storage.decrypt` | an image built from this source can open a wallet written years ago |
| same test wallet mnemonic -> same address | derivation is unchanged |
| `sha256`, `keccak256`, `base64`, `toUtf8Bytes`, `hashMessage`, `pbkdf2` | the hashing helpers are unchanged |
| `computePublicKey`, `computeAddress(privateKey)`, `computeAddress(publicKey)`, `getAddress(address)`, `SigningKey.computeSharedSecret` | key/address derivation is unchanged. Note `computeAddress(privateKey)` and the wallet's own address are **different strings** in 1.0.6 too - both are recorded, so a change in either is visible. `getAddress` takes an address, not a key |
| `SigningKey.signDigest(hashMessage(msg))` byte-identical, `verifyMessage` recovers the same address | signed payloads keep working across the bump |
| `secret-storage.decrypt` is declared `decrypt(json: string, ...)` | the string is the contract both versions guarantee (1.0.6 also tolerated a Buffer at run time; in 1.0.7 a Buffer is a TypeScript compile error) |
| `BigNumber("12345")` and a 30-digit decimal, `.toString()` and `String(bn)` | the shared-prototype landmine probe |

## Where the goldens come from

`goldens-1.0.6.json` was measured from the **published** `mxw-sdk-js@1.0.6` installed on its own
dependency tree (its `uuid` resolves `3.4.0`) on node v22.21.0, 2026-12-01, with the fixed inputs listed
inside the file. The wallet whose keys the signature and derivation goldens use is derived at run time
from the test mnemonic this repository already commits in `tests/test-0200-wallet.ts`; the suite reads it
from that file rather than copying it, so the repository keeps one copy.

### Sanitisation rules for this fixture

- the fixture stores **outputs only**: no private key, no mnemonic, no keystore payload, no password;
- the 1.0.6-minted keystore is **not committed**. It is minted locally into `tests/env/` (gitignored) by
  `mint-legacy-keystore.js`, together with the throwaway password that opens it, and the case skips with
  an instruction if the artifact is absent;
- the keystore facts that *are* committed are structure and length only (key names, `kdf`, `cipher`,
  `version`, byte count).

To mint the local artifact:

    mkdir -p /tmp/scratch && cd /tmp/scratch && npm init -y && npm i --no-save mxw-sdk-js@1.0.6
    node tests/fixtures/uuid11-keystore-compat/mint-legacy-keystore.js --sdk /tmp/scratch/node_modules/mxw-sdk-js
    rm tests/env/legacy-keystore-1.0.6.json          # when you are done; it holds a live key

To re-measure the goldens after a **deliberate** behaviour change, re-run the same measurements against a
scratch `1.0.6` install, rewrite the fixture, and say in the commit message which golden moved and why it
is allowed to.

## What this suite does not prove

It compares 1.0.7 against 1.0.6 **outputs**, so it cannot see the failure a consumer hits when it carries
an old copy of this package next to a hoisted `uuid` - that needs a consumer tree. It does not exercise
the network-facing API (`auth.Kyc.create`, providers), and it is not a format guarantee for keystores
older than 1.0.6.

'use strict';
Object.defineProperty(exports, "__esModule", { value: true });
exports.version = void 0;
// Leaf module for the SDK version. The published 1.0.6 tarball ships dist/_version.js
// and its dist/errors.js requires ./_version, so consumers never had the CJS
// cycle; upstream commit ff47f62 (2020) deleted src.ts/_version.ts and repointed
// errors.ts/mxw.ts at the mxw barrel, which the ladder's rebuild made real in dist:
// bignumber.js -> properties.js -> errors.js -> mxw.js -> constants.js -> units.js
// executes bigNumberify() while bignumber.js is mid-initialization, so the first
// require of constants.js, utils/bignumber.js or utils/units.js throws
// "ReferenceError: Cannot access 'BigNumber' before initialization" on node 26.
// A leaf import breaks that edge; nothing else in the dist is touched.
let { version } = require("../package.json");
exports.version = version;
//# sourceMappingURL=_version.js.map
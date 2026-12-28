// Lets node:test load modules marked "server-only", which refuse to load outside Next's server build. Import it first.
const id = require.resolve("server-only");
require.cache[id] = { id, filename: id, loaded: true, exports: {} };

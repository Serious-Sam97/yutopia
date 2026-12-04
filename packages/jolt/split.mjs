// The wasm taken out of the one build (plan 161 phase 8): `dist/jolt-physics.wasm-compat.js` carries its wasm as a
// 2 MB string literal (Emscripten's single file), which a browser parsed as script — 5.3 MB of chunk once Turbopack
// escaped it, on the page and again in the cloth worker — and decoded and compiled every time. The split is the same
// JS with the literal emptied (`dist/jolt-physics.wasm-split.js`, kept in git: it runs only with
// `Module.instantiateWasm`, which `@yutopia/shared` physics/load.ts gives it in a browser) and the wasm itself
// (tools/decoders.mjs writes it to apps/client/public/decoders/jolt/ at build), which the browser streams, compiles
// as it downloads and keeps compiled. Byte for byte the same wasm; the server keeps wasm-compat.
//   node packages/jolt/split.mjs      write dist/jolt-physics.wasm-split.js again (after ./build.sh)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runInNewContext } from "node:vm";

const here = dirname(new URL(import.meta.url).pathname);

/** The compat build split: its wasm's bytes and the JS without them. */
export function splitJolt() {
  const src = readFileSync(join(here, "dist/jolt-physics.wasm-compat.js"), "utf8");
  const at = src.indexOf("wa??=caa('");
  if (at < 0) throw new Error("jolt split: the wasm literal (wa??=caa('…')) isn't where it was — the build changed");
  const open = at + "wa??=caa(".length;
  // (the literal's end: the first unescaped quote after it)
  let end = open + 1;
  while (src[end] !== "'") end += src[end] === "\\" ? 2 : 1;
  // (Emscripten's caa: each char's low byte)
  const text = runInNewContext(src.slice(open, end + 1));
  const wasm = Buffer.alloc(text.length);
  for (let i = 0; i < text.length; i++) wasm[i] = text.charCodeAt(i) & 0xff;
  if (wasm.readUInt32BE(0) !== 0x0061736d) throw new Error("jolt split: not a wasm");
  return { wasm, js: `${src.slice(0, open)}''${src.slice(end + 1)}` };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { wasm, js } = splitJolt();
  writeFileSync(join(here, "dist/jolt-physics.wasm-split.js"), js);
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  console.log(`jolt.wasm ${wasm.length} B sha256 ${sha(wasm)}\nwasm-split.js ${js.length} B sha256 ${sha(js)}`);
}

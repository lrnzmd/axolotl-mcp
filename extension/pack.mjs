// Prepara release/extension, il contenuto dell'estensione per Claude Desktop: il server con le sue
// dipendenze in un solo file, più il manifest con la versione di package.json.
// `npm run extension` poi lo comprime in release/axolotl.mcpb.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const staging = path.join(root, 'release', 'extension');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

fs.rmSync(path.join(root, 'release'), { recursive: true, force: true });

await build({
  entryPoints: [path.join(root, 'src', 'index.ts')],
  outfile: path.join(staging, 'server', 'index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  // Alcune dipendenze sono CommonJS e usano require
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});

const manifest = {
  ...readJson('extension/manifest.json'),
  version: readJson('package.json').version,
};
fs.writeFileSync(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2));

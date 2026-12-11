// Copies the seed's HTML next to a compiled seed (nest build does this for dist/ via nest-cli assets).
// Usage: node scripts/copy-seed-data.mjs <outDir>
import { cpSync } from 'node:fs';

const outDir = process.argv[2];
if (!outDir) throw new Error('usage: copy-seed-data.mjs <outDir>');
cpSync('src/seed/seed-data', `${outDir}/seed/seed-data`, { recursive: true });

// Solaris Grand Prix — make.fun program/v1 entrypoint (Node 22+, stdlib only).
// Copies static game/ files and screenshots/ into /output (or MAKEFUN_OUTPUT_DIR)
// and emits deterministic /output/dossier.json via the vendored makefun-game.ts library.

import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyDirectoryReadable(srcDir: string, dstDir: string): void {
  mkdirSync(dstDir, { recursive: true, mode: 0o755 });
  try {
    chmodSync(dstDir, 0o755);
  } catch {
    // Mount points or Windows paths may ignore chmod; safe to continue.
  }

  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  );

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    const stat = lstatSync(srcPath);

    if (stat.isDirectory()) {
      copyDirectoryReadable(srcPath, dstPath);
    } else if (stat.isFile()) {
      writeFileSync(dstPath, readFileSync(srcPath), { mode: 0o644 });
      try {
        chmodSync(dstPath, 0o644);
      } catch {
        // Safe on Windows.
      }
    }
  }
}

function run(): void {
  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true, mode: 0o755 });
  }

  const gameSrc = join(ROOT_DIR, 'game');
  const shotsSrc = join(ROOT_DIR, 'screenshots');

  copyDirectoryReadable(gameSrc, join(OUTPUT_DIR, 'game'));
  mkdirSync(join(OUTPUT_DIR, 'screenshots'), { recursive: true, mode: 0o755 });
  if (existsSync(shotsSrc)) {
    copyDirectoryReadable(shotsSrc, join(OUTPUT_DIR, 'screenshots'));
  }

  try {
    const dossierBytes = buildDossier(OUTPUT_DIR, GATE_CAPS);
    const dossierPath = join(OUTPUT_DIR, 'dossier.json');
    writeFileSync(dossierPath, dossierBytes, { mode: 0o644 });
    try {
      chmodSync(dossierPath, 0o644);
    } catch {
      // Safe on Windows.
    }
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`Solaris Grand Prix main.ts dossier refusal (${err.limit ?? 'rule'}): ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

run();

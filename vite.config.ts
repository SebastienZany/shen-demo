import { copyFileSync, createReadStream, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const DATA_FILES = ['shen.json', 'shen.bin', 'carving.jpg'] as const;
const MIME: Record<string, string> = {
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
};

/** Serves the 3 runtime files from movement/data at /data/* in dev and copies them into dist/data on build (no duplicate copies in git). */
function movementDataPlugin(): Plugin {
  const dataDir = resolve(import.meta.dirname, 'movement/data');
  let outDir = resolve(import.meta.dirname, 'dist');
  return {
    name: 'shen-movement-data',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/data', (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').split('?')[0] ?? '';
        if (!DATA_FILES.includes(name as (typeof DATA_FILES)[number])) return next();
        const file = resolve(dataDir, name);
        if (!existsSync(file)) return next();
        const ext = name.slice(name.lastIndexOf('.'));
        res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (process.env.VITE_DATA_BASE) return;
      const target = resolve(outDir, 'data');
      mkdirSync(target, { recursive: true });
      for (const name of DATA_FILES) {
        const src = resolve(dataDir, name);
        if (existsSync(src)) copyFileSync(src, resolve(target, name));
      }
    },
  };
}

export default defineConfig({
  root: '.',
  base: process.env.VITE_BASE || '/',
  plugins: [movementDataPlugin()],
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    target: 'es2023',
  },
});

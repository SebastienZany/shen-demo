# Shen (`shen-1`)

Clean, self-contained salvage of the Shen project (sculpture by Andrew Thomas Huang): primary sources, clean quad meshes, bug-fixed procedural swimming physics engine, and a standard Three.js real-time preview.

## Layout

| Folder | Contents |
|---|---|
| `originals/` | Full backup of the primary sources: Dropbox v23 (incl. ZBrush `.ztl` files), Dropbox v24 (incl. textures & `.mtl`), and `A Bestiary of Vanishings - combined documents.pdf`. |
| `mesh/` | Clean all-quad retopologized meshes (`shen-clean-light.glb` 27k quads, `shen-clean.glb` 109k quads, `shen-clean-finest.obj` 438k quads, `shen-clean.blend`) with symmetric limb rings, 38 non-overlapping UV islands, and 4K normal maps. |
| `movement/` | Procedural hydrodynamic swimming & 35-limb soft-body simulation (`movement/src/index.ts`), measurement utilities, and unit tests. |
| `preview/` | Standard Three.js + Vite real-time preview (Web Worker simulation, smooth welded normals, `MeshPhysicalMaterial` + `PCFSoftShadowMap`, Orbit/Look/Reach/Obstacle Pillar modes). |

## Quick start

```bash
npm install
npm run dev      # launch Three.js preview in your browser
npm run build    # production build into dist/
npm run types    # TypeScript type check
npm test         # run movement test suite
npm run bench    # benchmark one physics step + CPU skinning
```

## Key fixes applied over `shen-0`

- **Cut redundant water-field callbacks by >50%** (`3,312` vs `6,729` calls/step) by caching flow and acceleration between `prepare()` and `close()` across `fin.ts`, `limb.ts`, and `trunk.ts` (and fixed `tools/speed.ts` to use `STILL`).
- **Fixed collision pair key overflow/collisions** (`world.ts`): replaced 53-bit-overflowing numeric bit-packing with collision-free string keys across `sunk`, `nears`, `owns`, `begun`, and `save()`/`restore()`.
- **Removed shared module-level scratch globals** in `neck.ts`, `world.ts`, and `water.ts` for safe reentrancy.
- **Fixed `standAsSculpture()`** to reset in-place instead of allocating and discarding a 7 MB `new Shen(...)`.
- **Fixed edge-case crashes & allocation storms:** `unit([0,0,0])` zero-division guard (`vec.ts`), `radius: null` & `advance()` validation + `asCarved` clamping (`shen.ts`), eliminated 5-array-per-vertex allocations in `swim-job.ts`, and guarded ICP degenerate cases in `hang.ts`.
- **Added clean standard API exports** (`movement/src/index.ts`) and replaced the 62.5 MB custom WebGPU monolith (`Shen live.html` + 56k LOC `skin/`) with a standard Three.js + Vite preview.

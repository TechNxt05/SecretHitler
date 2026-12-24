# Art tools

These scripts built the 3D models and pictures in `apps/web/public`. The website does not need them to run.

Install once with `npm install` in this folder. It is kept out of the pnpm workspace.

| Script | What it does |
| --- | --- |
| `fetch.mjs <havenDir>` | Downloads the Poly Haven models and textures |
| `people.mjs <quaterniusDir> <outDir> [ids]` | Builds the ten players and their clothes |
| `scenes.mjs <havenDir> <outDir> [chamber\|square\|props]` | Builds the cabinet room, the square and the chair |
| `shot.mjs <outDir> <picture.png> id:clip:view ...` | Previews characters |
| `capture.mjs <outDir> "name=query@WIDTHxHEIGHT" ...` | Photographs `/studio`, which exists only in `next dev` |

After building, copy the `.glb` files to `apps/web/public/models`. If a scene changes, take its pictures in `apps/web/public/art` again.

`people.mjs` needs the free Quaternius Universal Base Characters and Universal Animation Library packs.

All source models and textures are CC0. They are credited on the `/credits` page.

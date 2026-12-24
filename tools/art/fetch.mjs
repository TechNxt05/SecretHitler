/** Downloads the Poly Haven (CC0) models and textures the scenes use. node fetch.mjs <folder> */
import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
const out = process.argv[2];
const MODELS = ['Chandelier_03', 'GreenChair_01', 'vintage_grandfather_clock_01', 'marble_bust_01', 'GothicCabinet_01', 'ClassicConsole_01', 'mantel_clock_01', 'fancy_picture_frame_01', 'fancy_picture_frame_02', 'book_encyclopedia_set_01', 'street_lamp_01', 'horse_statue_01'];
const TEXTURES = ['black_walnut_veneer_01', 'herringbone_parquet', 'marble_01', 'large_sandstone_blocks', 'grey_plaster', 'velour_velvet', 'fabric_leather_02', 'cobblestone_floor_04', 'roof_slates_02'];
const json = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
const save = async (url, file) => {
  if (await access(file).then(() => true, () => false)) return;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.from(await r.arrayBuffer()));
};
await Promise.all([
  ...MODELS.map(async (id) => {
    const g = (await json(id)).gltf['1k'].gltf;
    await Promise.all([save(g.url, path.join(out, id, `${id}.gltf`)), ...Object.entries(g.include).map(([f, i]) => save(i.url, path.join(out, id, f)))]);
  }),
  ...TEXTURES.map(async (id) => {
    const f = await json(id);
    await Promise.all([save(f.Diffuse['1k'].jpg.url, path.join(out, 'tex', `${id}.jpg`)), save(f.nor_gl['1k'].jpg.url, path.join(out, 'tex', `${id}-n.jpg`))]);
  }),
]);
console.log('fetched', MODELS.length, 'models and', TEXTURES.length, 'textures');

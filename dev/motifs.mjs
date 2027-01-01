// Developer tool: the small pictures of the garage (js/ui/menu/motif.js) into textures/menu/motif-*.webp.
// Usage: node dev/play.mjs --script=dev/motifs.mjs   (half a minute). Once a car, a rim or a body part looks different. ONLY=kaido86,parts
import { writeFileSync } from 'node:fs';
import { CAR_IDS } from '../js/car/build.js';
export default async (page) => {
  for (const id of process.env.ONLY?.split(',') ?? [...CAR_IDS, 'parts']) {
    const data = Buffer.from(await page.run(`const m = await import('/dev/motifs.js'); return ${id === 'parts' ? 'm.shootParts()' : `m.shootCar('${id}')`}`), 'base64');
    writeFileSync(new URL(`../textures/menu/motif-${id}.webp`, import.meta.url), data);
    console.log(id, Math.round(data.length / 1024), 'KB');
  }
};

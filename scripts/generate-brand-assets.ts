import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { BRAND_SVG } from '../src/lib/brand';

/** Regenerate all browser, app and crawler assets from the same mark as BrandLogo. */
async function main() {
  const svg = Buffer.from(BRAND_SVG);
  await writeFile('public/logo.svg', BRAND_SVG + '\n');
  await writeFile('src/app/icon.svg', BRAND_SVG + '\n');
  const outputs: [string, number, boolean?][] = [
    ['public/logo.png', 1200],
    ['public/icon-192.png', 192],
    ['public/icon-512.png', 512],
    ['public/icon-maskable-512.png', 512, true],
    ['src/app/icon.png', 512],
    ['src/app/apple-icon.png', 180],
  ];
  for (const [filename, size, maskable] of outputs) {
    // Keep the entire mark inside the maskable icon's central safe circle.
    const inset = maskable ? Math.round(size * 0.22) : 0;
    await sharp(svg).resize(size - inset * 2, size - inset * 2)
      .extend({ top: inset, right: inset, bottom: inset, left: inset, background: '#ffffff' })
      .png().toFile(filename);
  }

  // ICO supports PNG payloads: include native 16/32/48px entries for browser tabs.
  const sizes = [16, 32, 48];
  const images = await Promise.all(sizes.map(size => sharp(svg).resize(size, size).png().toBuffer()));
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((bytes, i) => {
    const entry = 6 + i * 16;
    header[entry] = sizes[i];
    header[entry + 1] = sizes[i];
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(bytes.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += bytes.length;
  });
  const ico = Buffer.concat([header, ...images]);
  await writeFile('src/app/favicon.ico', ico);
  await writeFile('public/favicon.ico', ico);
  console.log('Updated SVG, PNG, Apple, maskable and favicon assets.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });

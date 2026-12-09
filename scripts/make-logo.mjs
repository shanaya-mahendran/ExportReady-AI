// Crops the white margin from the supplied logo and writes two web assets.
//   public/logo.webp       full lockup, white background
//   public/logo-mark.webp  the mark only, white background
import sharp from "sharp";

const SOURCE = "assets/logo-source.webp";

const trimmed = await sharp(SOURCE).trim({ threshold: 30 }).toBuffer();
const meta = await sharp(trimmed).metadata();
const width = meta.width ?? 0;
const height = meta.height ?? 0;

await sharp(trimmed)
  .resize({ width: 900, withoutEnlargement: true })
  .webp({ quality: 92 })
  .toFile("public/logo.webp");

await sharp(trimmed)
  .extract({ left: 0, top: 0, width: Math.round(width * 0.3), height })
  .trim({ threshold: 30 })
  .resize({ width: 320, withoutEnlargement: true })
  .webp({ quality: 92 })
  .toFile("public/logo-mark.webp");

console.log(`logo: ${width}x${height}`);

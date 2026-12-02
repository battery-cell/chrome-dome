// Zero-dependency Cyberpunk App Icon Generator for Linux, macOS & Windows
// Generates build/icon.png (512x512 crisp pixel-art cyber-visor icon) and build/icon.ico (256x256 PNG-in-ICO)

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PALETTE = {
  '.': [9, 13, 20, 255],      // Deep dark backdrop
  'B': [17, 24, 38, 255],     // Dark surface
  'R': [34, 211, 238, 255],   // Neon cyan rim
  'K': [5, 8, 15, 255],       // Crisp outline
  'D': [30, 41, 59, 255],     // Dark steel
  'S': [203, 213, 225, 255],  // Chrome steel
  'W': [248, 250, 252, 255],  // Specular white
  'C': [34, 211, 238, 255],   // Visor cyan
  'M': [244, 114, 182, 255],  // Mantis magenta accent
  'N': [30, 58, 95, 255],     // Cyber jacket navy
  'H': [226, 184, 155, 255],  // Skin tone
};

// 16x16 iconic CHROME // SPRAWL cyberpunk runner emblem (upscaled cleanly 32x -> 512x512!)
const ICON_16 = [
  '.RRRRRRRRRRRRRR.',
  'RBBBBBBBBBBBBBBR',
  'RBBBBKKKKKKBBBBR',
  'RBBBKDDDDDDKBBBR',
  'RBBKDDWWWWDDKBBR',
  'RBBKDKCCCCKDKBBR',
  'RBBKDMCCCCMDKBBR',
  'RBBBKHHHHHHKBBBR',
  'RBBKKNNNNNNKKBBR',
  'RBKNNNCCCCNNNKB.',
  'RBKNNNNNNNNNNKBR',
  'RBKDNNSNNSNNDKBR',
  'RBBKNNNNNNNNKBBR',
  'RBBBKMMKKMMKBBBR',
  'RBBBBBBBBBBBBBBR',
  '.RRRRRRRRRRRRRR.',
];
// Fix row 9 trailing border cleanly
ICON_16[9] = 'RBKNNNCCCCNNNKBR';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderPNG(size) {
  const scale = size / 16;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 4 + 1);
    raw[rowOff] = 0; // filter None
    const gy = Math.floor(y / scale);
    const gridRow = ICON_16[gy];
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / scale);
      const ch = gridRow[gx];
      const rgba = PALETTE[ch] || PALETTE['.'];
      const pxOff = rowOff + 1 + x * 4;
      // Round outer corners smoothly to transparent
      const corner = (gx === 0 || gx === 15) && (gy === 0 || gy === 15);
      raw[pxOff] = rgba[0];
      raw[pxOff + 1] = rgba[1];
      raw[pxOff + 2] = rgba[2];
      raw[pxOff + 3] = corner ? 0 : rgba[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapPngAsIco(pngBuf) {
  // Modern Windows Vista+ ICO wrapping a 256x256 PNG directly
  const header = Buffer.alloc(6 + 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = icon
  header.writeUInt16LE(1, 4); // count = 1
  header[6] = 0; // width 0 means 256
  header[7] = 0; // height 0 means 256
  header[8] = 0; // color palette
  header[9] = 0; // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(pngBuf.length, 14); // image size
  header.writeUInt32LE(22, 18); // image offset
  return Buffer.concat([header, pngBuf]);
}

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });
const png512 = renderPNG(512);
const png256 = renderPNG(256);
fs.writeFileSync(path.join(outDir, 'icon.png'), png512);
fs.writeFileSync(path.join(outDir, 'icon.ico'), wrapPngAsIco(png256));
console.log('Generated build/icon.png (512x512) and build/icon.ico (256x256).');

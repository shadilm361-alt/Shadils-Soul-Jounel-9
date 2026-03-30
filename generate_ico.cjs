const fs = require('fs');
const path = require('path');

// Basic BMP to ICO converter for a single image (32bpp)
function createIco(pngBuffer) {
  const HEADER_SIZE = 6;
  const ENTRY_SIZE = 16;
  const buffer = Buffer.alloc(HEADER_SIZE + ENTRY_SIZE + pngBuffer.length);

  // Reserved (0-1)
  buffer.writeUInt16LE(0, 0);
  // Type (2-3) - 1 for icon
  buffer.writeUInt16LE(1, 2);
  // Count (4-5) - 1 image
  buffer.writeUInt16LE(1, 4);

  // Entry: Width (0)
  buffer.writeUInt8(0, 6); // 256px is 0
  // Entry: Height (1)
  buffer.writeUInt8(0, 7); // 256px is 0
  // Entry: Palette count (2) - 0 for >256 colors
  buffer.writeUInt8(0, 8);
  // Entry: Reserved (3)
  buffer.writeUInt8(0, 9);
  // Entry: Color planes (4-5) - 1
  buffer.writeUInt16LE(1, 10);
  // Entry: Bits per pixel (6-7) - 32
  buffer.writeUInt16LE(32, 12);
  // Entry: Size of image data (8-11)
  buffer.writeUInt32LE(pngBuffer.length, 14);
  // Entry: Offset (12-15)
  buffer.writeUInt32LE(HEADER_SIZE + ENTRY_SIZE, 18);

  // Body
  pngBuffer.copy(buffer, HEADER_SIZE + ENTRY_SIZE);
  return buffer;
}

const inputPath = path.join(__dirname, 'icon.png');
const outputPath = path.join(__dirname, 'icon.ico');

if (fs.existsSync(inputPath)) {
  const png = fs.readFileSync(inputPath);
  const ico = createIco(png);
  fs.writeFileSync(outputPath, ico);
  console.log('Successfully generated icon.ico from icon.png!');
} else {
  console.error('Error: icon.png not found!');
}

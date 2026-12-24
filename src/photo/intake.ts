export type Photo = { type: "image/jpeg"; bytes: ArrayBuffer; width: number; height: number };
export type Picture = { photo: Photo; image: ImageBitmap };
export const maxBytes = 40 * 1048576;

export function dimensions(width: number, height: number) {
  const factor = Math.min(1, 4096 / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

export async function decode(photo: Photo): Promise<Picture> {
  const image = await createImageBitmap(new Blob([photo.bytes], { type: photo.type }));
  if (image.width !== photo.width || image.height !== photo.height) {
    image.close();
    throw new Error("Invalid image dimensions");
  }
  return { image, photo };
}

// WebKit adds its own EXIF even to a blank canvas. Visit only length-prefixed
// headers before Start Of Scan, preserving the ICC profile and compressed pixels.
export function stripExif(bytes: ArrayBuffer) {
  const jpeg = new Uint8Array(bytes);
  let write = 2;
  for (let read = 2; read < jpeg.length; ) {
    const marker = jpeg[read + 1];
    if (marker === 0xda || marker === 0xd9) {
      if (write === read) return bytes;
      jpeg.copyWithin(write, read);
      return bytes.slice(0, write + jpeg.length - read);
    }
    const size = 2 + jpeg[read + 2] * 256 + jpeg[read + 3];
    if (jpeg[read] !== 0xff || !(size >= 4 && read + size <= jpeg.length)) break;
    const exif =
      marker === 0xe1 && [69, 120, 105, 102, 0, 0].every((byte, i) => jpeg[read + 4 + i] === byte);
    if (!exif) {
      if (write !== read) jpeg.copyWithin(write, read, read + size);
      write += size;
    }
    read += size;
  }
  throw new Error("Invalid canvas JPEG");
}

export async function intake(file: Blob): Promise<Picture> {
  if (file.size > maxBytes) throw new RangeError("40 MB");
  // Apply orientation before measuring. Re-encode even small JPEGs to strip GPS.
  const original = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { width, height } = dimensions(original.width, original.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    // Phone cameras shoot Display P3. An sRGB canvas would dull saturated colors for good.
    const context = canvas.getContext("2d", { colorSpace: "display-p3" });
    if (!context) throw new Error("Canvas unavailable");
    context.imageSmoothingQuality = "high";
    context.drawImage(original, 0, 0, width, height);
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("JPEG encoding failed"))),
        "image/jpeg",
        0.93,
      );
    });
    return decode({
      type: "image/jpeg",
      bytes: stripExif(await jpeg.arrayBuffer()),
      width,
      height,
    });
  } finally {
    original.close();
    canvas.width = 0;
  }
}

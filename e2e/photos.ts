import jpeg from "jpeg-js";
import piexif from "piexifjs";

// Red on the left, blue on the right. With EXIF orientation 6 red must end up on top.
export function photo(width = 1200, height = 800, orientation = 1) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = x < width / 2 ? 230 : 25;
      data[i + 1] = 40 + Math.floor((y * 120) / height);
      data[i + 2] = x < width / 2 ? 20 : 225;
      data[i + 3] = 255;
    }
  const bytes = jpeg.encode({ width, height, data }, 90).data;
  const exif = piexif.dump({
    "0th": { [piexif.ImageIFD.Orientation]: orientation },
    GPS: {
      [piexif.GPSIFD.GPSLatitudeRef]: "N",
      [piexif.GPSIFD.GPSLatitude]: [
        [35, 1],
        [40, 1],
        [0, 1],
      ],
      [piexif.GPSIFD.GPSLongitudeRef]: "E",
      [piexif.GPSIFD.GPSLongitude]: [
        [139, 1],
        [40, 1],
        [0, 1],
      ],
    },
  });
  return {
    name: "test.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(piexif.insert(exif, bytes.toString("binary")), "binary"),
  };
}

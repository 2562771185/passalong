import { writeFileSync } from "node:fs";
import { PNG } from "pngjs";

for (const size of [192, 512]) {
  const img = new PNG({ width: size, height: size });
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const x = col / size,
        y = row / size;
      const knob = (a, b) => Math.hypot(x - a, y - b) < 0.095;
      const square = x > 0.21 && x < 0.73 && y > 0.27 && y < 0.79;
      const piece =
        (square || knob(0.47, 0.21) || knob(0.79, 0.53)) && !knob(0.25, 0.53) && !knob(0.47, 0.75);
      img.data.set(piece ? [251, 251, 249, 255] : [228, 71, 46, 255], (row * size + col) * 4);
    }
  writeFileSync(`public/piece-${size}.png`, PNG.sync.write(img));
}

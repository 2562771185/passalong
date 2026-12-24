import jpeg from "jpeg-js";
import piexif from "piexifjs";
import { expect, it } from "vitest";
import { photo } from "../../e2e/photos";
import { dimensions, maxBytes, stripExif } from "./intake";

it("intake limits the long edge after orientation without enlarging small photos", () => {
  expect(maxBytes).toBe(41943040);
  expect(dimensions(6000, 4000)).toEqual({ width: 4096, height: 2731 });
  expect(dimensions(4000, 6000)).toEqual({ width: 2731, height: 4096 });
  expect(dimensions(640, 480)).toEqual({ width: 640, height: 480 });
});

it("intake removes the EXIF header without touching JPEG pixels", () => {
  const original = photo(64, 48, 6).buffer;
  const cleaned = Buffer.from(stripExif(Uint8Array.from(original).buffer));
  expect(original.includes("Exif\0\0")).toBe(true);
  expect(cleaned.includes("Exif\0\0")).toBe(false);
  expect(piexif.load(cleaned.toString("binary")).GPS).toEqual({});
  expect(jpeg.decode(cleaned).data).toEqual(jpeg.decode(original).data);
});

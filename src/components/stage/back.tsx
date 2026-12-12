"use client";

import Link from "next/link";
import { useEffect, useRef, type MouseEvent } from "react";
import { traceArrow } from "@/components/stage/painters";
import { bayerValues, DOT_CSS_PIXELS, INK, PAPER } from "@/components/stage/print-engine";
import styles from "./back.module.css";

// The "Email me" arrow, turned to point back, printed through the same
// three-level ordered dither as the rest of the page.
const LENGTH = 26;
const HEIGHT = 20;
const BAYER = bayerValues(8);

function Arrow() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!surface || !context) return;
    surface.width = LENGTH;
    surface.height = HEIGHT;

    context.fillStyle = "#000";
    context.fillRect(0, 0, LENGTH, HEIGHT);
    context.save();
    context.translate(LENGTH, HEIGHT / 2);
    context.rotate(Math.PI);
    context.scale(LENGTH, LENGTH);
    const shaft = context.createLinearGradient(0, 0, 1, 0);
    shaft.addColorStop(0, "rgb(77,77,77)");
    shaft.addColorStop(1, "rgb(255,255,255)");
    context.fillStyle = shaft;
    traceArrow(context);
    context.fill();
    context.restore();

    const image = context.getImageData(0, 0, LENGTH, HEIGHT);
    const pixels = image.data;
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < LENGTH; x += 1) {
        const at = (y * LENGTH + x) * 4;
        const scaled = (pixels[at] / 255) * 2;
        const whole = Math.floor(scaled);
        const threshold = (BAYER[(y % 8) * 8 + (x % 8)] + 0.5) / 64;
        const level = Math.min(2, whole + (scaled - whole >= threshold ? 1 : 0)) / 2;
        for (let channel = 0; channel < 3; channel += 1) {
          pixels[at + channel] = Math.round((INK[channel] + (PAPER[channel] - INK[channel]) * level) * 255);
        }
        pixels[at + 3] = level > 0 ? 255 : 0;
      }
    }
    context.putImageData(image, 0, 0);
  }, []);

  return (
    <canvas
      ref={canvas}
      className={styles.arrow}
      style={{ width: LENGTH * DOT_CSS_PIXELS, height: HEIGHT * DOT_CSS_PIXELS }}
      aria-hidden="true"
    />
  );
}

// Sits at the top of the hero and scrolls away with it. Pinned and blended
// over the stage it would make the browser recomposite the hero every frame.
export function Back({ onClick }: { onClick?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  return (
    <Link href="/" className={styles.back} aria-label="Back" onClick={onClick}>
      <Arrow />
    </Link>
  );
}

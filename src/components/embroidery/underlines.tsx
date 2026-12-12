"use client";

import { useEffect, useRef } from "react";
import { stitch } from "./embroidery";

// Links in the parent are underlined with a running stitch in cream thread.
// Each line of a link gets a whole number of stitches, centred under it, so
// no stitch is ever cut short.
const LENGTH = 8;
const GAP = 4;
const THICKNESS = 6;

export function Underlines({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = canvas.current;
    const host = surface?.parentElement;
    const context = surface?.getContext("2d");
    if (!surface || !host || !context) return;

    const draw = () => {
      const ratio = window.devicePixelRatio || 1;
      const box = host.getBoundingClientRect();
      surface.width = Math.round(box.width * ratio);
      surface.height = Math.round(box.height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, box.width, box.height);
      for (const link of host.querySelectorAll("a")) {
        // Just under the letters: the link's box reaches down through its padding.
        const style = getComputedStyle(link);
        const below = parseFloat(style.fontSize) * 0.12 - parseFloat(style.paddingBottom);
        for (const line of link.getClientRects()) {
          const count = Math.floor((line.width + GAP) / (LENGTH + GAP));
          if (count < 1) continue;
          let x = line.left - box.left + (line.width - (count * (LENGTH + GAP) - GAP)) / 2;
          const y = line.bottom - box.top + below;
          for (let index = 0; index < count; index += 1, x += LENGTH + GAP) {
            stitch(context, THICKNESS, ratio, [x, y, x + LENGTH, y], "c");
          }
        }
      }
    };

    draw();
    document.fonts.ready.then(draw);
    const resize = new ResizeObserver(draw);
    resize.observe(host);
    return () => resize.disconnect();
  }, []);

  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}

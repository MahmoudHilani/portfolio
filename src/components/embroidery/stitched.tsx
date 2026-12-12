"use client";

import { useEffect, useRef } from "react";
import { sew, stitchesOf } from "./embroidery";

// A small chart cross-stitched in the same thread and at the same stitch size
// as the râu, with a stitch of bare linen round it. Unless it comes finished,
// each stitch goes in once, in a random order.

// Each top leg starts after its bottom leg has been sewn.
function timings(count: number) {
  return Array.from({ length: count }, () => {
    const begin = Math.random() * 1.9;
    const bottom = begin + 0.35 + Math.random() * 0.45;
    const top = bottom + Math.random() * 0.2;
    return { bottom: [begin, bottom], top: [top, top + 0.35 + Math.random() * 0.45] };
  });
}

export function Stitched({
  chart,
  label,
  finished = false,
  className,
}: {
  chart: string[];
  label?: string;
  finished?: boolean;
  className?: string;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const across = Math.max(...chart.map((line) => line.length)) + 2;
  const along = chart.length + 2;

  useEffect(() => {
    const host = frame.current;
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!host || !surface || !context) return;

    const stitches = chart.flatMap((line, y) => stitchesOf(line).map((stitch) => ({ ...stitch, y })));
    const still = finished || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const spans = timings(stitches.length);
    const duration = Math.max(...spans.map(({ top }) => top[1]));
    let raf = 0;

    // The stitch size comes from the page (--cell), so it matches the râu.
    const size = () => {
      const ratio = window.devicePixelRatio || 1;
      surface.width = Math.round(host.clientWidth * ratio);
      surface.height = Math.round(host.clientHeight * ratio);
    };

    const draw = (now: number) => {
      const t = still ? duration : (now - start) / 1000;
      const ratio = window.devicePixelRatio || 1;
      const cell = host.clientHeight / along;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, host.clientWidth, host.clientHeight);
      // Every bottom leg first, then every top leg across them.
      for (const rising of [true, false]) {
        stitches.forEach((stitch, index) => {
          const [from, to] = rising ? spans[index].bottom : spans[index].top;
          const drawn = Math.min(1, (t - from) / (to - from));
          const eased = drawn * drawn * (3 - 2 * drawn);
          if (drawn > 0) sew(context, cell, ratio, { ...stitch, rising }, (stitch.y + 1) * cell, eased);
        });
      }
      return t < duration;
    };

    // Sews only while it can be seen.
    let visible = true;
    const loop = (now: number) => {
      if (draw(now) && visible) raf = requestAnimationFrame(loop);
    };
    size();
    loop(performance.now());
    const resize = new ResizeObserver(() => {
      size();
      draw(performance.now());
    });
    resize.observe(host);
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible && !still) raf = requestAnimationFrame(loop);
    });
    sight.observe(host);
    return () => {
      resize.disconnect();
      sight.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [chart, along, finished]);

  return (
    <span
      ref={frame}
      className={className}
      style={{
        position: "relative",
        flex: "none",
        width: `calc(${across} * var(--cell))`,
        height: `calc(${along} * var(--cell))`,
      }}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </span>
  );
}

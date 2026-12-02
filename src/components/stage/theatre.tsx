"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "@/app/home.module.css";
import { works, type Work } from "@/lib/works";
import { paintContact, paintHero, type Rect, type Viewport } from "./painters";
import { DOT_CSS_PIXELS, PrintEngine } from "./print-engine";
import { imagesFor, paintScene, paintWaiting, type Scene } from "./scenes";
import { Sheet } from "./sheet";

type Act =
  | { id: "name"; kind: "name" }
  | { id: string; kind: "work"; work: Work }
  | { id: "contact"; kind: "contact" };

const acts: Act[] = [
  { id: "name", kind: "name" },
  ...works.map((work) => ({ id: work.id, kind: "work" as const, work })),
  { id: "contact", kind: "contact" },
];

const INTRO_MS = 1700;
const SHIMMER_MS = 150;
const PHONE_DOT_CSS_PIXELS = 1.5;

const EMAIL = "mahmoudhilani18@gmail.com";
const PAPER_COLOR = "#f0efe9";
const INK_COLOR = "#11110f";

function approach(value: number, target: number, step: number) {
  return value < target
    ? Math.min(target, value + step)
    : Math.max(target, value - step);
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

function readViewport(act: HTMLElement): Viewport {
  const bounds = act.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const compact = bounds.width <= 800;
  const dot = Math.max(
    1,
    Math.round((compact ? PHONE_DOT_CSS_PIXELS : DOT_CSS_PIXELS) * ratio),
  );
  const cols = Math.ceil((bounds.width * ratio) / dot);
  const rows = Math.ceil((bounds.height * ratio) / dot);
  const dotCss = dot / ratio;
  return {
    width: cols * dotCss,
    height: rows * dotCss,
    cols,
    rows,
    gutter: compact ? 18 : bounds.width * 0.024,
    compact,
    portrait: compact && bounds.height > bounds.width * 1.2,
    font: getComputedStyle(document.documentElement)
      .getPropertyValue("--font-bricolage")
      .trim(),
  };
}

function placeHit(element: HTMLElement | null, hit: Rect | undefined) {
  if (!element || !hit) return;
  element.style.left = `${hit.x}px`;
  element.style.top = `${hit.y}px`;
  element.style.width = `${hit.w}px`;
  element.style.height = `${hit.h}px`;
}

export function Theatre() {
  const sceneRefs = useRef(new Map<string, HTMLCanvasElement>());
  const hitRefs = useRef(new Map<string, HTMLElement>());
  const openRef = useRef<Work | null>(null);

  const [stage, setStage] = useState<"pending" | "live" | "flat">("pending");
  const [open, setOpen] = useState<Work | null>(null);

  // Every scene is its own canvas in the page, so the browser scrolls real
  // pixels. The hero prints straight into its canvas every frame it is in
  // view. The rest share one offscreen engine and are copied into their
  // canvas only when they change: a film frame, a picture arriving.
  useEffect(() => {
    const scenes = sceneRefs.current;
    const heroCanvas = scenes.get("name");
    const first = heroCanvas?.parentElement;
    if (!heroCanvas || !first) return;

    const hero = PrintEngine.create(heroCanvas);
    const engine = PrintEngine.create();
    if (!hero || !engine) {
      setStage("flat");
      return;
    }

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const actById = new Map(acts.map((act) => [act.id, act]));
    let frameRequest = 0;
    let disposed = false;
    let portrait: HTMLImageElement | null = null;
    let terrain: HTMLImageElement | null = null;
    let viewport: Viewport | null = null;
    // The browser's bars and the strip behind them take the colour of the
    // scene in view, so paper scenes don't sit between two black bands.
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    let tint = "";
    const setTint = (color: string) => {
      if (color === tint) return;
      tint = color;
      document.documentElement.style.backgroundColor = color;
      document.body.style.backgroundColor = color;
      themeMeta?.setAttribute("content", color);
    };
    const isPaperAct = (act: Act) =>
      act.kind === "work" && films.get(act.id)?.scene.plates[0].paper === true;

    const pictures = new Map<string, HTMLImageElement[]>();
    const films = new Map<string, { scene: Scene; at: number; lastAt: number }>();
    const state = { intro: calm ? 1 : 0, strength: 0, phase: 0, lastPhaseAt: 0, lastAt: 0 };
    const pointer = { x: 0.62, y: 0.46, clientX: 0, clientY: 0, used: false };

    const print = (id: string) => {
      if (id === "name") {
        if (!hero.has("name")) return;
        hero.draw({
          plate: "name",
          intro: state.intro,
          light: [pointer.x, pointer.y, state.strength],
          lens: calm ? 0 : 0.03,
          phase: state.phase,
        });
        return;
      }
      const target = scenes.get(id);
      if (!target || !engine.has(id)) return;
      engine.draw({ plate: id, intro: 1, light: [0, 0, 0], lens: 0, phase: 0 });
      target.getContext("2d")!.drawImage(engine.canvas, 0, 0);
    };

    const upload = (id: string, canvas: HTMLCanvasElement) => {
      (id === "name" ? hero : engine).upload(id, canvas);
      print(id);
    };

    const paintWork = (work: Work) => {
      if (!viewport) return;
      const needed = imagesFor(work.art);
      const loaded = pictures.get(work.id);
      const scene =
        needed.length > 0 && !loaded
          ? paintWaiting(viewport, work)
          : paintScene(viewport, work, loaded ?? []);
      films.set(work.id, { scene, at: 0, lastAt: 0 });
      upload(work.id, scene.plates[0].canvas);
      placeHit(hitRefs.current.get(work.id) ?? null, scene.hit);
    };

    // Pictures arrive as their scene nears the screen, each repainting only it.
    const requested = new Set<string>();
    const loadPictures = (work: Work) => {
      const needed = imagesFor(work.art);
      if (needed.length === 0 || requested.has(work.id)) return;
      requested.add(work.id);
      void Promise.all(needed.map(loadImage))
        .then((images) => {
          if (disposed) return;
          pictures.set(work.id, images);
          paintWork(work);
        })
        .catch(() => undefined);
    };

    const paintContactPlate = () => {
      if (!viewport || !terrain) return;
      const contact = paintContact(viewport, terrain);
      upload("contact", contact.canvas);
      placeHit(hitRefs.current.get("contact") ?? null, contact.hit);
    };

    const paintAll = () => {
      if (!portrait) return;
      viewport = readViewport(first);
      hero.resize(viewport.cols, viewport.rows);
      engine.resize(viewport.cols, viewport.rows);
      for (const [id, canvas] of scenes) {
        if (id !== "name") {
          canvas.width = viewport.cols;
          canvas.height = viewport.rows;
        }
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
      }
      upload("name", paintHero(viewport, portrait).canvas);
      works.forEach(paintWork);
      paintContactPlate();
    };

    // Only scenes on or near the screen animate or load pictures.
    const near = new Set<string>();
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const { id } = entry.target as HTMLElement;
          if (entry.isIntersecting) near.add(id);
          else near.delete(id);
        }
      },
      { rootMargin: "50% 0px" },
    );
    for (const canvas of scenes.values()) watcher.observe(canvas.parentElement!);

    const onPointer = (event: PointerEvent) => {
      pointer.clientX = event.clientX;
      pointer.clientY = event.clientY;
      pointer.used = pointer.used || event.pointerType === "mouse";
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });

    const tick = (now: number) => {
      frameRequest = requestAnimationFrame(tick);
      const elapsed = Math.min(50, now - (state.lastAt || now));
      state.lastAt = now;
      if (!viewport || openRef.current) return;

      const inView = Math.min(acts.length - 1, Math.round(window.scrollY / first.offsetHeight));
      setTint(isPaperAct(acts[inView]) ? PAPER_COLOR : INK_COLOR);

      const changed = new Set<string>();

      if (state.intro < 1) {
        state.intro = approach(state.intro, 1, elapsed / INTRO_MS);
        changed.add("name");
      } else {
        // Nothing heavy starts until the intro has played.
        for (const id of near) {
          const act = actById.get(id);
          if (act?.kind === "work") loadPictures(act.work);
        }
      }

      // A light follows the mouse across the portrait, pinching what it
      // passes over. Without a mouse it wanders by itself.
      if (near.has("name") && !calm) {
        let targetX = 0.5 + Math.sin(now / 2300) * 0.34;
        let targetY = 0.48 + Math.sin(now / 1700 + 1) * 0.26;
        if (pointer.used) {
          const bounds = first.getBoundingClientRect();
          targetX = (pointer.clientX - bounds.left) / bounds.width;
          targetY = (pointer.clientY - bounds.top) / bounds.height;
        }
        const follow = 1 - Math.exp(-elapsed / 70);
        pointer.x += (targetX - pointer.x) * follow;
        pointer.y += (targetY - pointer.y) * follow;
        state.strength = approach(state.strength, 1, elapsed / 900);
        if (now - state.lastPhaseAt >= SHIMMER_MS) {
          state.phase = (state.phase + 1) % 4;
          state.lastPhaseAt = now;
        }
        changed.add("name");
      }

      if (!calm) {
        for (const film of films.values()) {
          const paint = film.scene.unpainted?.shift();
          if (!paint) continue;
          film.scene.plates.push(paint());
          break;
        }

        for (const id of near) {
          const film = films.get(id);
          if (film?.scene.live) {
            engine.upload(id, film.scene.live(now));
            changed.add(id);
            continue;
          }
          if (!film || film.scene.plates.length < 2) continue;
          if (now - film.lastAt < film.scene.interval) continue;
          film.lastAt = now;
          film.at = (film.at + 1) % film.scene.plates.length;
          engine.upload(id, film.scene.plates[film.at].canvas);
          changed.add(id);
        }
      }

      for (const id of changed) print(id);
    };

    const start = async () => {
      try {
        const [face] = await Promise.all([
          loadImage("/portrait-hero-wide.webp"),
          // A missing local fallback face rejects the whole load even when
          // the web font itself arrived, so print with whatever did load.
          document.fonts
            .load(
              `500 200px ${getComputedStyle(document.documentElement).getPropertyValue("--font-bricolage")}`,
              "Ag",
            )
            .catch(() => undefined),
        ]);
        await document.fonts.ready;
        if (disposed) return;
        portrait = face;
        paintAll();
        setStage("live");
        frameRequest = requestAnimationFrame(tick);

        // Only the first scene holds up the curtain.
        terrain = await loadImage("/footer-terrain.webp");
        if (disposed) return;
        paintContactPlate();
      } catch {
        if (!disposed) setStage("flat");
      }
    };
    void start();

    let resizeTimer = 0;
    let lastWidth = first.clientWidth;
    let lastHeight = first.clientHeight;
    const resizeObserver = new ResizeObserver(() => {
      if (first.clientWidth === lastWidth && first.clientHeight === lastHeight) return;
      lastWidth = first.clientWidth;
      lastHeight = first.clientHeight;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(paintAll, 120);
    });
    resizeObserver.observe(first);

    const onLost = () => setStage("flat");
    heroCanvas.addEventListener("webglcontextlost", onLost);
    engine.canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameRequest);
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      watcher.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      heroCanvas.removeEventListener("webglcontextlost", onLost);
      engine.canvas.removeEventListener("webglcontextlost", onLost);
      document.documentElement.style.removeProperty("background-color");
      document.body.style.removeProperty("background-color");
      themeMeta?.setAttribute("content", INK_COLOR);
    };
  }, []);

  const show = useCallback((work: Work | null) => {
    openRef.current = work;
    setOpen(work);
  }, []);

  // Opening a sheet makes the stage inert, which drops focus, so the opener
  // is kept here and handed focus back once the sheet is gone.
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open) return;
    openerRef.current?.focus({ preventScroll: true });
    openerRef.current = null;
  }, [open]);

  // Each open sheet is a history entry, so back closes it and forward
  // reopens it. Next.js keeps its own router state in the same object.
  const openWork = (work: Work) => {
    window.history.pushState({ ...window.history.state, work: work.id }, "");
    if (document.activeElement instanceof HTMLElement) {
      openerRef.current = document.activeElement;
    }
    show(work);
  };

  const closeWork = useCallback(() => {
    if (window.history.state?.work) window.history.back();
    else show(null);
  }, [show]);

  useEffect(() => {
    const onPop = () => {
      const id = window.history.state?.work;
      show(works.find((work) => work.id === id) ?? null);
    };
    // A reload keeps the entry, so it keeps the sheet too.
    onPop();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [show]);

  const scene = (id: string) => (element: HTMLCanvasElement | null) => {
    if (element) sceneRefs.current.set(id, element);
  };
  const year = new Date().getFullYear();

  return (
    <main className={styles.theatre} data-stage={stage} inert={open !== null}>
      <section id="name" className={styles.act}>
        <canvas ref={scene("name")} className={styles.scene} aria-hidden="true" />
        <h1>Mahmoud Hilani</h1>
        <p>Software Engineer, Dublin</p>
      </section>

      {works.map((work) => (
        <section id={work.id} key={work.id} className={styles.act}>
          <canvas ref={scene(work.id)} className={styles.scene} aria-hidden="true" />
          <h2>
            {work.playable ? (
              <button
                ref={(element) => {
                  if (element) hitRefs.current.set(work.id, element);
                }}
                type="button"
                className={styles.hit}
                onClick={() => openWork(work)}
              >
                {work.title}
              </button>
            ) : (
              <a
                ref={(element) => {
                  if (element) hitRefs.current.set(work.id, element);
                }}
                className={styles.hit}
                href={work.href}
                target="_blank"
                rel="noreferrer"
              >
                {work.title}
              </a>
            )}
          </h2>
          {work.playable && (
            <a href={work.href} target="_blank" rel="noreferrer">
              {work.action}
            </a>
          )}
        </section>
      ))}

      <section id="contact" className={styles.act}>
        <canvas ref={scene("contact")} className={styles.scene} aria-hidden="true" />
        <a
          ref={(element) => {
            if (element) hitRefs.current.set("contact", element);
          }}
          className={styles.hit}
          href={`mailto:${EMAIL}`}
        >
          Email me
        </a>
        <div className={styles.credits}>
          <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          <span>© {year} Mahmoud Hilani</span>
          <nav aria-label="Social links">
            <a href="https://github.com/MahmoudHilani">GitHub</a>
            <a href="https://www.linkedin.com/in/mahmoud-hilani/">LinkedIn</a>
            <a href="https://x.com/MahmoodHilani">X</a>
          </nav>
        </div>
      </section>

      {open && <Sheet key={open.id} work={open} onClose={closeWork} />}
    </main>
  );
}

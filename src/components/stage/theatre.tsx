"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "@/app/home.module.css";
import { works, type Work } from "@/lib/works";
import { paintContact, paintHero, type Rect, type Viewport } from "./painters";
import { DOT_CSS_PIXELS, PrintEngine } from "./print-engine";
import { imagesFor, isLive, paintScene, paintWaiting, type Scene } from "./scenes";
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
const PAINT_GAP_MS = 120;
const PHONE_DOT_CSS_PIXELS = 1.5;
// On a phone the projects print finer than the hero, so their smaller type
// stays legible on a narrow screen.
const PHONE_SCENE_DOT_CSS_PIXELS = 1;

const EMAIL = "hilanimahmoud@icloud.com";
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

function readViewport(act: HTMLElement, [wide, phone]: readonly [number, number]): Viewport {
  const bounds = act.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const compact = bounds.width <= 800;
  const dot = Math.max(
    1,
    Math.round((compact ? phone : wide) * ratio),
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

// `origin` is the point on screen the hero is revealed from, such as where a
// visitor clicked to get here.
export function Theatre({ origin }: { origin?: { x: number; y: number } }) {
  const sceneRefs = useRef(new Map<string, HTMLCanvasElement>());
  const hitRefs = useRef(new Map<string, HTMLElement>());
  const openRef = useRef<Work | null>(null);

  const [stage, setStage] = useState<"pending" | "live" | "flat">("pending");
  const [open, setOpen] = useState<Work | null>(null);

  // Every scene is its own canvas in the page, so the browser scrolls real
  // pixels. Scenes that move every frame, the hero among them, print straight
  // into their own canvas. The rest share one offscreen engine and are copied
  // into their canvas only when they change: a film frame, a picture arriving.
  // A copy every frame would stall the page.
  useEffect(() => {
    const scenes = sceneRefs.current;
    const heroCanvas = scenes.get("name");
    const first = heroCanvas?.parentElement;
    // Every act after the hero shares one size, shorter than the screen on phones.
    const later = scenes.get("contact")?.parentElement;
    if (!heroCanvas || !first || !later) return;

    const ownIds = ["name", "contact", ...works.filter((work) => isLive(work.art)).map((work) => work.id)];
    const own = new Map<string, PrintEngine>();
    for (const id of ownIds) {
      const printer = PrintEngine.create(scenes.get(id));
      if (printer) own.set(id, printer);
    }
    const engine = PrintEngine.create();
    if (!engine || own.size < ownIds.length) {
      setStage("flat");
      return;
    }
    const hero = own.get("name")!;
    const engineFor = (id: string) => own.get(id) ?? engine;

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
    const themeBefore = themeMeta?.getAttribute("content");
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
    const state = { intro: calm ? 1 : 0, strength: 0, phase: 0, lastPhaseAt: 0, lastAt: 0, lastPaintAt: 0 };
    const heroBounds = first.getBoundingClientRect();
    const revealFrom = origin
      ? ([(origin.x - heroBounds.left) / heroBounds.width, (origin.y - heroBounds.top) / heroBounds.height] as const)
      : undefined;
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
          origin: revealFrom,
        });
        return;
      }
      const printer = engineFor(id);
      const target = scenes.get(id);
      if (!target || !printer.has(id)) return;
      printer.draw({ plate: id, intro: 1, light: [0, 0, 0], lens: 0, phase: 0 });
      if (printer === engine) target.getContext("2d")!.drawImage(engine.canvas, 0, 0);
    };

    const upload = (id: string, canvas: HTMLCanvasElement) => {
      engineFor(id).upload(id, canvas);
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
      const { canvas, hit, live } = paintContact(viewport, terrain);
      films.set("contact", {
        scene: { plates: [{ canvas, paper: false }], interval: 32, hit, live },
        at: 0,
        lastAt: 0,
      });
      upload("contact", canvas);
      placeHit(hitRefs.current.get("contact") ?? null, hit);
    };

    const backlog: (() => void)[] = [];
    const paintAll = () => {
      if (!portrait) return;
      const heroView = readViewport(first, [DOT_CSS_PIXELS, PHONE_DOT_CSS_PIXELS]);
      viewport = readViewport(later, [DOT_CSS_PIXELS, PHONE_SCENE_DOT_CSS_PIXELS]);
      engine.resize(viewport.cols, viewport.rows);
      for (const [id, canvas] of scenes) {
        const size = id === "name" ? heroView : viewport;
        const printer = own.get(id);
        if (printer) {
          printer.resize(size.cols, size.rows);
        } else {
          canvas.width = size.cols;
          canvas.height = size.rows;
        }
        canvas.style.width = `${size.width}px`;
        canvas.style.height = `${size.height}px`;
      }
      upload("name", paintHero(heroView, portrait).canvas);
      // Only the hero paints now. The rest wait their turn in the tick, one
      // per frame once the intro has played, so the reveal never stutters.
      backlog.length = 0;
      backlog.push(...works.map((work) => () => paintWork(work)), paintContactPlate);
    };

    // Scenes near the screen load their pictures and flip their films ahead
    // of time. Those that redraw every frame wait until they are on screen.
    const near = new Set<string>();
    const onScreen = new Set<string>();
    const watch = (into: Set<string>, rootMargin: string) =>
      new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const { id } = entry.target as HTMLElement;
            if (entry.isIntersecting) into.add(id);
            else into.delete(id);
          }
        },
        { rootMargin },
      );
    const watchers = [watch(near, "50% 0px"), watch(onScreen, "0px")];
    for (const canvas of scenes.values()) {
      for (const watcher of watchers) watcher.observe(canvas.parentElement!);
    }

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

      const middle = window.innerHeight / 2;
      const inView = acts.find((act) => {
        const bounds = scenes.get(act.id)!.parentElement!.getBoundingClientRect();
        return bounds.top <= middle && bounds.bottom > middle;
      });
      setTint(inView && isPaperAct(inView) ? PAPER_COLOR : INK_COLOR);

      const changed = new Set<string>();

      if (state.intro < 1) {
        state.intro = approach(state.intro, 1, elapsed / INTRO_MS);
        changed.add("name");
      }
      // A scene on screen gets its pictures at once. Those only near it wait
      // for the intro, so they don't compete with it.
      for (const id of state.intro < 1 ? onScreen : near) {
        const act = actById.get(id);
        if (act?.kind === "work") loadPictures(act.work);
      }

      // A light follows the mouse across the portrait, pinching what it
      // passes over. Without a mouse it wanders by itself.
      if (onScreen.has("name") && !calm) {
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

      // Painting a scene costs a frame, so heavy paints wait for the intro,
      // then come spaced out, and a film's later frames only paint once the
      // film is near the screen.
      let painted = false;
      if (state.intro >= 1 && now - state.lastPaintAt >= PAINT_GAP_MS) {
        const next = backlog.shift();
        if (next) {
          next();
          painted = true;
        } else if (!calm) {
          for (const id of near) {
            const paint = films.get(id)?.scene.unpainted?.shift();
            if (!paint) continue;
            films.get(id)!.scene.plates.push(paint());
            painted = true;
            break;
          }
        }
        if (painted) state.lastPaintAt = now;
      }

      if (!calm) {

        for (const id of near) {
          const film = films.get(id);
          if (film?.scene.live) {
            if (!onScreen.has(id) || now - film.lastAt < film.scene.interval) continue;
            film.lastAt = now;
            engineFor(id).upload(id, film.scene.live(now));
            changed.add(id);
            continue;
          }
          if (!film || film.scene.plates.length < 2) continue;
          if (now - film.lastAt < film.scene.interval) continue;
          film.lastAt = now;
          film.at = (film.at + 1) % film.scene.plates.length;
          engineFor(id).upload(id, film.scene.plates[film.at].canvas);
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
        if (!backlog.includes(paintContactPlate)) backlog.push(paintContactPlate);
      } catch {
        if (!disposed) setStage("flat");
      }
    };
    void start();

    let resizeTimer = 0;
    const measure = () => [first.clientWidth, first.clientHeight, later.clientHeight].join();
    let lastSize = measure();
    const resizeObserver = new ResizeObserver(() => {
      if (measure() === lastSize) return;
      lastSize = measure();
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(paintAll, 120);
    });
    resizeObserver.observe(first);
    resizeObserver.observe(later);

    const onLost = () => setStage("flat");
    const printed = [...[...own.values()].map((printer) => printer.canvas), engine.canvas];
    for (const canvas of printed) canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameRequest);
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      for (const watcher of watchers) watcher.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      for (const canvas of printed) canvas.removeEventListener("webglcontextlost", onLost);
      document.documentElement.style.removeProperty("background-color");
      document.body.style.removeProperty("background-color");
      if (themeBefore) themeMeta?.setAttribute("content", themeBefore);
    };
    // The reveal point only matters for the first print.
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

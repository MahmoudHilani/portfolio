"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import styles from "@/app/home.module.css";
import { works, type Picture, type Work } from "@/lib/works";
import { Deck } from "./deck";
import { Interpreter } from "./interpreter";
import {
  paintContact,
  paintHand,
  paintHero,
  paintPrint,
  paintStatement,
  type HandPainting,
  type Painting,
  type Rect,
  type Viewport,
} from "./painters";
import { DOT_CSS_PIXELS, PrintEngine, type Frame } from "./print-engine";
import { imagesFor, paintChart, paintScene, paintWaiting, type Scene } from "./scenes";

type Act =
  | { id: "name"; kind: "name" }
  | { id: "work"; kind: "hand" }
  | { id: string; kind: "work"; work: Work }
  | { id: "contact"; kind: "contact" };

const acts: Act[] = [
  { id: "name", kind: "name" },
  { id: "work", kind: "hand" },
  ...works.map((work) => ({ id: work.id, kind: "work" as const, work })),
  { id: "contact", kind: "contact" },
];

const HAND_INDEX = 1;
const SHIMMER_MS = 150;
const DARK_MS = 460;
const LIT_MS = 950;
const SWAP_MS = 420;
const INTRO_MS = 1700;
const FRAME_FLIP_MS = 820;
const SLIDE_MS = 3400;
const MAX_TURN = 0.62;
const PHONE_DOT_CSS_PIXELS = 1.5;
const PULL_TO_CLOSE = 0.4; // of the screen height
const DRAG_CLICK_WINDOW_MS = 350;
const HINT_DELAY_MS = 2400;
const HINT_EVERY_MS = 7000;
const HINT_MS = 1000;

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

function readViewport(
  canvas: HTMLCanvasElement,
  probe: HTMLElement,
  touch: boolean,
): Viewport {
  const bounds = canvas.parentElement!.getBoundingClientRect();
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
    touch,
    hiddenBottom: touch ? 0 : Math.max(0, bounds.height - probe.offsetHeight),
    font: getComputedStyle(document.documentElement)
      .getPropertyValue("--font-bricolage")
      .trim(),
  };
}

function pictureFor(picture: Picture, view: Viewport) {
  return view.portrait ? (picture.tall ?? picture.wide) : picture.wide;
}

function placeHit(element: HTMLElement | null, hit: Rect | undefined) {
  if (!element || !hit) return;
  element.style.left = `${hit.x}px`;
  element.style.top = `${hit.y}px`;
  element.style.width = `${hit.w}px`;
  element.style.height = `${hit.h}px`;
}

export function Theatre() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLParagraphElement>(null);
  const hitRefs = useRef(new Map<string, HTMLElement>());
  const engineRef = useRef<PrintEngine | null>(null);
  const openRef = useRef<Work | null>(null);

  const [stage, setStage] = useState<"pending" | "live" | "flat">("pending");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState<Work | null>(null);
  const [view, setView] = useState<Viewport | null>(null);
  const [touch, setTouch] = useState(false);
  const [beat, setBeat] = useState(0);
  const stepRevealRef = useRef<(step: 1 | -1) => void>(() => undefined);
  const goToRef = useRef<(index: number) => void>(() => undefined);
  const closeRef = useRef<() => void>(() => undefined);
  const lastDragAt = useRef(-Infinity);

  const show = useRef({
    current: "reveal-a",
    previous: "reveal-b",
    swap: 1,
    swapOrigin: [0.5, 0.5] as readonly [number, number],
    paper: false,
  });
  const hot = useRef(false);
  const pressOrigin = useRef<readonly [number, number]>([0.5, 0.5]);

  const showReveal = useCallback(
    (painting: Painting, transition: "cut" | "wave") => {
      const engine = engineRef.current;
      if (!engine) return;
      const state = show.current;
      const next = state.current === "reveal-a" ? "reveal-b" : "reveal-a";
      engine.upload(next, painting.canvas, painting.paper);
      state.previous = state.current;
      state.current = next;
      state.swap = transition === "cut" ? 1 : 0;
      state.paper = painting.paper;
      state.swapOrigin = [0.5, 0.5];
    },
    [],
  );

  // The stage: fonts, plates, and one loop that reads scroll and pointer.
  useEffect(() => {
    const canvas = canvasRef.current;
    const probe = probeRef.current;
    if (!canvas || !probe) return;

    const engine = PrintEngine.create(canvas);
    if (!engine) {
      setStage("flat");
      return;
    }
    engineRef.current = engine;

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTouch = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    const deck = isTouch ? new Deck(acts.length - 1) : null;
    setTouch(isTouch);
    if (deck) {
      window.scrollTo(0, 0);
      const fromHash = acts.findIndex((act) => `#${act.id}` === window.location.hash);
      if (fromHash > 0) deck.jump(fromHash);
    }
    let frameRequest = 0;
    let disposed = false;
    let portrait: HTMLImageElement | null = null;
    let hand: HTMLImageElement | null = null;
    let terrain: HTMLImageElement | null = null;
    let handPainting: HandPainting | null = null;
    let viewport: Viewport | null = null;
    // The browser's bars and the strip behind them take the colour of the
    // scene on stage, so paper scenes don't sit between two black bands.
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
      act.kind === "hand" ||
      (act.kind === "work" && films.get(act.id)?.scene.plates[0].paper === true);

    const pictures = new Map<string, HTMLImageElement[]>();
    const films = new Map<string, { scene: Scene; at: number; lastAt: number }>();

    const paintWork = (work: Work) => {
      if (!viewport) return;
      const needed = imagesFor(work.art);
      const loaded = pictures.get(work.id);
      const scene =
        needed.length > 0 && !loaded
          ? paintWaiting(viewport, work)
          : paintScene(viewport, work, loaded ?? []);
      engine.upload(work.id, scene.plates[0].canvas, scene.plates[0].paper);
      placeHit(hitRefs.current.get(work.id) ?? null, scene.hit);
      films.set(work.id, { scene, at: 0, lastAt: 0 });
    };

    // Pictures arrive as their scene nears the stage, each repainting only it.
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
          state.needsDraw = true;
        })
        .catch(() => undefined);
    };

    const paintHandPlate = () => {
      if (!viewport || !hand) return;
      handPainting = paintHand(viewport, hand);
      engine.upload("work", handPainting.canvas, true);
    };

    const paintContactPlate = () => {
      if (!viewport || !terrain) return;
      const contact = paintContact(viewport, terrain);
      engine.upload("contact", contact.canvas, false);
      placeHit(hitRefs.current.get("contact") ?? null, contact.hit);
    };

    const paintAll = () => {
      if (!portrait) return;
      viewport = readViewport(canvas, probe, isTouch);
      engine.resize(viewport.cols, viewport.rows);
      engine.upload("name", paintHero(viewport, portrait).canvas, false);
      paintHandPlate();
      works.forEach(paintWork);
      paintContactPlate();
      setView(viewport);
    };

    const pointer = {
      x: 0.62,
      y: 0.46,
      targetX: 0.62,
      targetY: 0.46,
      used: false,
    };
    const onPointer = (event: PointerEvent) => {
      pointer.targetX = event.clientX / window.innerWidth;
      pointer.targetY = event.clientY / window.innerHeight;
      pointer.used = pointer.used || event.pointerType === "mouse";
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });

    let fingerDown = false;
    let pullStart: number | null = null;
    let pull = 0;

    const state = {
      progress: 0,
      index: -1,
      origin: [0.5, 0.62] as readonly [number, number],
      intro: calm ? 1 : 0,
      dark: 0,
      lit: 0,
      turn: 0,
      radius: 0.2,
      strength: 0,
      phase: 0,
      lastPhaseAt: 0,
      lastAt: 0,
      needsDraw: true,
      overscroll: 0,
      touched: false,
      liveAt: 0,
      nearby: -1,
    };

    goToRef.current = (index) => {
      if (!deck) return;
      state.origin = [0.5, 0.6];
      state.touched = true;
      deck.goTo(index);
    };

    const onFingerDown = (event: PointerEvent) => {
      if (!deck || !event.isPrimary || event.pointerType === "mouse") return;
      fingerDown = true;
      state.touched = true;
      if (openRef.current) {
        pullStart = event.clientY;
        return;
      }
      if (deck.atRest) {
        state.origin = [
          event.clientX / window.innerWidth,
          event.clientY / window.innerHeight,
        ];
      }
      deck.press(event.clientY, window.innerHeight, event.timeStamp);
    };

    const onFingerMove = (event: PointerEvent) => {
      if (!deck || !event.isPrimary || !fingerDown) return;
      if (pullStart !== null) {
        const pulled = event.clientY - pullStart;
        if (Math.abs(pulled) > 10) lastDragAt.current = event.timeStamp;
        pull = Math.min(
          1,
          Math.max(0, pulled / (window.innerHeight * PULL_TO_CLOSE)),
        );
        return;
      }
      if (deck.drag(event.clientY, event.timeStamp)) lastDragAt.current = event.timeStamp;
    };

    const onFingerUp = (event: PointerEvent) => {
      if (!deck || !event.isPrimary || !fingerDown) return;
      fingerDown = false;
      if (pullStart !== null) {
        if (pull > 0.5) closeRef.current();
        pullStart = null;
        pull = 0;
        return;
      }
      if (deck.release()) navigator.vibrate?.(7);
    };

    // A drag that ends on a title must not also press it.
    const swallowDraggedClick = (event: Event) => {
      if (event.timeStamp - lastDragAt.current > DRAG_CLICK_WINDOW_MS) return;
      event.preventDefault();
      event.stopPropagation();
    };

    const followHash = () => {
      const target = acts.findIndex((act) => `#${act.id}` === window.location.hash);
      if (target >= 0) goToRef.current(target);
    };

    // Older iOS honours touch-action only partly; this stops the rubber band.
    const holdPage = (event: TouchEvent) => event.preventDefault();

    if (deck) {
      window.addEventListener("pointerdown", onFingerDown, { passive: true });
      window.addEventListener("pointermove", onFingerMove, { passive: true });
      window.addEventListener("pointerup", onFingerUp, { passive: true });
      window.addEventListener("pointercancel", onFingerUp, { passive: true });
      window.addEventListener("click", swallowDraggedClick, true);
      window.addEventListener("hashchange", followHash);
      document.addEventListener("touchmove", holdPage, { passive: false });
    }

    const tick = (now: number) => {
      frameRequest = requestAnimationFrame(tick);
      const elapsed = Math.min(50, now - (state.lastAt || now));
      state.lastAt = now;
      if (!viewport) return;

      const motion = () =>
        [
          state.progress, state.intro, state.dark, state.lit, state.turn,
          state.radius, state.strength, pointer.x, pointer.y, show.current.swap,
          state.overscroll,
        ] as const;
      const before = motion();

      const actHeight = probe.offsetHeight || 1;
      const scrolled = Math.min(acts.length - 1, Math.max(0, window.scrollY / actHeight));
      const glide = calm ? 1 : 1 - Math.exp(-elapsed / 85);
      if (deck) {
        deck.step(elapsed);
        const last = acts.length - 1;
        const edge = Math.min(last, Math.max(0, deck.position));
        state.overscroll = deck.position - edge;

        // Until the first touch, the curtain twitches to show it can move.
        state.liveAt ||= now;
        const waited = now - state.liveAt - HINT_DELAY_MS;
        const inHint = !calm && !state.touched && waited > 0 && waited % HINT_EVERY_MS < HINT_MS;
        state.progress = inHint
          ? edge + 0.09 * Math.sin((Math.PI * (waited % HINT_EVERY_MS)) / HINT_MS)
          : edge;
      } else {
        state.progress += (scrolled - state.progress) * glide;
        if (Math.abs(scrolled - state.progress) < 0.0006) state.progress = scrolled;
      }

      const index = Math.min(acts.length - 2, Math.floor(state.progress));
      const within = state.progress - index;
      // Nothing heavy starts until the intro has played.
      if (state.intro === 1 && index !== state.nearby) {
        state.nearby = index;
        acts.forEach((act, at) => {
          if (act.kind === "work" && at >= index - 1 && at <= index + 2) loadPictures(act.work);
        });
      }
      if (!deck && (index !== state.index || within < 0.003)) {
        state.index = index;
        state.origin = pointer.used
          ? [pointer.x, pointer.y]
          : [0.5, 0.62];
      }
      const eased = deck ? within : Math.min(1, Math.max(0, (within - 0.1) / 0.8));
      const mix = calm ? (within < 0.5 ? 0 : 1) : eased;
      // Going back, the earlier scene opens from the finger just the same.
      const forward = !deck || deck.direction > 0;
      const fromAct = acts[forward ? index : index + 1];
      const toAct = acts[forward ? index + 1 : index];
      const shownMix = forward ? mix : 1 - mix;

      setActive(Math.round(state.progress));

      // The stage has no idle: on touch screens the light wanders by itself.
      if (!deck && !pointer.used && !calm) {
        pointer.targetX = 0.5 + Math.sin(now / 2300) * 0.34;
        pointer.targetY = 0.48 + Math.sin(now / 1700 + 1) * 0.26;
      }
      const follow = 1 - Math.exp(-elapsed / 70);
      pointer.x += (pointer.targetX - pointer.x) * follow;
      pointer.y += (pointer.targetY - pointer.y) * follow;

      state.intro = approach(state.intro, 1, elapsed / INTRO_MS);
      const revealing = openRef.current !== null;
      const fast = calm ? 1 : 0;
      state.dark = approach(
        state.dark,
        revealing || state.lit > 0.04 ? 1 : 0,
        fast || elapsed / DARK_MS,
      );
      state.lit = approach(
        state.lit,
        revealing && state.dark > 0.96 ? 1 : 0,
        fast || elapsed / (revealing ? LIT_MS : 260),
      );
      // Pulling down dims the reveal under the finger.
      if (pull > 0) state.lit = Math.min(state.lit, 1 - pull);
      show.current.swap = approach(show.current.swap, 1, fast || elapsed / SWAP_MS);
      state.radius = approach(state.radius, hot.current ? 0.32 : 0.2, elapsed / 500);
      state.strength = approach(
        state.strength,
        calm || (deck && !fingerDown) ? 0 : 1,
        elapsed / (deck ? 320 : 900),
      );

      // The hand points at the pointer, within the reach of a wrist.
      let turn = 0;
      let pivot: readonly [number, number] = [0, 0];
      if (handPainting && (index === HAND_INDEX || index === HAND_INDEX - 1)) {
        const { tip, pivot: wrist } = handPainting;
        const pointerX = pointer.x * viewport.width;
        const pointerY = pointer.y * viewport.height;
        const rest = Math.atan2(tip[1] - wrist[1], tip[0] - wrist[0]);
        const wanted = Math.atan2(pointerY - wrist[1], pointerX - wrist[0]) - rest;
        const swaying = deck && !fingerDown;
        const target = calm
          ? 0
          : swaying
            ? Math.sin(now / 900) * 0.1
            : Math.min(MAX_TURN, Math.max(-MAX_TURN, wanted));
        state.turn += (target - state.turn) * (1 - Math.exp(-elapsed / 120));
        pivot = [wrist[0] / viewport.width, wrist[1] / viewport.height];
        turn = state.turn;

        const dx = tip[0] - wrist[0];
        const dy = tip[1] - wrist[1];
        const cos = Math.cos(state.turn);
        const sin = Math.sin(state.turn);
        const tipX = wrist[0] + dx * cos - dy * sin;
        const tipY = wrist[1] + dx * sin + dy * cos;
        const direction = rest + state.turn;
        if (captionRef.current) {
          captionRef.current.style.transform = `translate(${
            tipX + Math.cos(direction) * 14
          }px, ${tipY + Math.sin(direction) * 14}px) ${
            viewport.portrait ? "translateX(-50%)" : "translateY(-50%)"
          }`;
        }
      }

      const onPaper =
        state.lit > 0.5
          ? show.current.paper
          : state.dark < 0.5 && isPaperAct(acts[Math.round(state.progress)]);
      setTint(onPaper ? PAPER_COLOR : INK_COLOR);

      if (!calm) {
        for (const film of films.values()) {
          const paint = film.scene.unpainted?.shift();
          if (!paint) continue;
          film.scene.plates.push(paint());
          break;
        }
      }

      // Only scenes on stage run their films, and not behind a reveal.
      if (!calm && state.dark < 1) {
        for (const act of [fromAct, toAct]) {
          const film = films.get(act.id);
          if (!film || film.scene.plates.length < 2) continue;
          if (now - film.lastAt < film.scene.interval) continue;
          film.lastAt = now;
          film.at = (film.at + 1) % film.scene.plates.length;
          const plate = film.scene.plates[film.at];
          engine.upload(act.id, plate.canvas, plate.paper);
          state.needsDraw = true;
        }
      }

      if (!calm && now - state.lastPhaseAt >= SHIMMER_MS) {
        state.phase = (state.phase + 1) % 4;
        state.lastPhaseAt = now;
        state.needsDraw = true;
      }

      const settled = motion().every((value, at) => value === before[at]);
      if (settled && !state.needsDraw) return;
      state.needsDraw = false;

      const travel = forward ? 1 : -1;
      const frame: Frame = {
        from: fromAct.id,
        to: toAct.id,
        mix: shownMix,
        origin: state.origin,
        intro: state.intro,
        dark: state.dark,
        darkOrigin: pressOrigin.current,
        lit: state.lit,
        reveal: show.current.current,
        revealPrev: show.current.previous,
        swap: show.current.swap,
        swapOrigin: show.current.swapOrigin,
        light: [pointer.x, pointer.y, state.strength],
        radius: state.radius,
        lens: calm ? 0 : 0.03,
        phase: state.phase,
        turnFrom: fromAct.kind === "hand" ? turn : 0,
        turnTo: toAct.kind === "hand" ? turn : 0,
        // Scenes travel with the finger, so a drag moves something real.
        shiftFrom: deck && !calm ? travel * shownMix * 0.22 + state.overscroll * 0.4 : 0,
        shiftTo: deck && !calm ? -travel * (1 - shownMix) * 0.14 + state.overscroll * 0.4 : 0,
        pivot,
      };
      engine.draw(frame);
    };

    const start = async () => {
      try {
        const [hero] = await Promise.all([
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
        portrait = hero;
        paintAll();
        setStage("live");
        frameRequest = requestAnimationFrame(tick);

        // Only the first scene holds up the curtain.
        const [handImage, terrainImage] = await Promise.all([
          loadImage("/manicule.svg"),
          loadImage("/footer-terrain.webp"),
        ]);
        if (disposed) return;
        hand = handImage;
        terrain = terrainImage;
        paintHandPlate();
        paintContactPlate();
        state.needsDraw = true;
      } catch {
        if (!disposed) setStage("flat");
      }
    };
    void start();

    let resizeTimer = 0;
    const resizeObserver = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        paintAll();
        state.needsDraw = true;
      }, 120);
    });
    resizeObserver.observe(canvas.parentElement!);

    const onLost = () => setStage("flat");
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameRequest);
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pointerdown", onFingerDown);
      window.removeEventListener("pointermove", onFingerMove);
      window.removeEventListener("pointerup", onFingerUp);
      window.removeEventListener("pointercancel", onFingerUp);
      window.removeEventListener("click", swallowDraggedClick, true);
      window.removeEventListener("hashchange", followHash);
      document.removeEventListener("touchmove", holdPage);
      canvas.removeEventListener("webglcontextlost", onLost);
      engineRef.current = null;
      document.documentElement.style.removeProperty("background-color");
      document.body.style.removeProperty("background-color");
      themeMeta?.setAttribute("content", INK_COLOR);
    };
  }, []);

  const closeReveal = useCallback(() => {
    if (window.history.state?.reveal) window.history.back();
    else {
      openRef.current = null;
      setOpen(null);
    }
  }, []);
  closeRef.current = closeReveal;

  useEffect(() => {
    const onPop = () => {
      openRef.current = null;
      setOpen(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeReveal();
      if (event.key === "ArrowRight") stepRevealRef.current(1);
      if (event.key === "ArrowLeft") stepRevealRef.current(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, closeReveal]);

  // Beats of a reveal; the interpreter paints its own screens.
  useEffect(() => {
    if (!open || !view || open.reveal.kind !== "sequence") return;
    const { beats, pace } = open.reveal;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const transition = pace === "film" ? "cut" : "wave";
    const plates = beats.map((item) =>
      item.kind === "type"
        ? paintStatement(view, item.lines)
        : item.kind === "chart"
          ? paintChart(view, item.rows)
          : null,
    );

    let cancelled = false;
    let timer = 0;
    let at = 0;

    const showBeat = (index: number, how: "cut" | "wave") => {
      at = index;
      setBeat(index);
      const painting = plates[index];
      if (painting) showReveal(painting, how);
    };

    const schedule = () => {
      window.clearTimeout(timer);
      if (calm) return;
      timer = window.setTimeout(
        () => step(1),
        pace === "film" ? FRAME_FLIP_MS : SLIDE_MS,
      );
    };

    const step = (direction: 1 | -1) => {
      for (let tried = 1; tried <= beats.length; tried += 1) {
        const next = (at + direction * tried + beats.length * tried) % beats.length;
        if (plates[next]) {
          if (next !== at) showBeat(next, transition);
          break;
        }
      }
      schedule();
    };

    beats.forEach((item, index) => {
      if (item.kind !== "image") return;
      void loadImage(pictureFor(item.picture, view))
        .then((image) => {
          if (cancelled) return;
          plates[index] = paintPrint(view, image, item.treat);
          if (index === at) showReveal(plates[index], "cut");
        })
        .catch(() => undefined);
    });

    stepRevealRef.current = step;
    showBeat(0, "cut");
    schedule();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stepRevealRef.current = () => undefined;
    };
  }, [open, view, showReveal]);

  const press = (work: Work, event: MouseEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fromKeyboard = event.detail === 0;
    pressOrigin.current = [
      (fromKeyboard ? bounds.left + bounds.width / 2 : event.clientX) / window.innerWidth,
      (fromKeyboard ? bounds.top + bounds.height / 2 : event.clientY) / window.innerHeight,
    ];
    window.history.pushState({ reveal: work.id }, "");
    openRef.current = work;
    setOpen(work);
  };

  const current = acts[active];
  const shownBeat =
    open?.reveal.kind === "sequence" ? open.reveal.beats[beat] : undefined;
  const year = new Date().getFullYear();

  return (
    <main
      className={styles.theatre}
      data-stage={stage}
      data-open={open ? "" : undefined}
      data-deck={touch ? "" : undefined}
    >
      <div className={styles.stage} aria-hidden="true">
        <canvas ref={canvasRef} />
      </div>

      {current.kind === "hand" && (
        <p ref={captionRef} className={styles.caption} aria-hidden="true">
          Projects and papers
        </p>
      )}

      <div className={styles.track}>
        <div ref={probeRef} className={styles.probe} />
        <section
          id="name"
          className={styles.act}
          data-on={active === 0 ? "" : undefined}
          onFocusCapture={() => goToRef.current(0)}
        >
          <h1>Mahmoud Hilani</h1>
          <p>Software Engineer, Dublin</p>
        </section>

        <section
          id="work"
          className={styles.act}
          data-on={active === HAND_INDEX ? "" : undefined}
          onFocusCapture={() => goToRef.current(HAND_INDEX)}
        >
          <p>Projects and papers</p>
        </section>

        {works.map((work, workIndex) => (
          <section
            id={work.id}
            key={work.id}
            className={styles.act}
            data-on={active === workIndex + 2 ? "" : undefined}
            onFocusCapture={() => goToRef.current(workIndex + 2)}
          >
            <p>{work.kicker}, {work.year}</p>
            <h2>
              <button
                ref={(element) => {
                  if (element) hitRefs.current.set(work.id, element);
                }}
                type="button"
                className={styles.hit}
                onClick={(event) => press(work, event)}
                onPointerEnter={() => (hot.current = true)}
                onPointerLeave={() => (hot.current = false)}
                tabIndex={open ? -1 : undefined}
              >
                {work.title}
              </button>
            </h2>
            <a href={work.href} target="_blank" rel="noreferrer">
              {work.action}
            </a>
          </section>
        ))}

        <section
          id="contact"
          className={styles.act}
          data-on={active === acts.length - 1 ? "" : undefined}
          onFocusCapture={() => goToRef.current(acts.length - 1)}
        >
          <a
            ref={(element) => {
              if (element) hitRefs.current.set("contact", element);
            }}
            className={styles.hit}
            href={`mailto:${EMAIL}`}
            onPointerEnter={() => (hot.current = true)}
            onPointerLeave={() => (hot.current = false)}
          >
            Email me
          </a>
        </section>
      </div>

      {current.kind === "contact" && !open && (
        <div className={styles.credits}>
          <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          <span>© {year} Mahmoud Hilani</span>
          <nav aria-label="Social links">
            <a href="https://github.com/MahmoudHilani">GitHub</a>
            <a href="https://www.linkedin.com/in/mahmoud-hilani/">LinkedIn</a>
            <a href="https://x.com/MahmoodHilani">X</a>
          </nav>
        </div>
      )}

      {open && view && (
        <div
          className={styles.reveal}
          role="dialog"
          aria-modal="true"
          aria-label={open.title}
          onClick={(event) => {
            if (!(event.target as Element).closest("a, button, form")) {
              stepRevealRef.current(1);
            }
          }}
        >
          <button
            type="button"
            className={styles.close}
            onClick={closeReveal}
            autoFocus={open.reveal.kind !== "interpreter"}
          >
            Close
          </button>
          {open.reveal.kind === "sequence" && (
            <>
              <ol className={styles.visuallyHidden}>
                {open.reveal.beats.map((item, index) => (
                  <li key={index}>
                    {item.kind === "type"
                      ? item.lines.join(" ")
                      : item.kind === "chart"
                        ? `${item.caption} ${item.rows.map((row) => `${row.label}: ${row.shown}`).join(", ")}`
                        : item.caption}
                  </li>
                ))}
              </ol>
              {open.reveal.pace === "slides" && (
                <p className={styles.beatCaption} aria-hidden="true">
                  <span>
                    {beat + 1} / {open.reveal.beats.length}
                  </span>
                  {shownBeat?.kind !== "type" && shownBeat?.caption}
                </p>
              )}
            </>
          )}
          {open.reveal.kind === "interpreter" && (
            <Interpreter view={view} show={showReveal} />
          )}
          <p className={styles.note}>{open.reveal.note}</p>
          <a
            className={styles.action}
            href={open.href}
            target="_blank"
            rel="noreferrer"
          >
            {open.action} ↗
          </a>
        </div>
      )}
    </main>
  );
}

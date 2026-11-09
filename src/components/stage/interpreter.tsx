"use client";

import { useEffect, useRef, useState } from "react";
import styles from "@/app/home.module.css";
import { MonkeySession } from "./monkey";
import {
  paintResult,
  paintTyping,
  type Painting,
  type Viewport,
} from "./painters";

type Screen =
  | { name: "typing"; source: string }
  | { name: "running"; source: string }
  | { name: "result"; headline: string; detail: string };

const EXAMPLES = [
  "19 + 23",
  "let double = fn(x) { x * 2 }; double(21)",
  'len("monkey") * 7',
];

const CARET_MS = 520;

export function Interpreter({
  view,
  show,
}: {
  view: Viewport;
  show: (painting: Painting, transition: "cut" | "wave") => void;
}) {
  const [screen, setScreen] = useState<Screen>({ name: "typing", source: "" });
  const [caretOn, setCaretOn] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<MonkeySession | null>(null);
  const historyRef = useRef<string[]>([]);
  const browseRef = useRef(-1);

  useEffect(() => {
    const session = new MonkeySession();
    sessionRef.current = session;
    // Downloads while the visitor reads, so the first Enter doesn't wait for it.
    void session.start();
    // Touch screens wait for a tap, so the keyboard doesn't cover the reveal.
    if (!view.touch) inputRef.current?.focus({ preventScroll: true });
    return () => session.dispose();
  }, []);

  const typing = screen.name === "typing";
  useEffect(() => {
    if (!typing) return;
    const blink = window.setInterval(
      () => setCaretOn((on) => !on),
      CARET_MS,
    );
    return () => window.clearInterval(blink);
  }, [typing]);

  useEffect(() => {
    if (screen.name === "result") {
      show(paintResult(view, screen.headline), "wave");
    } else {
      show(
        paintTyping(view, screen.source, screen.name === "typing" && caretOn),
        "cut",
      );
    }
  }, [screen, caretOn, view, show]);

  const run = async (source: string) => {
    if (screen.name === "running" || !source.trim() || !sessionRef.current) return;
    historyRef.current.unshift(source);
    browseRef.current = -1;
    setScreen({ name: "running", source });
    if (inputRef.current) inputRef.current.value = "";

    const result = await sessionRef.current.run(source);
    const stdout = result.printed ? `Printed ${result.printed}. ` : "";
    if (result.kind === "value") {
      setScreen({ name: "result", headline: result.text, detail: stdout });
    } else if (result.kind === "empty") {
      setScreen({ name: "result", headline: "Noted.", detail: stdout });
    } else if (result.kind === "error") {
      setScreen({ name: "result", headline: "Error.", detail: stdout + result.text });
    } else {
      setScreen({ name: "result", headline: "Stopped.", detail: result.text });
    }
    // The keyboard gets out of the way of the result on touch screens.
    if (view.touch) inputRef.current?.blur();
    else inputRef.current?.focus({ preventScroll: true });
  };

  const browse = (step: 1 | -1) => {
    const history = historyRef.current;
    const next = Math.min(history.length - 1, Math.max(-1, browseRef.current + step));
    browseRef.current = next;
    const source = next < 0 ? "" : history[next];
    if (inputRef.current) inputRef.current.value = source;
    setCaretOn(true);
    setScreen({ name: "typing", source });
  };

  return (
    <>
      <form
        className={styles.typed}
        onClick={() => inputRef.current?.focus({ preventScroll: true })}
        onSubmit={(event) => {
          event.preventDefault();
          void run(inputRef.current?.value ?? "");
        }}
      >
        <input
          ref={inputRef}
          aria-label="Monkey source code. Press Enter to run it."
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          readOnly={screen.name === "running"}
          onChange={(event) => {
            setCaretOn(true);
            setScreen({ name: "typing", source: event.currentTarget.value });
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp") {
              event.preventDefault();
              browse(1);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              browse(-1);
            }
          }}
          onFocus={() => {
            if (view.touch && screen.name === "result") {
              setCaretOn(true);
              setScreen({ name: "typing", source: "" });
            }
          }}
          onBlur={(event) => {
            if (!view.touch && !event.relatedTarget) {
              event.currentTarget.focus({ preventScroll: true });
            }
          }}
        />
      </form>

      <div className={styles.examples}>
        {EXAMPLES.map((example) => (
          <button key={example} type="button" onClick={() => void run(example)}>
            {example}
          </button>
        ))}
      </div>

      {/* The headline is printed on the stage; only extra detail needs to be
          visible here, but screen readers get all of it. */}
      <p
        className={
          screen.name === "result" && screen.detail
            ? styles.outcome
            : styles.visuallyHidden
        }
        role="status"
      >
        {screen.name === "running" && "Running."}
        {screen.name === "result" &&
          (screen.detail || screen.headline)}
      </p>
    </>
  );
}

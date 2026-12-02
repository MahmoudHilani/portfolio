"use client";

import { useEffect, useRef, useState } from "react";
import { MonkeySession, type MonkeyResult } from "./monkey";
import styles from "./sheet.module.css";

type Entry = { id: number; source: string; result: MonkeyResult | null };

const EXAMPLES = [
  "19 + 23",
  "let double = fn(x) { x * 2 }; double(21)",
  'len("monkey") * 7',
  "push([1, 2], 3)",
];

export function Interpreter() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [source, setSource] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const sessionRef = useRef<MonkeySession | null>(null);
  const nextId = useRef(0);
  const browsing = useRef(-1);

  useEffect(() => {
    const session = new MonkeySession();
    sessionRef.current = session;
    // Downloads while the visitor reads, so the first Enter doesn't wait for it.
    void session.start();
    // Touch screens wait for a tap, so the keyboard doesn't cover the sheet.
    if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
    return () => session.dispose();
  }, []);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [entries]);

  const running = entries.at(-1)?.result === null;

  const run = async (code: string) => {
    const session = sessionRef.current;
    if (running || !code.trim() || !session) return;
    const id = nextId.current++;
    setEntries((all) => [...all, { id, source: code, result: null }]);
    setSource("");
    browsing.current = -1;
    const result = await session.run(code);
    setEntries((all) => all.map((entry) => (entry.id === id ? { ...entry, result } : entry)));
  };

  const browse = (step: 1 | -1) => {
    const history = entries.map((entry) => entry.source).reverse();
    const next = Math.min(history.length - 1, Math.max(-1, browsing.current + step));
    browsing.current = next;
    setSource(next < 0 ? "" : history[next]);
  };

  return (
    <div className={styles.repl}>
      <div className={styles.examples}>
        <span>Try</span>
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              void run(example);
              inputRef.current?.focus({ preventScroll: true });
            }}
            disabled={running}
          >
            {example}
          </button>
        ))}
      </div>

      <ol
        ref={logRef}
        className={styles.log}
        aria-live="polite"
        onClick={() => {
          if (!window.getSelection()?.toString()) inputRef.current?.focus({ preventScroll: true });
        }}
      >
        {entries.length === 0 && (
          <li className={styles.hint}>
            Monkey has integers, strings, arrays, hashes and first-class functions.
            Type an expression and press Enter.
          </li>
        )}
        {entries.map((entry) => (
          <li key={entry.id}>
            <p className={styles.ran}>
              <span aria-hidden="true">›</span> {entry.source}
            </p>
            <Outcome result={entry.result} />
          </li>
        ))}
      </ol>

      <form
        className={styles.prompt}
        onSubmit={(event) => {
          event.preventDefault();
          void run(source);
        }}
      >
        <span aria-hidden="true">›</span>
        <input
          ref={inputRef}
          value={source}
          onChange={(event) => setSource(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp") {
              event.preventDefault();
              browse(1);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              browse(-1);
            }
          }}
          placeholder="let x = 5; x * 2"
          aria-label="Monkey source code"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <button type="submit" disabled={running || !source.trim()}>
          Run
        </button>
      </form>
    </div>
  );
}

function Outcome({ result }: { result: MonkeyResult | null }) {
  if (!result) return <p className={styles.quiet}>Running…</p>;
  const failed = result.kind === "error" || result.kind === "stopped";
  return (
    <>
      {result.printed && <pre className={styles.printed}>{result.printed}</pre>}
      {result.text ? (
        <p className={failed ? styles.failed : styles.value}>{result.text}</p>
      ) : (
        !result.printed && <p className={styles.quiet}>No value.</p>
      )}
    </>
  );
}

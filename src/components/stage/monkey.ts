export type MonkeyResult =
  | { kind: "value" | "empty" | "error"; text: string; printed: string }
  | { kind: "stopped"; text: string; printed: "" };

type WorkerReply =
  | { type: "ready" }
  | { type: "dead" }
  | { type: "result"; id: number; kind: "value" | "empty" | "error"; text: string; printed: string };

const RUN_LIMIT_MS = 2500;
const STOPPED = {
  kind: "stopped",
  printed: "",
} as const;

// Owns the interpreter's worker. Bindings live inside the worker, so stopping
// a runaway program also forgets them; the next run starts a fresh session.
export class MonkeySession {
  private worker: Worker | null = null;
  private ready: Promise<boolean> | null = null;
  private settle: ((reply: WorkerReply) => void) | null = null;
  private nextId = 0;

  private start() {
    if (this.ready) return this.ready;
    const worker = new Worker("/monkey/worker.js");
    this.worker = worker;
    this.ready = new Promise<boolean>((resolve) => {
      worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === "ready") resolve(true);
        if (data.type === "dead") resolve(false);
        this.settle?.(data);
      };
      worker.onerror = () => {
        resolve(false);
        this.settle?.({ type: "dead" });
      };
    });
    return this.ready;
  }

  private reset() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.settle = null;
  }

  async run(source: string): Promise<MonkeyResult> {
    if (!(await this.start())) {
      this.reset();
      return { ...STOPPED, text: "The interpreter could not start." };
    }

    const id = this.nextId++;
    const reply = await new Promise<WorkerReply | null>((resolve) => {
      const limit = window.setTimeout(() => resolve(null), RUN_LIMIT_MS);
      this.settle = (message) => {
        if (message.type === "ready") return;
        if (message.type === "result" && message.id !== id) return;
        window.clearTimeout(limit);
        resolve(message);
      };
      this.worker?.postMessage({ id, source });
    });

    if (reply?.type === "result") {
      return { kind: reply.kind, text: reply.text, printed: reply.printed };
    }

    this.reset();
    return {
      ...STOPPED,
      text: reply
        ? "That program crashed the interpreter. Its bindings are gone."
        : "That program ran too long, so I stopped it. Its bindings are gone.",
    };
  }

  dispose() {
    this.reset();
  }
}

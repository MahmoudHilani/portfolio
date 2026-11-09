// Finger-driven paging for touch screens. There is no document scroll: the
// position follows the finger exactly, then springs to a whole scene.

// How much of the screen height a drag covers to turn one scene.
const DRAG_SHARE = 0.55;
const COMMIT_DISTANCE = 0.22;
const THROW_MS = 170;
const VELOCITY_WINDOW_MS = 90;
const MAX_SPEED = 0.006; // scenes per ms
const SPRING = 0.013; // critically damped, per ms
const EDGE_RESISTANCE = 0.3;
const START_DRAG_PX = 8;

type Press = {
  startY: number;
  height: number;
  startPosition: number;
  home: number;
  dragging: boolean;
  trail: { y: number; at: number }[];
};

export class Deck {
  position = 0;
  direction: 1 | -1 = 1;
  private velocity = 0;
  private target = 0;
  private press_: Press | null = null;

  constructor(private readonly last: number) {}

  get atRest() {
    return this.press_ === null && this.position === this.target;
  }

  jump(index: number) {
    this.position = this.target = index;
    this.velocity = 0;
  }

  goTo(index: number) {
    const next = Math.min(this.last, Math.max(0, index));
    if (next === this.target) return;
    this.direction = next > this.position ? 1 : -1;
    this.target = next;
  }

  press(y: number, height: number, at: number) {
    this.velocity = 0;
    this.press_ = {
      startY: y,
      height,
      startPosition: this.position,
      home: Math.round(this.position),
      dragging: false,
      trail: [{ y, at }],
    };
  }

  // Returns true once the press has become a drag rather than a tap.
  drag(y: number, at: number) {
    const press = this.press_;
    if (!press) return false;

    const moved = press.startY - y;
    if (!press.dragging) {
      if (Math.abs(moved) < START_DRAG_PX) return false;
      press.dragging = true;
      // A catch mid-flight keeps its direction, so the picture doesn't jump.
      if (Number.isInteger(press.startPosition)) {
        this.direction = moved > 0 ? 1 : -1;
      }
    }

    const travelled = moved / (press.height * DRAG_SHARE);
    const within = Math.min(
      press.home + 1,
      Math.max(press.home - 1, press.startPosition + travelled),
    );
    const edge = Math.min(this.last, Math.max(0, within));
    this.position = edge + (within - edge) * EDGE_RESISTANCE;

    press.trail.push({ y, at });
    while (press.trail.length > 2 && at - press.trail[0].at > VELOCITY_WINDOW_MS) {
      press.trail.shift();
    }
    return true;
  }

  // Returns true when the release turned the scene.
  release() {
    const press = this.press_;
    this.press_ = null;
    if (!press?.dragging) {
      this.target = press ? press.home : this.target;
      return false;
    }

    const first = press.trail[0];
    const newest = press.trail[press.trail.length - 1];
    const span = Math.max(1, newest.at - first.at);
    const speed = (first.y - newest.y) / (press.height * DRAG_SHARE) / span;
    this.velocity = Math.min(MAX_SPEED, Math.max(-MAX_SPEED, speed));

    const projected = this.position + this.velocity * THROW_MS - press.home;
    const turn =
      Math.abs(projected) > COMMIT_DISTANCE ? Math.sign(projected) : 0;
    this.target = Math.min(this.last, Math.max(0, press.home + turn));
    return this.target !== press.home;
  }

  step(elapsed: number) {
    if (this.press_ || this.atRest) return;
    const offset = this.position - this.target;
    const decay = Math.exp(-SPRING * elapsed);
    const carry = (this.velocity + SPRING * offset) * elapsed;
    this.velocity = (this.velocity - SPRING * carry) * decay;
    const next = (offset + carry) * decay;

    if (Math.abs(next) < 0.0005 && Math.abs(this.velocity) < 0.00002) {
      this.position = this.target;
      this.velocity = 0;
    } else if (Math.sign(next) !== Math.sign(offset) && offset !== 0) {
      // A hard throw must not overshoot into a sliver of the next scene.
      this.position = this.target;
      this.velocity = 0;
    } else {
      this.position = this.target + next;
    }
  }
}

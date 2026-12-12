// The râu composes itself. Instead of repeating one tile, it strings motifs
// from a vocabulary of Moldovan embroidery onto a stem, the way a stitcher
// combines traditional elements, and never repeats. Every motif mirrors
// left-right and top-bottom, so the stripe has no up or down and reads the
// same standing beside the text or lying along the bottom of a phone.
//
// Sources: the Republic of Moldova's intangible heritage file "Arta cămășii
// cu altiță" (râuri, floral and geometric motifs, Codrii metal thread), and
// Maria Ciocanu, "Cusături și broderii pe textile de interior" (hooked rhombi).
//
// "." is bare linen; r, k and g are red wool, black wool and gold thread.

// Red and black wool and gold metal thread for the râu; green, white and
// orange wool for the Irish flag; cream for the underlines.
export type Thread = "r" | "k" | "g" | "e" | "w" | "o" | "c";

const FIELD = 23;
const CENTRE = (FIELD - 1) / 2;
// A gold zigzag runs down either side for the metal thread of the Central Codrii.
const ZIGZAG = ["g..", ".g.", "..g", ".g."];
export const ACROSS = FIELD + 2 * (ZIGZAG[0].length + 1);

const MOTIFS = {
  // Four-petal flower (floare): round red petals, black outline, gold heart.
  flower: [
    ".....kkkkk.....",
    ".....krrrk.....",
    "....krrrrrk....",
    "....krrrrrk....",
    "..kk.krrrk.kk..",
    "kkrrk.krk.krrkk",
    "krrrrkgggkrrrrk",
    "krrrrrgggrrrrrk",
    "krrrrkgggkrrrrk",
    "kkrrk.krk.krrkk",
    "..kk.krrrk.kk..",
    "....krrrrrk....",
    "....krrrrrk....",
    ".....krrrk.....",
    ".....kkkkk.....",
  ],
  // Four tulips (lalele) on a cross of stems, heads turned outward.
  tulips: [
    ".......k..k..k.......",
    ".......kr.r.rk.......",
    ".......krrrrrk.......",
    ".......krrgrrk.......",
    "........krrrk........",
    ".........kkk.........",
    "..........k..........",
    "kkkk......k......kkkk",
    ".rrrk.....k.....krrr.",
    "..rrrk...krk...krrr..",
    "krrgrkkkkrgrkkkkrgrrk",
    "..rrrk...krk...krrr..",
    ".rrrk.....k.....krrr.",
    "kkkk......k......kkkk",
    "..........k..........",
    ".........kkk.........",
    "........krrrk........",
    ".......krrgrrk.......",
    ".......krrrrrk.......",
    ".......kr.r.rk.......",
    ".......k..k..k.......",
  ],
  // Rhombus in rings, with hooks (cârlige) curling off all four tips.
  ring: [
    "......k.k......",
    ".....k.k.k.....",
    "......kkk......",
    ".....kk.kk.....",
    "....kk.r.kk....",
    ".k.kk.r.r.kk.k.",
    "k.kk.r.r.r.kk.k",
    ".kk.r.rgr.r.kk.",
    "k.kk.r.r.r.kk.k",
    ".k.kk.r.r.kk.k.",
    "....kk.r.kk....",
    ".....kk.kk.....",
    "......kkk......",
    ".....k.k.k.....",
    "......k.k......",
  ],
  // Leaf spray: four branches out of a small flower, each ending in a leaf.
  spray: [
    "..k.............k..",
    ".krkk.........kkrk.",
    "krrrkk.......kkrrrk",
    ".krk..k.....k..krk.",
    "..k....k...k....k..",
    "........krk........",
    "........rgr........",
    "........krk........",
    "..k....k...k....k..",
    ".krk..k.....k..krk.",
    "krrrkk.......kkrrrk",
    ".krkk.........kkrk.",
    "..k.............k..",
  ],
  // Small rhombus with a red ring and gold heart, a hook either side.
  rhombus: [
    "......k......",
    ".....krk.....",
    "....kr.rk....",
    ".k.kr.g.rk.k.",
    "k.kr.ggg.rk.k",
    ".k.kr.g.rk.k.",
    "....kr.rk....",
    ".....krk.....",
    "......k......",
  ],
  // A gold bead threaded on the stem: a small rhombus with a red ring and black heart.
  bead: [
    "...g...",
    "..grg..",
    ".grkrg.",
    "grkgkrg",
    ".grkrg.",
    "..grg..",
    "...g...",
  ],
};

type Name = keyof typeof MOTIFS;

// How often each motif is chosen. Large ones carry the stripe, small ones rest it.
const WEIGHTS: [Name, number][] = [
  ["flower", 4],
  ["tulips", 3],
  ["ring", 3],
  ["spray", 3],
  ["rhombus", 3],
];

// Some motifs are worked in reverse, black where they were red and red where
// they were black, as embroiderers vary a band without changing its drawing.
const REVERSIBLE: Name[] = ["flower", "ring", "rhombus"];

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const swap = (line: string) => line.replace(/[rk]/g, (thread) => (thread === "r" ? "k" : "r"));

// The stem runs through every motif, so gaps on the centre line are stitched over.
function centred(line: string) {
  const pad = ".".repeat((FIELD - line.length) / 2);
  const field = pad + line + pad;
  return field[CENTRE] === "." ? field.slice(0, CENTRE) + "k" + field.slice(CENTRE + 1) : field;
}

const STEM = centred("k");

// An endless râu for one visit: rows are composed on demand, row i always the same.
export function weave(seed: number) {
  const rng = random(seed);
  const field: string[] = [];
  let last: Name | null = null;

  const compose = () => {
    const pool = WEIGHTS.filter(([name]) => name !== last);
    let pick = rng() * pool.reduce((sum, [, weight]) => sum + weight, 0);
    const [name] = pool.find(([, weight]) => (pick -= weight) < 0) ?? pool[0];
    last = name;
    const reversed = REVERSIBLE.includes(name) && rng() < 0.3;
    const gap = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < gap; i += 1) field.push(STEM);
    if (rng() < 0.35) {
      MOTIFS.bead.forEach((line) => field.push(centred(line)));
      for (let i = 0; i < gap; i += 1) field.push(STEM);
    }
    MOTIFS[name].forEach((line) => field.push(centred(reversed ? swap(line) : line)));
  };

  return (row: number) => {
    while (field.length <= row) compose();
    const zig = ZIGZAG[row % ZIGZAG.length];
    return `${zig}.${field[row]}.${[...zig].reverse().join("")}`;
  };
}

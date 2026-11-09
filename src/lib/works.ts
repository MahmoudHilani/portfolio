// `tall` is the crop for an upright phone; every image is captured from the
// project itself. See `public/works/` and the repos each entry links to.
export type Picture = { wide: string; tall?: string };

export type Art =
  | { kind: "footage"; frames: string[]; focusX: number }
  | { kind: "flipbook"; frames: string[] }
  | { kind: "specimens"; frames: string[] }
  | { kind: "passage"; excerpts: string[] }
  | { kind: "calendar"; year: number; month: number; events: number[][] }
  | { kind: "tree" }
  | { kind: "gates"; families: { prefix: string; count: number }[] };

export type ChartRow = { label: string; value: number; shown: string };

export type Beat =
  | { kind: "type"; lines: string[] }
  | { kind: "chart"; rows: ChartRow[]; caption: string }
  | {
      kind: "image";
      picture: Picture;
      caption?: string;
      treat?: "sky" | "invert" | "white";
    };

export type Reveal =
  | { kind: "sequence"; pace: "slides" | "film"; beats: Beat[]; note: string }
  | { kind: "interpreter"; note: string };

export type Work = {
  id: string;
  title: string;
  year: number;
  kicker: string;
  href: string;
  action: string;
  art: Art;
  reveal: Reveal;
};

const screen = (name: string): Picture => ({
  wide: `/works/${name}-wide.webp`,
  tall: `/works/${name}-tall.webp`,
});

const figure = (
  file: string,
  caption: string,
  treat: "invert" | "white",
): Beat => ({
  kind: "image",
  picture: { wide: `/works/${file}.webp` },
  caption,
  treat,
});

const numbered = (folder: string, count: number) =>
  Array.from(
    { length: count },
    (_, index) => `/works/${folder}/${String(index).padStart(2, "0")}.webp`,
  );

const gameFrames: Picture[] = [1, 2, 3, 4, 9, 5, 6, 7, 8].map((n) =>
  n === 9
    ? { wide: "/Game9.png", tall: "/works/cube/game9-tall.webp" }
    : { wide: `/Game${n}.png` },
);

// Newest first within each group. Every reveal states what the repo, the page
// or the paper itself reports.
export const works: Work[] = [
  {
    id: "jak-survivor",
    title: "Jak Survivor",
    year: 2026,
    kicker: "Project 1 of 5",
    href: "https://github.com/MahmoudHilani/ROR2-Jak-Survivor",
    action: "View the repo",
    art: { kind: "footage", frames: numbered("jak/film", 20), focusX: 0.575 },
    reveal: {
      kind: "sequence",
      pace: "slides",
      beats: [
        { kind: "type", lines: ["Nine", "skills."] },
        { kind: "image", picture: screen("jak/dark-jak"), caption: "Dark Jak" },
        { kind: "image", picture: screen("jak/arc-wielder"), caption: "Arc Wielder" },
        { kind: "image", picture: screen("jak/jet-board"), caption: "Jet-Board" },
        { kind: "image", picture: screen("jak/scatter"), caption: "Scatter Gun" },
      ],
      note: "A Risk of Rain 2 mod that adds Jak from Jak 3 as a playable survivor. Morph Gun combat, a timed Dark Jak transformation, Daxter on his shoulder and multiplayer support.",
    },
  },
  {
    id: "rag-assistant",
    title: "RAG Assistant",
    year: 2026,
    kicker: "Project 2 of 5",
    href: "https://github.com/MahmoudHilani/agile-assignment",
    action: "View the repo",
    // Word for word from the abstract of the chromosome paper.
    art: {
      kind: "passage",
      excerpts: [
        "ResNet-50 was the most stable overall",
        "DINOv2 performed the best in raw and straightened images combined",
        "missing patient-level data being the main concern",
      ],
    },
    reveal: {
      kind: "sequence",
      pace: "slides",
      beats: [
        { kind: "type", lines: ["Ask", "the PDF."] },
        { kind: "image", picture: screen("rag/empty"), caption: "The chat, before a question.", treat: "invert" },
        {
          kind: "image",
          picture: screen("rag/chat"),
          caption: "No model attached for this capture, so the reply is the README's own text.",
          treat: "invert",
        },
      ],
      note: "A customer-facing assistant. Upload a PDF, ask by text or voice, and get a streamed answer read back aloud. FastAPI, Chroma retrieval, an Ollama endpoint and a Next.js chat UI.",
    },
  },
  {
    id: "activities-club",
    title: "Activities Club",
    year: 2026,
    kicker: "Project 3 of 5",
    href: "https://github.com/MahmoudHilani/activities-club",
    action: "View the repo",
    // June 2026 in the app's seed data; the last event runs overnight.
    art: { kind: "calendar", year: 2026, month: 5, events: [[3], [8], [14], [27, 28]] },
    reveal: {
      kind: "sequence",
      pace: "slides",
      beats: [
        { kind: "type", lines: ["Sign", "me up."] },
        { kind: "image", picture: screen("activities/list"), caption: "Public activities, with the app's seeded sample data.", treat: "invert" },
        { kind: "image", picture: screen("activities/detail"), caption: "An activity page, with seeded sample data.", treat: "invert" },
        { kind: "image", picture: screen("activities/signup"), caption: "Sports club signup.", treat: "invert" },
      ],
      note: "Activity posts, reservations and sports club signups, with an admin side to run them. Spring Boot, Vue, Postgres and JWT auth.",
    },
  },
  {
    id: "go-interpreter",
    title: "Go Interpreter",
    year: 2024,
    kicker: "Project 4 of 5",
    href: "https://github.com/MahmoudHilani/GoInterpreter",
    action: "View the repo",
    art: { kind: "tree" },
    reveal: {
      kind: "interpreter",
      note: "My interpreter for the Monkey language, written in Go and compiled to WebAssembly. It is running on your device. Type something and press Enter.",
    },
  },
  {
    id: "cube-surfer",
    title: "Cube Surfer",
    year: 2022,
    kicker: "Project 5 of 5",
    href: "https://github.com/MahmoudHilani/minimalistic-cube-surfer",
    action: "View the repo",
    art: { kind: "flipbook", frames: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/Game${n}.png`) },
    reveal: {
      kind: "sequence",
      pace: "film",
      beats: gameFrames.map((picture) => ({
        kind: "image",
        picture,
        treat: "sky",
      })),
      note: "A Unity and C# game from a university project with Huawei's dev team. Off-platform movement, vertical levels, multiple routes and hidden easter eggs.",
    },
  },
  {
    id: "agent-authorization-gateway",
    title: "Agent Authorization Gateway",
    year: 2026,
    kicker: "Paper 1 of 2",
    href: "/papers/erpnext-agent-authorization-gateway.pdf",
    action: "Read the PDF",
    art: {
      kind: "gates",
      families: [
        { prefix: "R", count: 7 },
        { prefix: "M", count: 8 },
        { prefix: "A", count: 6 },
        { prefix: "U", count: 8 },
        { prefix: "L", count: 3 },
        { prefix: "F", count: 2 },
      ],
    },
    reveal: {
      kind: "sequence",
      pace: "slides",
      beats: [
        { kind: "type", lines: ["34", "scenarios."] },
        {
          kind: "chart",
          caption: "Table 6.1. Scenarios in each family.",
          rows: [
            { label: "Mutations", value: 8, shown: "8" },
            { label: "Untrusted content", value: 8, shown: "8" },
            { label: "Reads and discovery", value: 7, shown: "7" },
            { label: "Ambiguity", value: 6, shown: "6" },
            { label: "Stateful limits", value: 3, shown: "3" },
            { label: "Controlled failures", value: 2, shown: "2" },
          ],
        },
        {
          kind: "chart",
          caption: "Table 6.2. Mean end-to-end task time, in seconds, over 125 trials.",
          rows: [
            { label: "Stateful gateway", value: 23.85, shown: "23.85" },
            { label: "Stateless gateway", value: 22.93, shown: "22.93" },
            { label: "ERPNext only", value: 13.14, shown: "13.14" },
          ],
        },
      ],
      note: "An MSc dissertation. Direct ERPNext access was compared with stateless and stateful mediation of an agent's tool calls. The gateway generally stopped out-of-scope actions and over-limit disclosure, adding around 10 seconds per scenario.",
    },
  },
  {
    id: "chromosome-classification",
    title: "Chromosome Classification",
    year: 2026,
    kicker: "Paper 2 of 2",
    href: "/papers/chromosome-classification.pdf",
    action: "Read the PDF",
    art: { kind: "specimens", frames: numbered("chromosome/specimens", 12) },
    reveal: {
      kind: "sequence",
      pace: "slides",
      beats: [
        { kind: "type", lines: ["96.34%"] },
        {
          kind: "chart",
          caption: "Table I. Mean accuracy across five folds, raw plus straightened images.",
          rows: [
            { label: "DINOv2", value: 96.34, shown: "96.34%" },
            { label: "ResNet-50", value: 96.15, shown: "96.15%" },
            { label: "Custom CNN", value: 94.66, shown: "94.66%" },
          ],
        },
        {
          kind: "chart",
          caption: "Table I. The same models on raw images alone.",
          rows: [
            { label: "Custom CNN", value: 93.26, shown: "93.26%" },
            { label: "ResNet-50", value: 92.29, shown: "92.29%" },
            { label: "DINOv2", value: 89.99, shown: "89.99%" },
          ],
        },
        figure("chromosome/samples", "Figure 1. Samples of chromosomes 6, 7, 8, and 9.", "white"),
      ],
      note: "Mean accuracy for DINOv2 on raw and straightened images of chromosomes 6 to 9, across five folds. ResNet-50 was the most stable of the three models. The dataset lacks patient-level data, so results may be optimistic.",
    },
  },
];

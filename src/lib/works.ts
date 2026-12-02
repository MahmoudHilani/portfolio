// A screenshot, where the runner stands in it, and how much HUD to cut off its top.
export type Shot = { src: string; runner: readonly [number, number]; hud?: number };

export type Art =
  | { kind: "footage"; frames: string[]; focusX: number }
  | { kind: "flipbook"; shots: Shot[] }
  | { kind: "specimens"; frames: string[] }
  | { kind: "chat" }
  | { kind: "calendar"; year: number; month: number; events: number[][] }
  | { kind: "tree" }
  | { kind: "gates"; families: { prefix: string; count: number }[] };

export type Work = {
  id: string;
  title: string;
  href: string;
  action: string;
  art: Art;
  // Opens the interpreter on the page instead of following `href`.
  playable?: true;
};

const numbered = (folder: string, count: number) =>
  Array.from(
    { length: count },
    (_, index) => `/works/${folder}/${String(index).padStart(2, "0")}.webp`,
  );

// Newest first within each group.
export const works: Work[] = [
  {
    id: "jak-survivor",
    title: "Jak Survivor",
    href: "https://github.com/MahmoudHilani/ROR2-Jak-Survivor",
    action: "View the repo",
    art: { kind: "footage", frames: numbered("jak/film", 20), focusX: 0.575 },
  },
  {
    id: "rag-assistant",
    title: "RAG Assistant",
    href: "https://github.com/MahmoudHilani/agile-assignment",
    action: "View the repo",
    art: { kind: "chat" },
  },
  {
    id: "activities-club",
    title: "Activities Club",
    href: "https://github.com/MahmoudHilani/activities-club",
    action: "View the repo",
    // June 2026 in the app's seed data; the last event runs overnight.
    art: { kind: "calendar", year: 2026, month: 5, events: [[3], [8], [14], [27, 28]] },
  },
  {
    id: "go-interpreter",
    title: "Go Interpreter",
    href: "https://github.com/MahmoudHilani/GoInterpreter",
    action: "View the repo",
    art: { kind: "tree" },
    playable: true,
  },
  {
    id: "cube-surfer",
    title: "Cube Surfer",
    href: "https://github.com/MahmoudHilani/minimalistic-cube-surfer",
    action: "View the repo",
    // Gameplay only: the menu and victory screens are left out.
    art: {
      kind: "flipbook",
      shots: [
        { src: "/Game2.png", runner: [252, 306], hud: 60 },
        { src: "/Game4.png", runner: [250, 257] },
        { src: "/Game5.png", runner: [252, 323], hud: 60 },
        { src: "/Game6.png", runner: [257, 299], hud: 60 },
        { src: "/Game7.png", runner: [193, 274] },
        { src: "/Game8.png", runner: [242, 283] },
      ],
    },
  },
  {
    id: "agent-authorization-gateway",
    title: "Agent Authorization Gateway",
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
  },
  {
    id: "chromosome-classification",
    title: "Chromosome Classification",
    href: "/papers/chromosome-classification.pdf",
    action: "Read the PDF",
    art: { kind: "specimens", frames: numbered("chromosome/specimens", 12) },
  },
];

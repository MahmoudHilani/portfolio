export type Art =
  | { kind: "footage"; frames: string[]; focusX: number }
  | { kind: "specimens"; frames: string[] }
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
    title: "Modding",
    href: "https://github.com/MahmoudHilani/ROR2-Jak-Survivor",
    action: "View the repo",
    art: { kind: "footage", frames: numbered("jak/film", 20), focusX: 0.575 },
  },
  {
    id: "go-interpreter",
    title: "Programming Language",
    href: "https://github.com/MahmoudHilani/GoInterpreter",
    action: "View the repo",
    art: { kind: "tree" },
    playable: true,
  },
  {
    id: "agent-authorization-gateway",
    title: "LLMs",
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
    title: "Research",
    href: "/papers/chromosome-classification.pdf",
    action: "Read the PDF",
    art: { kind: "specimens", frames: numbered("chromosome/specimens", 12) },
  },
];

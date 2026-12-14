import type { Metadata } from "next";
import { Stitched } from "@/components/embroidery/stitched";
import paper from "../page.module.css";
import styles from "./project.module.css";
import { Walkthrough } from "./walkthrough";

const title = "Lassa Türkiye — Tyre finder redesign";
const description =
  "An independent redesign of Lassa’s Turkish website. Follow one tyre size from the sidewall to a shortlist of three models and a specific product.";
const url = "https://www.mahmoudhilani.com/lassa";
const images = [{
  url: url + "/home.webp",
  width: 2160,
  height: 1350,
  alt: "The Lassa Türkiye concept with a red SUV above the tyre finder.",
}];

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { type: "website", title, description, url, images, siteName: "Mahmoud Hilani" },
  twitter: { card: "summary_large_image", title, description, images },
};

const WHEEL = [
  "...kkkkk...",
  "..kkkkkkk..",
  ".kkkccckkk.",
  "kkkccrcckkk",
  "kkccrrrcckk",
  "kkcrrkrrckk",
  "kkccrrrcckk",
  "kkkccrcckkk",
  ".kkkccckkk.",
  "..kkkkkkk..",
  "...kkkkk...",
];

export default function Lassa() {
  return (
    <main className={paper.linen}>
      <article className={styles.project}>
        <header className={styles.byline}>
          <a href="/"><span aria-hidden="true">←</span> Mahmoud Hilani</a>
          <span>Independent concept · 2026</span>
        </header>
        <h1><Stitched chart={WHEEL} finished />Lassa Türkiye</h1>
        <p className={styles.intro}>
          What can you buy if all you know is “205/55 R16”? In my redesign
          of Lassa’s Turkish website, you enter the size on your tyre once.
          The site remembers it as you compare models and pick one to buy.
        </p>
        <Walkthrough />
        <section className={styles.notes}>
          <h2>Finding a dealer offline</h2>
          <p>
            I built the finder in React and TypeScript and packaged the whole
            site as a single HTML file. Open it without a connection and you
            can still browse 58 tyre models and search 573 dealers.
          </p>
          <p>
            The tricky part was spelling. A search for “kadikoy” needs to
            find “Kadıköy”. I normalised the Turkish characters for search
            and kept the original spelling on screen.
          </p>
          <p>
            Prices and stock change, so I left them out of the offline
            file. Once you’re online, the buy button takes you straight
            to the tyre you picked in the live shop.
          </p>
        </section>
        <footer className={styles.credit}>
          Independent design study using Lassa’s public catalogue from
          13 December 2026. The Lassa brand and product photos belong to
          Brisa. The campaign image was AI-generated for this concept.
        </footer>
      </article>
    </main>
  );
}

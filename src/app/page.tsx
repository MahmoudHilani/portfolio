import { Embroidery } from "@/components/embroidery/embroidery";
import { Stitched } from "@/components/embroidery/stitched";
import { Underlines } from "@/components/embroidery/underlines";
import styles from "./page.module.css";

const EMAIL = "hilanimahmoud@icloud.com";

// A ladybird in the râu's red and black wool, with the underlines' cream for
// the two pale marks on its head. 7 stitches square so the favicon (icon.svg)
// is the same chart at 2px a stitch.
const LADYBIRD = [
  "..kkk..",
  ".kckck.",
  ".rrkrr.",
  "rkrkrkr",
  "rrrkrrr",
  "rkrkrkr",
  ".rrkrr.",
];

// The Irish tricolour, green, white and orange, twice as wide as tall.
const FLAG = Array.from({ length: 3 }, () => "eewwoo");

export default function Home() {
  return (
    <main className={styles.page}>
      <article className={styles.note}>
        <Underlines className={styles.underlines} />
        <h1>
          <Stitched chart={LADYBIRD} finished className={styles.mark} />
          Mahmoud Hilani
        </h1>
        <p>
          I automate boring businesses, starting with my own.{" "}
          <span className={styles.nowrap}>Co-founder</span> and CTO of Daimlas
          and moving it into software.
        </p>
        <p>
          Did research at Griffith College Dublin on{" "}
          <a href="/papers/erpnext-agent-authorization-gateway.pdf">
            AI agents in business software
          </a>{" "}
          and{" "}
          <a href="/papers/chromosome-classification.pdf">
            chromosome classification
          </a>
          .
        </p>
        <p>
          My take on <a href="/lassa">Lassa Türkiye’s tyre finder</a>.
        </p>
        <p>
          <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          <br />
          <span className={styles.place}>
            Dublin
            <Stitched chart={FLAG} label="Irish flag, cross-stitched" />
          </span>
        </p>
      </article>
      <Embroidery className={styles.rau} />
    </main>
  );
}

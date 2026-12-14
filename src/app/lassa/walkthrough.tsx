"use client";

import { useState } from "react";
import styles from "./project.module.css";

const screens = [
  {
    id: "home",
    label: "Find a size",
    alt: "Lassa homepage with a red SUV and a choice of searching by tyre size or vehicle.",
    caption: "Enter 205/55 R16 and the catalogue narrows to four models. If you don’t have the size handy, you can start with your car instead.",
  },
  {
    id: "compare",
    label: "Compare",
    alt: "Revola, Multiways 2 and Snoways 5 compared by season and vehicle type, with 205/55 R16 highlighted.",
    caption: "Pick up to three tyres. The comparison lines up summer, all-season and winter options and highlights your size among the sizes they share.",
  },
  {
    id: "detail",
    label: "Choose a tyre",
    alt: "Revola product panel with size 205/55 R16 and load and speed rating 94W XL selected.",
    caption: "Open Revola and 205/55 R16 is already selected. Choosing the load and speed rating completes the link to that exact tyre in the shop.",
  },
];

export function Walkthrough() {
  const [selected, setSelected] = useState(0);
  const screen = screens[selected];
  return (
    <figure>
      <div className={styles.steps} role="group" aria-label="Redesign screenshots">
        {screens.map(({ id, label }, index) => (
          <button
            key={id}
            type="button"
            aria-pressed={selected === index}
            onClick={() => setSelected(index)}
          >
            {label}
          </button>
        ))}
      </div>
      <picture className={styles.screen}>
        <source media="(max-width: 540px)" srcSet={`/lassa/${screen.id}-mobile.webp`} />
        <img src={`/lassa/${screen.id}.webp`} alt={screen.alt} width="2160" height="1350" />
      </picture>
      <figcaption aria-live="polite">{screen.caption}</figcaption>
    </figure>
  );
}

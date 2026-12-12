import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import { Back } from "@/components/stage/back";
import { Theatre } from "@/components/stage/theatre";

export const metadata: Metadata = {
  title: "Bored?",
  alternates: { canonical: "/bored" },
};

export const viewport: Viewport = {
  themeColor: "#11110f",
};

export default function Bored() {
  preload("/portrait-hero-wide.webp", { as: "image", fetchPriority: "high" });
  return (
    <>
      <Back />
      <Theatre />
    </>
  );
}

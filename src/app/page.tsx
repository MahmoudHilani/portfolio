import { preload } from "react-dom";
import { Theatre } from "@/components/stage/theatre";

export default function Home() {
  preload("/portrait-hero-wide.webp", { as: "image", fetchPriority: "high" });
  return <Theatre />;
}

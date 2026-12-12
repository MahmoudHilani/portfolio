import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://mahmoudhilani.com", changeFrequency: "monthly", priority: 1 },
    { url: "https://mahmoudhilani.com/bored", changeFrequency: "monthly", priority: 0.3 },
  ];
}

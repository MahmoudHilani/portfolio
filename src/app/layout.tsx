import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import "./globals.css";

// On www so crawlers get the image directly, without the apex's redirect.
const LINK_PREVIEW = {
  url: "https://www.mahmoudhilani.com/link-preview.jpg",
  width: 1200,
  height: 630,
  alt: "Mahmoud Hilani. I automate boring businesses, starting with my own. A cross-stitched ladybird and a band of red and black Moldovan embroidery on linen.",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://mahmoudhilani.com"),
  title: {
    default: "Mahmoud's portfolio",
    template: "%s | Mahmoud Hilani",
  },
  description:
    "I automate boring businesses, starting with my own.",
  keywords: [
    "Mahmoud Hilani",
    "software engineer",
    "web developer",
    "Dublin",
    "Next.js developer",
    "React developer",
    "portfolio",
  ],
  authors: [{ name: "Mahmoud Hilani", url: "/" }],
  creator: "Mahmoud Hilani",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_IE",
    url: "/",
    siteName: "Mahmoud Hilani",
    title: "Mahmoud's portfolio",
    description:
      "I automate boring businesses, starting with my own.",
    images: [LINK_PREVIEW],
  },
  twitter: {
    card: "summary_large_image",
    title: "Mahmoud's portfolio",
    description:
      "I automate boring businesses, starting with my own.",
    images: [LINK_PREVIEW],
    creator: "@MahmoodHilani",
  },
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
};

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-bricolage",
  display: "swap",
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`scrollbar-none ${bricolage.variable} ${bricolage.className}`}
    >
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Person",
              name: "Mahmoud Hilani",
              url: "https://mahmoudhilani.com",
              image: LINK_PREVIEW.url,
              jobTitle: "Software Engineer",
              address: {
                "@type": "PostalAddress",
                addressLocality: "Dublin",
                addressCountry: "IE",
              },
              sameAs: [
                "https://github.com/MahmoudHilani",
                "https://www.linkedin.com/in/mahmoud-hilani/",
                "https://x.com/MahmoodHilani",
              ],
            }).replace(/</g, "\\u003c"),
          }}
        />
        <div>{children}</div>
      </body>
    </html>
  );
}

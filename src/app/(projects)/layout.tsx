import { Toaster } from "sonner";
import { Navbar } from "@/components/navbar";

// Lives here rather than in the root layout so the home page doesn't download
// a dock and a toaster it never shows.
export default function ProjectsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <Navbar />
      <Toaster />
    </>
  );
}

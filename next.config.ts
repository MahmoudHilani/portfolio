import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets other tailnet machines load dev assets and hot reload.
  allowedDevOrigins: ["dell-server.tail33e7ae.ts.net", "100.65.145.58"],
  // Keep next dev from rewriting AGENTS.md and CLAUDE.md.
  agentRules: false,
  async redirects() {
    return [
      { source: "/interpreter", destination: "/bored#go-interpreter", permanent: true },
      { source: "/lasso", destination: "/lassa", permanent: false },
    ];
  },
  // Serve the standalone site directly, outside the portfolio's layout.
  async rewrites() {
    return [{ source: "/lassa", destination: "/lassa/index.html" }];
  },
};

export default nextConfig;

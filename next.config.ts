import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // `next dev` would create a second AGENTS.md in the root. Our rules live in doc/agents.md only.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // One week to begin with. Raise it once HTTPS has worked on the real domain for a while.
          { key: "Strict-Transport-Security", value: "max-age=604800" },
        ],
      },
    ];
  },
};

export default nextConfig;

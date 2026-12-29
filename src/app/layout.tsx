import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

// The "opsz" axis draws large titles tighter and sharper than small text.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "BriefReady",
  description: "Paste a client's message. See what is confirmed, unclear and missing before you quote.",
};
export const viewport: Viewport = {
  themeColor: "#efedea",
};

// Runs before the first paint, so a dark page never flashes white. Without storage the page stays light.
const THEME_SCRIPT = `try{if(localStorage.getItem("briefready.theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* Browsers hide the nonce from scripts, so React sees a difference that is not one. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        <div id="announcer" className="toast" role="status" aria-live="polite" suppressHydrationWarning />
      </body>
    </html>
  );
}

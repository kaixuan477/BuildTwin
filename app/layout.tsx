import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BuildTwin — From conversation to verified build",
  description:
    "Vibe code without losing ownership of your product. An explainable technical cofounder that attends product conversations, connects every decision to the code AI produced, and learns from mistakes.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#f3f1ec",
};

const designContract = `<!--
THESIS: BuildTwin is a live cue book where conversation becomes an approved, verifiable agent run; it refuses inventory-first admin dashboards.
OWN-WORLD: Cool paper, ultramarine structure, chartreuse cue tape, coral conflict marks, clipped evidence strips, ruled ledgers, and square stage-manager controls.
STORY: Hear the signal, inspect the proof, resolve the decision, cue the agents, verify the work, and promote the safeguard.
FIRST VIEWPORT: A compact rail frames a three-part command desk: room log left, oversized decision sheet center, agent run sheet right; the human GO control anchors the decision.
FORM: Stage-manager cue book, grounded direction 4, seed b86585d5.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, and DESIGN.md
-->`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <div className="design-contract" aria-hidden="true" dangerouslySetInnerHTML={{ __html: designContract }} />
        {children}
      </body>
    </html>
  );
}

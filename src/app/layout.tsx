import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono-jb", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "JobPulse AI — Telegram & LLM Job Application Tracker",
  description:
    "Forward email/lowongan ke Telegram → LLM structured output → Kanban real-time.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      className={`dark ${inter.variable} ${jakarta.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-slate-50 text-slate-900 dark:bg-[#0F172A] dark:text-slate-100 font-sans transition-colors duration-200 selection:bg-yellow-400 selection:text-slate-900">
        {children}
      </body>
    </html>
  );
}

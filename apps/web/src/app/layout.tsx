import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AuthProvider } from "@/components/AuthContext";
import { AppThemeShell } from "@/components/AppThemeShell";
import { BackendStatusBanner } from "@/components/BackendStatusBanner";
import { Navbar } from "@/components/Navbar";
import { PresenceAndInvitesProvider } from "@/components/PresenceAndInvitesProvider";
import { ThemeProvider } from "@/components/ThemeContext";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Chess7 — Play, Analyze & Master Chess",
  description:
    "Online & Offline Multiplayer Chess, All Variants, Stockfish 19 + Lichess Analysis, Chess Lab AI Research, Tactics, Openings & Signature Themes.",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#090d16] font-sans text-slate-100 antialiased selection:bg-amber-400/30 selection:text-amber-200">
        <AuthProvider>
          <PresenceAndInvitesProvider>
            <ThemeProvider>
              <AppThemeShell>
                <BackendStatusBanner />
                <Navbar />
                <main className="pb-20 md:pb-8">{children}</main>
              </AppThemeShell>
            </ThemeProvider>
          </PresenceAndInvitesProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

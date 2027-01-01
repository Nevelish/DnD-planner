import type { Metadata } from "next";
import { Geist, Geist_Mono, Cinzel, Inter, Share_Tech_Mono } from "next/font/google";
import "./globals.css";

import { NavBar } from "@/components/layout/nav-bar";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { ConfirmProvider } from "@/components/confirm";
import { TimeZoneSync } from "@/components/layout/timezone-sync";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const shareTechMono = Share_Tech_Mono({
  variable: "--font-share-tech-mono",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "DnD Planner",
  description: "Plan campaigns, schedule sessions, and track your party.",
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/icons/favicon.ico", sizes: "any" },
      { url: "/icons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-48x48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

// Runs before hydration to apply the persisted skin without a flash,
// mirroring how next-themes handles the light/dark class toggle. Kept in
// sync manually with src/lib/skin.ts (STORAGE_KEY, SKINS) since an inline
// script can't import from app code.
const SKIN_BOOTSTRAP_SCRIPT = `(function(){try{if(localStorage.getItem("dnd-planner-skin")==="nier")document.documentElement.dataset.skin="nier";}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${cinzel.variable} ${inter.variable} ${shareTechMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SKIN_BOOTSTRAP_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <ConfirmProvider>
            <NavBar />
            <main className="flex flex-1 flex-col">{children}</main>
          </ConfirmProvider>
          <Toaster richColors position="top-right" />
          <TimeZoneSync />
        </ThemeProvider>
      </body>
    </html>
  );
}

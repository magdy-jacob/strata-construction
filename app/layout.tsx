import type { Metadata } from "next";
import { Anton, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const display = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://strata-construction.vercel.app"),
  title: "STRATA — Built upward",
  description:
    "STRATA is a construction group raising towers that have to stand for a hundred years. Scroll to build the tower: 20 levels, 64 metres, one crane.",
  openGraph: {
    title: "STRATA — Built upward",
    description:
      "A scroll-driven 3D construction demo. Twenty levels assembled in the browser with three.js, GSAP and a lot of concrete.",
    images: ["/og.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "STRATA — Built upward",
    description: "A scroll-driven 3D construction demo built in the browser.",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}

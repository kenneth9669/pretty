import type { Metadata } from "next";
import {
  Anton,
  Caveat,
  Courier_Prime,
  Geist,
  Geist_Mono,
  Playfair_Display,
  Space_Grotesk,
} from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const playfairDisplay = Playfair_Display({
  variable: "--font-pretty-serif",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const caveat = Caveat({
  variable: "--font-pretty-handwritten",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-pretty-y2k",
  subsets: ["latin"],
});

const courierPrime = Courier_Prime({
  variable: "--font-pretty-retro",
  subsets: ["latin"],
  weight: ["400", "700"],
});

const anton = Anton({
  variable: "--font-pretty-impact",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "PRETTY",
  description:
    "PRETTY — Playful, creative photo booth and scrapbook studio with live filters, effects, stickers, typography, and high-resolution export.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${playfairDisplay.variable} ${caveat.variable} ${spaceGrotesk.variable} ${courierPrime.variable} ${anton.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

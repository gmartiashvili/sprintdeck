import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const displayFont = localFont({
  src: "./fonts/SpaceGrotesk-Latin.woff2",
  variable: "--font-display",
  weight: "300 700",
  display: "swap",
});

const bodyFont = localFont({
  src: "./fonts/Manrope-Latin.woff2",
  variable: "--font-body",
  weight: "200 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SprintDeck",
  description:
    "Multi-board project management workspace with team collaboration and AI assistance.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${displayFont.variable} ${bodyFont.variable}`}>
        {children}
      </body>
    </html>
  );
}

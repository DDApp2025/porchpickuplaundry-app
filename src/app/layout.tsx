import type { Metadata, Viewport } from "next";
import { Jost, Playfair_Display } from "next/font/google";
import "./globals.css";

// Same Google Fonts families and weights as porchpickuplaundry.com, self-hosted by next/font.
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  style: ["normal", "italic"],
});

const jost = Jost({
  variable: "--font-jost",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
});

export const metadata: Metadata = {
  title: {
    default: "Porch Pickup Laundry",
    template: "%s | Porch Pickup Laundry",
  },
  description:
    "Wash and fold with free pickup and delivery in Las Vegas, Henderson, Summerlin, and North Las Vegas.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1a2744",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${playfair.variable} ${jost.variable} antialiased min-h-screen`}>
        {children}
      </body>
    </html>
  );
}

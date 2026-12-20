import type { Metadata, Viewport } from "next";
import { Jost, Playfair_Display } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { MESSAGES } from "@/i18n/messages";
import { env } from "@/lib/env";
import { OG_IMAGE, SITE_NAME } from "@/lib/seo";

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

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    // Canonical links and Open Graph URLs are written as paths and resolved against the app's own address.
    metadataBase: new URL(env.appUrl),
    title: {
      default: "Porch Pickup Laundry",
      template: "%s | Porch Pickup Laundry",
    },
    description: MESSAGES[locale].meta.description,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: locale === "es" ? "es_US" : "en_US",
      images: [{ url: OG_IMAGE, alt: "Porch Pickup Laundry Co." }],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1a2744",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body className={`${playfair.variable} ${jost.variable} antialiased min-h-screen`}>
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}

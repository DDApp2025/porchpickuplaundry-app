import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { ReactNode } from "react";
import type { Locale } from "../../i18n/config";
import { translator } from "../../i18n/translate";

// PPL brand tokens for email. Email clients need inline styles, so values are repeated here.
export const brand = {
  navy: "#1a2744",
  navyDeep: "#0f1a2e",
  navyMid: "#2d4070",
  cream: "#faf7f2",
  cream2: "#f5f0e8",
  stone: "#e2d9c8",
  gold: "#b8942a",
  goldLight: "#f5ecd0",
  text: "#0f1a2e",
  muted: "#3a4a6b",
};

const display = "'Playfair Display', Georgia, 'Times New Roman', serif";
const body = "Jost, 'Helvetica Neue', Arial, sans-serif";

export function EmailLayout({
  preview,
  heading,
  children,
  badge,
  locale = "en",
}: {
  preview: string;
  heading: string;
  children: ReactNode;
  badge?: string;
  /** Language of the visible text. Admin emails leave it out and stay English. */
  locale?: Locale;
}) {
  const t = translator(locale, "email");
  return (
    <Html lang={locale}>
      <Head>
        {/* Same Google Fonts stylesheet as porchpickuplaundry.com. Clients that block web fonts use the fallbacks. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- this is an email template, not a Next.js page */}
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=Jost:wght@300;400;500;600&display=swap"
          rel="stylesheet"
        />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: brand.cream, margin: 0, padding: "24px 0", fontFamily: body, color: brand.text }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", backgroundColor: "#ffffff", border: `1px solid ${brand.stone}`, borderRadius: 12, overflow: "hidden" }}>
          <Section style={{ backgroundColor: brand.navy, padding: "18px 28px", borderBottom: `3px solid ${brand.gold}` }}>
            <Text style={{ margin: 0, color: brand.cream, fontFamily: display, fontSize: 20, letterSpacing: 0.5 }}>
              Porch Pickup Laundry
              {badge ? (
                <span style={{ marginLeft: 10, backgroundColor: brand.gold, color: "#ffffff", fontFamily: body, fontSize: 10, letterSpacing: 2, padding: "2px 8px", borderRadius: 999, verticalAlign: "middle" }}>
                  {badge}
                </span>
              ) : null}
            </Text>
          </Section>
          <Section style={{ padding: "28px 28px 8px" }}>
            <Heading as="h1" style={{ margin: "0 0 16px", fontFamily: display, fontSize: 26, lineHeight: "32px", color: brand.navy, fontWeight: 600 }}>
              {heading}
            </Heading>
            {children}
          </Section>
          <Hr style={{ borderColor: brand.stone, margin: "16px 28px" }} />
          <Section style={{ padding: "0 28px 24px" }}>
            <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: brand.muted }}>
              {t("footer")}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <Text style={{ margin: "0 0 14px", fontSize: 15, lineHeight: "23px", color: brand.text }}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={{ margin: "0 0 14px", fontSize: 13, lineHeight: "20px", color: brand.muted }}>{children}</Text>;
}

export function CTA({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "8px 0 20px" }}>
      <Button href={href} style={{ backgroundColor: brand.navy, color: brand.cream, padding: "12px 24px", borderRadius: 999, fontSize: 15, fontWeight: 500, textDecoration: "none" }}>
        {children}
      </Button>
    </Section>
  );
}

/** Highlighted box with a gold left rule, for notes, amounts and payment instructions. */
export function Callout({ children }: { children: ReactNode }) {
  return (
    <Section style={{ backgroundColor: brand.goldLight, borderLeft: `4px solid ${brand.gold}`, borderRadius: 6, padding: "12px 16px", margin: "0 0 16px" }}>
      {children}
    </Section>
  );
}

/** Two-column detail rows (label, value). */
export function Details({ rows }: { rows: [string, string][] }) {
  return (
    <Section style={{ backgroundColor: brand.cream2, borderRadius: 8, padding: "12px 16px", margin: "0 0 16px" }}>
      {rows.map(([label, value]) => (
        <Text key={label} style={{ margin: "0 0 6px", fontSize: 14, lineHeight: "20px", color: brand.text }}>
          <span style={{ color: brand.muted }}>{label}: </span>
          <strong>{value}</strong>
        </Text>
      ))}
    </Section>
  );
}

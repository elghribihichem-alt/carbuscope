import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed, IBM_Plex_Mono, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import "../styles/black-baril-lagune.css";
import "../styles/black-baril-stations.css";
import "../styles/black-baril-cartography.css";
import "../styles/black-baril-statistics.css";
import "../styles/black-baril-entry.css";
import "../styles/black-baril-comparison.css";
import "../styles/black-baril-urban.css";
import "../styles/black-baril-modules.css";
import "../styles/black-baril-jetons.css";
import "../styles/black-baril-socle.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/app/theme-provider";

// IBM Plex couvre Sans, Condensed, Mono et Arabic dans une seule famille.
// Les variables --font-geist-* sont conservees : des composants les utilisent
// deja, seule la police qu'elles designent change.
const geistSans = IBM_Plex_Sans({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = IBM_Plex_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const plexCondensed = IBM_Plex_Sans_Condensed({
  variable: "--font-bb-display",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
});

// Les referentiels portent name_ar sur les 24 gouvernorats et 279 delegations.
const plexArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-bb-arabe",
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "BLACK BARIL — Intelligence réseau & terrain",
  description:
    "Plateforme d’intelligence territoriale des réseaux de carburant en Tunisie : stations, veille terrain, cartographie et aide à la décision.",
  keywords: ["stations-service", "Tunisie", "carburant", "observatoire", "carte", "veille concurrentielle", "Agil", "TotalEnergies", "Shell"],
  authors: [{ name: "BLACK BARIL" }],
  icons: { icon: "/images/black-baril-mark.svg" },
  openGraph: {
    title: "BLACK BARIL — Intelligence réseau & terrain",
    description: "L'infrastructure de données de référence du secteur des stations-service en Tunisie.",
    siteName: "BLACK BARIL",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${plexCondensed.variable} ${plexArabic.variable} antialiased bg-background text-foreground`}
      >
        {/* Thème unique : toutes les couleurs viennent du :root de
            src/styles/black-baril-jetons.css. « light » ne sert qu'aux
            bibliothèques qui lisent le thème (notifications) ; aucune règle CSS
            ne cible de classe de thème, et les variantes dark: ne s'activent jamais. */}
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          forcedTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          {children}
          <Toaster />
          <SonnerToaster position="top-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { Fraunces, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import { MeProvider } from "@/components/MeProvider";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { BRAND, SHARE_IMAGE } from "@/lib/config";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", axes: ["opsz", "SOFT"], display: "swap" });
const instrument = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", weight: ["400", "500", "600"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(BRAND.url),
  title: {
    default: "Hewn — Turn a photo of furniture into a plan you can build",
    template: "%s · Hewn",
  },
  description: BRAND.description,
  applicationName: BRAND.name,
  // A preview or demo deployment can ask search engines to leave it out.
  ...(process.env.HEWN_NOINDEX === "1" ? { robots: { index: false, follow: false } } : {}),
  keywords: [
    "DIY furniture plans",
    "woodworking plans from a photo",
    "furniture look-alike plans",
    "build your own furniture",
    "cut list generator",
    "AI woodworking plans",
  ],
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    title: "Hewn — See it. Build it.",
    description: BRAND.description,
    images: [SHARE_IMAGE],
  },
  twitter: { card: "summary_large_image", title: "Hewn — See it. Build it.", description: BRAND.description, images: [SHARE_IMAGE] },
};

export const viewport: Viewport = {
  themeColor: "#14110D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${instrument.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-paper text-ink">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-blaze focus:px-4 focus:py-2 focus:font-semibold">
          Skip to content
        </a>
        <MeProvider>
          <SiteHeader />
          <main id="main" className="flex-1">
            {children}
          </main>
          <SiteFooter />
        </MeProvider>
      </body>
    </html>
  );
}

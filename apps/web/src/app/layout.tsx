import { Backdrop } from "@/components/stage/Backdrop";
import type { Metadata, Viewport } from "next";
import { Jost, League_Gothic } from "next/font/google";
import "./globals.css";

const sans = Jost({ subsets: ["latin"], variable: "--font-sans" });
const display = League_Gothic({ subsets: ["latin"], variable: "--font-display" });

export const metadata: Metadata = {
  title: { default: "Secret Hitler Online", template: "%s · Secret Hitler Online" },
  description: "Hidden roles, secret policies and one government you cannot trust. A free online table for 5 to 10 friends.",
};
export const viewport: Viewport = { themeColor: "#0f0b08", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body>
        <Backdrop />
        {children}
      </body>
    </html>
  );
}

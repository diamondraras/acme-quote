import "./globals.css";
import type { ReactNode } from "react";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import Nav from "./components/Nav";

const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata = { title: "Acme · Devis", description: "Demandes de devis Acme Quincaillerie, préparées puis validées par l'équipe" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <div className="shell">
          <aside className="side">
            <div className="brand">
              <span className="brand-mark" aria-hidden>A</span>
              <span>Acme devis<small>Quincaillerie · Lyon</small></span>
            </div>
            <Nav />
            <div className="side-foot">Chaque devis est relu par un commercial avant envoi</div>
          </aside>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}

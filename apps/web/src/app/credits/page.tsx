import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { Scene } from "@/components/stage/Scene";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Credits" };

const CC0 = ["CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"] as const;
const OFL = ["SIL Open Font License 1.1", "https://openfontlicense.org/"] as const;
const SOURCES = [
  ["The game", "Goat, Wolf, & Cabbage", "https://www.secrethitler.com/", ["CC BY-NC-SA 4.0", "https://creativecommons.org/licenses/by-nc-sa/4.0/"], "Rules of Secret Hitler, adapted for online play. This version is shared under the same licence."],
  ["Bodies, hair and movement", "Quaternius", "https://quaternius.com/", CC0, "Universal Base Characters, and Universal Animation Library 1 and 2. The clothes were made for this game."],
  ["Furniture, street lamps and surfaces", "Poly Haven", "https://polyhaven.com/", CC0, "Chandelier 03, Green Chair 01, Vintage Grandfather Clock 01, Marble Bust 01, Gothic Cabinet 01, Classic Console 01, Mantel Clock 01, Fancy Picture Frame 01 and 02, Book Encyclopedia Set 01, Street Lamp 01, Horse Statue 01, and nine textures."],
  ["Headline typeface", "League Gothic, The League of Moveable Type", "https://www.theleagueofmoveabletype.com/league-gothic", OFL, ""],
  ["Text typeface", "Jost*, Owen Earl", "https://indestructibletype.com/Jost.html", OFL, ""],
] as const;

export default function CreditsPage() {
  return (
    <>
      <Scene />
      <Navbar />
      <main className="relative z-10 px-3 py-8 sm:px-6 sm:py-12">
        <article className="paper mx-auto max-w-3xl rounded-sm px-5 py-8 sm:px-12 sm:py-12">
          <h1 className="font-display text-6xl uppercase leading-[0.9] sm:text-7xl">Credits</h1>
          <p className="mt-3 text-lg">Everything here is free to use. Thank you to the people who made it.</p>
          <dl className="mt-8 space-y-6">
            {SOURCES.map(([what, who, href, [licence, licenceUrl], note]) => (
              <div key={what}>
                <dt className="font-display text-3xl uppercase leading-none">{what}</dt>
                <dd className="mt-1">
                  <a className="link" href={href}>{who}</a>, <a className="link" href={licenceUrl}>{licence}</a>. {note}
                </dd>
              </div>
            ))}
          </dl>
        </article>
      </main>
      <Footer />
    </>
  );
}

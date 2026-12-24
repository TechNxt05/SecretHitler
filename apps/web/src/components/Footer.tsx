import Link from "next/link";
import { QualityPicker } from "./QualityPicker";

export function Footer() {
  return (
    <footer className="relative z-10 border-t border-ivory/15 bg-midnight px-5 py-8 sm:px-10">
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-6">
        <p className="max-w-[60ch] text-ivory/80">
          Secret Hitler was created by Goat, Wolf, &amp; Cabbage and is licensed under{" "}
          <a className="link" href="https://creativecommons.org/licenses/by-nc-sa/4.0/">
            CC BY-NC-SA 4.0
          </a>
          . This is a free fan version with its own art. <Link className="link" href="/credits">Credits</Link>
        </p>
        <QualityPicker />
      </div>
    </footer>
  );
}

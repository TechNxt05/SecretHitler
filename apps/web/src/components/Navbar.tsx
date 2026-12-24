import Link from "next/link";

export function Navbar() {
  return (
    <header className="relative z-20 flex min-h-16 items-center justify-between gap-3 bg-midnight/75 px-4 sm:px-10">
      <Link href="/" className="font-display text-3xl uppercase leading-none tracking-wide">
        Secret Hitler
      </Link>
      <nav aria-label="Main" className="flex">
        <Link href="/tutorial" className="grid min-h-11 place-items-center px-3 font-semibold hover:text-gold sm:px-4">
          Practice
        </Link>
        <Link href="/rules" className="grid min-h-11 place-items-center px-3 font-semibold hover:text-gold sm:px-4">
          Rules
        </Link>
      </nav>
    </header>
  );
}

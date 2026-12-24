"use client";

import { HelpCircle } from "lucide-react";
import { useState } from "react";

export function HelpPopover({ title, body }: { title: string; body: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`Help: ${title}`} className="-m-2 grid h-11 w-11 place-items-center rounded-full text-gold hover:text-ivory">
        <HelpCircle className="h-5 w-5" />
      </button>
      {open && (
        <div className="paper absolute bottom-10 right-0 z-50 w-72 max-w-[80vw] rounded-sm p-4 leading-snug">
          <p className="font-semibold">{title}</p>
          <p className="mt-1">{body}</p>
        </div>
      )}
    </div>
  );
}

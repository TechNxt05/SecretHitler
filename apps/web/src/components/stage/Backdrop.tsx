"use client";

import { useQuality } from "@/lib/quality";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Component, useCallback, useState, type ReactNode } from "react";
import { useStage } from "./store";

const StageCanvas = dynamic(() => import("./StageCanvas"), { ssr: false });

/** A 3D file that will not load must never take the page down with it. */
class Guard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The one stage behind every page. It stays mounted while pages change. */
export function Backdrop() {
  const pathname = usePathname();
  const quality = useQuality();
  const { place, mood } = useStage();
  const [readyPlace, setReadyPlace] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setReadyPlace(place), [place]);
  const onFail = useCallback(() => setFailed(true), []);
  if (pathname.startsWith("/studio")) return null;
  const live = (quality === "full" || quality === "light") && !failed;
  const picture = place === "square" ? "/art/square.webp" : `/art/chamber-${mood === "night" ? "evening" : mood}.webp`;
  return (
    <div className="fixed inset-0 z-0 bg-midnight">
      {live && (
        <div className="absolute inset-0">
          <Guard onFail={onFail}>
            <StageCanvas quality={quality} onReady={onReady} onFail={onFail} />
          </Guard>
        </div>
      )}
      {/* The picture covers loading, and stands in where 3D is off. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={picture}
        src={picture}
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-1000"
        style={{ opacity: live && readyPlace === place ? 0 : 1 }}
      />
    </div>
  );
}

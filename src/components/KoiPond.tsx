"use client";

import { useEffect, useRef, useState } from "react";

/* ASCII Koi (github.com/pursurer/ascii-koi, MIT), the same pond as arcaven.solutions,
   but calmer: fewer koi, about 30 frames a second. It pauses in a hidden tab
   and holds still for anyone who prefers reduced motion. */

type Rgb = [number, number, number];
type Pond = { size(w: number, h: number): void; start(): void; stop(): void; resume(): void };
type KoiLib = { createPond(opts: Record<string, unknown>): Pond };

const NAVY: Rgb = [15, 27, 51];
const WHITE: Rgb = [255, 255, 255];
const PALETTE = { water: "#e8f1f8", ink: "#0f1b33", accent: "#0a7ab9", koiLight: "#ffffff", koiDark: "#0f1b33", dark: false };

function koiColours({ water, mixC }: { water: Rgb; mixC: (a: Rgb, b: Rgb, k: number) => Rgb }) {
  const fin = mixC(water, NAVY, 0.3);
  return {
    course: { red: [10, 122, 185], white: WHITE, black: NAVY, fin },
    vermilion: { red: [71, 202, 254], white: WHITE, black: NAVY, fin },
    gold: { red: [30, 58, 110], white: WHITE, black: NAVY, fin },
    sakura: { red: [120, 170, 214], white: WHITE, black: [40, 52, 80], fin },
  };
}

function loadKoi(): Promise<KoiLib> {
  const w = window as unknown as { AsciiKoi?: KoiLib };
  if (w.AsciiKoi) return Promise.resolve(w.AsciiKoi);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/vendor/ascii-koi/pond.js";
    s.async = true;
    s.onload = () => (w.AsciiKoi ? resolve(w.AsciiKoi) : reject(new Error("Koi did not load")));
    s.onerror = () => reject(new Error("Koi did not load"));
    document.head.appendChild(s);
  });
}

export function KoiPond() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let pond: Pond | null = null;
    let cancelled = false;
    let started = false;
    const fit = () => pond?.size(window.innerWidth, window.innerHeight);
    const sync = () => {
      if (!pond) return;
      if (document.hidden) pond.stop();
      else if (started) pond.resume();
      else {
        pond.start();
        started = true;
      }
    };
    loadKoi()
      .then((lib) => {
        if (cancelled || !ref.current) return;
        pond = lib.createPond({
          canvas: ref.current,
          reduce: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          most: 5,
          dpr: () => 1,
          gap: () => 32,
          palette: () => PALETTE,
          koi: koiColours,
          dim: () => null,
        });
        fit();
        sync();
        setReady(true);
      })
      .catch(() => {
        // Decoration only; the CRM works without it.
      });
    window.addEventListener("resize", fit);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", sync);
      pond?.stop();
    };
  }, []);

  return (
    <div className="pond" data-ready={ready} aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}

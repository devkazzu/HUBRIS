import { useEffect, useRef, type ReactNode } from "react";
import type { Engine, Snapshot } from "../game/engine";
import { SoundButton } from "./Hud";

/** Focus the main action, after a beat so a held key can't trigger it. */
function useMainAction() {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const t = setTimeout(() => ref.current?.focus({ preventScroll: true }), 450);
    return () => clearTimeout(t);
  }, []);
  return ref;
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="inline-block rounded-[3px] bg-ink/60 px-1.5 pb-0.5 font-sans font-semibold">{children}</kbd>;
}

function Controls() {
  return (
    <>
      <p className="controls-keys">
        <Key>Arrows</Key> or <Key>WASD</Key> to steer. <Key>Space</Key> to roll past marble unharmed.
      </p>
      <p className="controls-touch">Drag anywhere to steer. Tap Roll to slip past marble unharmed.</p>
    </>
  );
}

export function Menu({ s, engine }: { s: Snapshot; engine: Engine }) {
  const ref = useMainAction();
  return (
    <main className="pointer-events-none absolute inset-0">
      <h1 className="sr-only">Hubris</h1>
<img
  src="/hubris-logo.png"
  alt="HUBRIS Game Logo"
  className="absolute top-12 left-1/2 -translate-x-1/2 w-36 sm:w-44 h-auto object-contain drop-shadow-2xl"
/>
      <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[rgb(4_32_46/0.85)] to-transparent" />
      <div className="safe absolute right-0 top-0">
        <SoundButton muted={s.muted} onClick={engine.toggleMute} />
      </div>
      <div className="safe rise absolute inset-x-0 bottom-0">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 sm:pb-6 menu-row md:flex-row md:items-end md:justify-between">
          <div className="hud-text max-w-xl">
            <p className="menu-line text-balance text-4xl font-bold leading-[1.05] sm:text-5xl">Fly close to the sun. It pays better.</p>
            <p className="menu-about mt-3 max-w-lg text-pretty text-lg font-medium leading-snug sm:text-xl">
              Heat multiplies your score and melts your wax. Dodge the marble, stay out of the sea, and catch honeycomb to mend your wings.
            </p>
          </div>
          <div className="hud-text flex max-w-sm flex-col gap-3 md:items-end md:text-right">
            <div className="flex items-center gap-4">
              {s.best > 0 && <span className="text-lg font-semibold tabular-nums">Best {s.best.toLocaleString("en-US")}</span>}
              <button ref={ref} className="btn btn-main pointer-events-auto" onClick={engine.play} style={{ textShadow: "none" }}>
                Take flight
              </button>
            </div>
            <div className="text-base font-medium leading-snug">
              <Controls />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="absolute inset-0 grid place-items-center overflow-y-auto bg-[rgb(4_28_42/0.62)] p-6">
      <div className="rise w-full max-w-md text-center">{children}</div>
    </div>
  );
}

export function Paused({ engine }: { engine: Engine }) {
  const ref = useMainAction();
  return (
    <Panel title="Paused">
      <h2 className="text-6xl font-bold leading-none">Paused</h2>
      <div className="mt-5 text-lg font-medium leading-snug">
        <Controls />
      </div>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <button ref={ref} className="btn btn-main" onClick={engine.resume}>
          Resume
        </button>
        <button className="btn btn-quiet" onClick={engine.menu}>
          Quit to title
        </button>
      </div>
    </Panel>
  );
}

export function Fallen({ s, engine }: { s: Snapshot; engine: Engine }) {
  const ref = useMainAction();
  return (
    <Panel title="Flight over">
      <h2 className="text-balance text-3xl font-bold leading-tight sm:text-4xl">{s.cause}</h2>
      <p className="mt-6 text-7xl font-bold leading-none tabular-nums text-gold sm:text-8xl">{s.score.toLocaleString("en-US")}</p>
      <p className="mt-3 text-xl font-semibold tabular-nums">
        {s.newBest ? "Your best flight yet" : `Best ${s.best.toLocaleString("en-US")}`}
      </p>
      <p className="mt-1 text-lg font-medium tabular-nums">
        Fell near {s.leg} on level {s.level}, with {s.coins} {s.coins === 1 ? "coin" : "coins"}.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button ref={ref} className="btn btn-main" onClick={engine.play}>
          Fly again
        </button>
        <button className="btn btn-quiet" onClick={engine.menu}>
          Title screen
        </button>
      </div>
    </Panel>
  );
}

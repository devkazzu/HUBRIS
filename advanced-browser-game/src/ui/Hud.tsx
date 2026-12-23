import type { ReactNode } from "react";
import { HEAT_FROM, type Engine, type Snapshot } from "../game/engine";

const HEAT_AT = ((HEAT_FROM - 1) / 19) * 100;

const Stroke = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export function SoundButton({ muted, onClick }: { muted: boolean; onClick: () => void }) {
  return (
    <button className="icon-btn" onClick={onClick} aria-label={muted ? "Turn sound on" : "Turn sound off"} aria-pressed={muted}>
      <Stroke>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
        {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11" />}
      </Stroke>
    </button>
  );
}

/** Wax left, shown as the feathers still held on the wings. */
function Wings({ wax }: { wax: number }) {
  const per = 8;
  const held = Math.ceil((wax / 100) * per);
  const low = wax < 35;
  const feathers = Array.from({ length: per }, (_, i) => i);
  const side = (flip: number) =>
    feathers.map((i) => {
      // the outermost feather goes first
      const on = i < held;
      const angle = 172 - i * 13.5;
      const len = 19 + i * 3.2;
      return (
        <path
          key={i}
          d={`M0 0C2.8 ${-len * 0.3} 3 ${-len * 0.75} 0 ${-len}C-2.4 ${-len * 0.75} -2 ${-len * 0.3} 0 0Z`}
          transform={`translate(${flip * (4 + i * 2.3)} ${20 - i * 1.5}) rotate(${flip * angle})`}
          fill={on ? (low ? "#ff8a3c" : "#fff6e6") : "rgb(7 40 58 / 0.45)"}
          style={{ transition: "fill .25s" }}
        />
      );
    });
  return (
    <div role="meter" aria-label="Wax" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(wax)}>
      <svg viewBox="-66 0 132 48" className="block w-32 sm:w-40" style={{ filter: "drop-shadow(0 1px 5px rgb(4 24 38 / .5))" }} aria-hidden="true">
        {side(-1)}
        {side(1)}
      </svg>
      <p className={`hud-text mt-0.5 text-center text-base font-semibold ${low ? "text-gold" : ""}`}>
        Wax {Math.ceil(wax)}
      </p>
    </div>
  );
}

function Altitude({ s }: { s: Snapshot }) {
  return (
    <div className="absolute right-4 top-1/2 flex -translate-y-[58%] flex-col items-center gap-2 sm:right-7" aria-hidden="true">
      <svg width="28" height="28" viewBox="-14 -14 28 28" className={s.heat > 0 ? "text-ember" : "text-gold"}>
        <circle r="5.6" fill="currentColor" />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M0-8.6V-12.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" transform={`rotate(${i * 45})`} />
        ))}
      </svg>
      <div className="relative h-[34vh] w-1.5 rounded-full bg-ink/45">
        <div className="absolute inset-x-0 top-0 rounded-full bg-ember" style={{ height: `${100 - HEAT_AT}%` }} />
        <div className="absolute inset-x-0 bottom-0 h-[7%] rounded-full bg-[#58c7dd]" />
        <div className="absolute left-1/2 h-1.5 w-6 rounded-full bg-ivory shadow-[0_0_0_2px_rgb(7_40_58/0.55)]" style={{ bottom: `${s.altitude * 100}%`, transform: "translate(-50%, 50%)" }} />
      </div>
      <svg width="28" height="12" viewBox="0 0 28 12" fill="none" stroke="#58c7dd" strokeWidth="2.6" strokeLinecap="round">
        <path d="M2 7q4-5 8 0t8 0 8 0" />
      </svg>
    </div>
  );
}

export function Hud({ s, engine }: { s: Snapshot; engine: Engine }) {
  const ready = s.roll >= 1;
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-[rgb(5_30_46/0.5)] to-transparent" />
      <div className="safe absolute inset-0">
        <div className="relative flex items-start justify-between gap-3">
          <div className="hud-text min-w-28">
            <p className="text-4xl font-bold leading-none tabular-nums sm:text-6xl" aria-label={`Score ${s.score}`}>
              {s.score.toLocaleString("en-US")}
            </p>
            <div className="mt-2 flex items-center gap-2.5">
              <span className={`text-2xl font-bold leading-none tabular-nums sm:text-3xl ${s.mult > 1 ? "text-gold" : ""}`}>×{s.mult}</span>
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-ink/50 sm:w-24">
                <span className="block h-full origin-left rounded-full bg-gold" style={{ transform: `scaleX(${s.hubris})` }} />
              </span>
            </div>
          </div>

          <div className="hud-text absolute left-1/2 top-1 hidden w-72 -translate-x-1/2 text-center sm:block">
            <LegBar s={s} />
          </div>

          <div className="flex gap-2">
            <SoundButton muted={s.muted} onClick={engine.toggleMute} />
            <button className="icon-btn" onClick={engine.pause} aria-label="Pause">
              <Stroke>
                <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth="3" />
              </Stroke>
            </button>
          </div>
        </div>
        <div className="hud-text mt-4 w-40 sm:hidden">
          <LegBar s={s} />
        </div>
      </div>

      <Altitude s={s} />

      <div className="safe absolute bottom-0 left-0">
        <Wings wax={s.wax} />
      </div>

      <div className="safe absolute bottom-0 right-0">
        <button
          className={`pointer-events-auto relative grid size-20 cursor-pointer touch-none place-items-center overflow-hidden rounded-full text-lg font-bold transition-colors sm:size-[4.5rem] ${ready ? "bg-ivory/90 text-ink" : "bg-ink/50 text-ivory/80"}`}
          onPointerDown={(e) => {
            e.preventDefault();
            engine.barrel();
          }}
          tabIndex={-1}
          aria-label="Barrel roll"
        >
          {!ready && <span className="absolute inset-x-0 bottom-0 bg-ivory/30" style={{ height: `${s.roll * 100}%` }} />}
          <span className="relative">Roll</span>
        </button>
      </div>

      <div aria-live="polite">
        {s.banner && (
          <div key={s.banner.id} className="banner hud-text absolute inset-x-6 top-[20%] text-center sm:top-[15%]">
            <p className="text-xl font-semibold sm:text-2xl">Level {s.banner.level}</p>
            <p className="banner-name text-6xl font-bold leading-none sm:text-8xl">{s.banner.name}</p>
            <p className="mx-auto mt-3 max-w-sm text-balance text-xl font-semibold sm:text-2xl">{s.banner.hint}</p>
          </div>
        )}
      </div>
      {s.callout && (
        <p key={s.callout.id} className="callout hud-text absolute inset-x-0 bottom-[17%] text-center text-2xl font-bold text-gold sm:bottom-[11%] sm:text-3xl">
          {s.callout.text}
        </p>
      )}
    </div>
  );
}

function LegBar({ s }: { s: Snapshot }) {
  return (
    <>
      <div className="flex justify-between text-base font-semibold leading-none">
        <span>
          {s.level}. {s.leg}
        </span>
        <span className="hidden opacity-80 sm:inline">{s.nextLeg}</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-ink/50">
        <div className="h-full origin-left rounded-full bg-ivory" style={{ transform: `scaleX(${s.progress})` }} />
      </div>
    </>
  );
}

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Engine } from "./game/engine";
import { Hud } from "./ui/Hud";
import { Fallen, Menu, Paused } from "./ui/Screens";

function Interface({ engine }: { engine: Engine }) {
  const s = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  return (
    <>
      {(s.phase === "playing" || s.phase === "paused") && <Hud s={s} engine={engine} />}
      {s.phase === "menu" && <Menu s={s} engine={engine} />}
      {s.phase === "paused" && <Paused engine={engine} />}
      {s.phase === "over" && <Fallen s={s} engine={engine} />}
    </>
  );
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let e: Engine;
    try {
      e = new Engine(host.current!);
    } catch (err) {
      console.error(err);
      setFailed(true);
      return;
    }
    setEngine(e);
    return () => {
      e.destroy();
      setEngine(null);
    };
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0b3a4e]">
      <div ref={host} className="absolute inset-0" />
      {engine && <Interface engine={engine} />}
      {failed && (
        <div className="absolute inset-0 grid place-items-center p-8 text-center text-xl font-medium">
          <p className="max-w-md">
            Hubris needs WebGL 2, and this browser could not start it. Turn on hardware acceleration or try another browser.
          </p>
        </div>
      )}
    </div>
  );
}

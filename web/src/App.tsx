import { Suspense, lazy, useEffect, useState } from "react";
import { LandingPage } from "./components/LandingPage";
import { KestrelLogo } from "./components/KestrelLogo";

const TerminalView = lazy(() =>
  import("./components/TerminalView").then((m) => ({ default: m.TerminalView }))
);

type AppView = "landing" | "terminal";

export default function App() {
  const [view, setView] = useState<AppView>(() =>
    window.location.hash === "#terminal" ? "terminal" : "landing"
  );
  const [selectedMarket, setSelectedMarket] = useState("GNOT-kUSD");

  useEffect(() => {
    const onHashChange = () => {
      setView(window.location.hash === "#terminal" ? "terminal" : "landing");
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const launchTerminal = (marketId?: string) => {
    if (marketId) setSelectedMarket(marketId);
    window.location.hash = "terminal";
    setView("terminal");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goHome = () => {
    window.history.pushState(null, "", window.location.pathname);
    setView("landing");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (view === "terminal") {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#08080a] text-white">
            <KestrelLogo size={40} variant="dark" />
            <div className="font-mono-num text-xs text-[#8e8e96]">Loading Kestrel CLOB Workstation...</div>
          </div>
        }
      >
        <TerminalView initialMarketId={selectedMarket} onBackHome={goHome} />
      </Suspense>
    );
  }

  return <LandingPage onLaunchTerminal={launchTerminal} />;
}

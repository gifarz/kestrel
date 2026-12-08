import { useEffect, useState } from "react";
import { LandingPage } from "./components/LandingPage";
import { TerminalView } from "./components/TerminalView";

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
    return <TerminalView initialMarketId={selectedMarket} onBackHome={goHome} />;
  }

  return <LandingPage onLaunchTerminal={launchTerminal} />;
}

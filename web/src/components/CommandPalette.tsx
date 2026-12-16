import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  ExternalLink,
  HelpCircle,
  Landmark,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { fmtScaled, type ConnectionMode, type LiveNetwork, type MarketInfo } from "../lib/types";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  markets: MarketInfo[];
  mode: ConnectionMode;
  network?: LiveNetwork;
  liveFlow: boolean;
  namespace: string;
  dexSubpath?: string;
  chainId?: string;
  explorerBase?: string;
  onSelectMarket: (id: string) => void;
  onSwitchSandbox: () => void;
  onSwitchMainnet: () => void;
  onSwitchTestnet: () => void;
  onToggleLiveFlow: () => void;
  onOpenVault: () => void;
  onOpenProof: () => void;
  onOpenGuide: () => void;
  onOpenAiCopilot: () => void;
}

interface CmdItem {
  id: string;
  label: string;
  hint: string;
  group: string;
  icon: typeof Search;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  markets,
  mode,
  network = "testnet",
  liveFlow,
  namespace,
  dexSubpath = "dex",
  chainId = "onyx-1",
  explorerBase = "https://onyx.testnets.gno.land",
  onSelectMarket,
  onSwitchSandbox,
  onSwitchMainnet,
  onSwitchTestnet,
  onToggleLiveFlow,
  onOpenVault,
  onOpenProof,
  onOpenGuide,
  onOpenAiCopilot,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const items = useMemo<CmdItem[]>(() => {
    const mktItems: CmdItem[] = markets.map((m) => ({
      id: `mkt-${m.id}`,
      label: `Switch to ${m.id} SPOT`,
      hint: `$${fmtScaled(m.lastPrice || m.midPrice, m.id === "kBTC-kUSD" ? 2 : 4)}`,
      group: "Markets",
      icon: TrendingUp,
      action: () => onSelectMarket(m.id),
    }));

    const actions: CmdItem[] = [
      {
        id: "ai-copilot",
        label: "Open AI Market-Maker Copilot (MCP)",
        hint: "Suggest & deploy 1-TX Grid",
        group: "Tools",
        icon: Bot,
        action: onOpenAiCopilot,
      },
      {
        id: "proof",
        label: "Verify On-Chain Solvency & gnoweb SVG",
        hint: `Live ${chainId} proof + gnokey CLI`,
        group: "Tools",
        icon: ShieldCheck,
        action: onOpenProof,
      },
      {
        id: "vault",
        label: mode === "live" && chainId === "gnoland-1" ? "Open Escrow Vault" : "Open Escrow Vault & Faucet",
        hint:
          mode === "live" && chainId === "gnoland-1"
            ? "Deposit & Withdraw GNOT / kUSD / kBTC"
            : "Deposit, Withdraw, Mint kUSD / kBTC",
        group: "Tools",
        icon: Landmark,
        action: onOpenVault,
      },
      {
        id: "mode-sandbox",
        label: mode === "sim" ? "Already in Instant Sandbox Mode" : "Switch to Instant Sandbox (No Wallet)",
        hint: "Funded local CLOB engine",
        group: "Execution Mode",
        icon: Sparkles,
        action: onSwitchSandbox,
      },
      {
        id: "mode-mainnet",
        label: mode === "live" && network === "mainnet" ? "Already on Gno.land Mainnet (gnoland-1)" : "Switch to Gno.land Mainnet (gnoland-1)",
        hint: "rpc.gno.land + Adena",
        group: "Execution Mode",
        icon: Radio,
        action: onSwitchMainnet,
      },
      {
        id: "mode-testnet",
        label: mode === "live" && network === "testnet" ? "Already on onyx-1 Testnet" : "Switch to onyx-1 Testnet",
        hint: "rpc.onyx.testnets.gno.land + Adena",
        group: "Execution Mode",
        icon: Radio,
        action: onSwitchTestnet,
      },
      {
        id: "live-flow",
        label: liveFlow ? "Pause Sandbox Autonomous Market Flow" : "Start Sandbox Autonomous Market Flow",
        hint: "Watch bots fill your resting grid",
        group: "Execution Mode",
        icon: Activity,
        action: onToggleLiveFlow,
      },
      {
        id: "guide",
        label: "Open 4-Step Quick-Start Trading Guide",
        hint: "Walkthrough",
        group: "Help",
        icon: HelpCircle,
        action: onOpenGuide,
      },
      {
        id: "gnoweb",
        label: "Inspect Live DEX Realm on gnoweb",
        hint: explorerBase.replace(/^https?:\/\//, ""),
        group: "Help",
        icon: ExternalLink,
        action: () => window.open(`${explorerBase}/r/${namespace}/${dexSubpath}`, "_blank", "noreferrer"),
      },
    ];

    const all = [...mktItems, ...actions];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q) || i.group.toLowerCase().includes(q));
  }, [markets, mode, network, liveFlow, namespace, dexSubpath, chainId, explorerBase, query, onSelectMarket, onSwitchSandbox, onSwitchMainnet, onSwitchTestnet, onToggleLiveFlow, onOpenVault, onOpenProof, onOpenGuide, onOpenAiCopilot]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter" && items[selectedIdx]) {
        e.preventDefault();
        items[selectedIdx].action();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, items, selectedIdx, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kestrel Command Palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-20"
    >
      <div className="pro-shell animate-pro-rise w-full max-w-lg overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <Search className="h-4 w-4 text-[#787880]" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or search markets (e.g. kBTC, AI Grid, Proof)..."
            className="w-full bg-transparent text-xs text-white placeholder-[#64646c] outline-none"
          />
          <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono-num text-[10px] text-[#8e8e96]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#71717a]">No matching commands</div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                    active ? "bg-white/[0.1] text-white" : "text-[#d4d4d8] hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 text-[#a1a1aa]" />
                    <span className="font-medium">{item.label}</span>
                  </div>
                  <span className="font-mono-num text-[10px] text-[#787880]">{item.hint}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

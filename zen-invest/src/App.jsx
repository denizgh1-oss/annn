import { useState, useEffect, useContext, createContext, useCallback, useRef } from "react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Line, ComposedChart,
} from "recharts";
import {
  TrendingUp, TrendingDown, Shield, Zap, Globe, Bell,
  Settings, ChevronRight, Activity, ArrowUpRight, ArrowDownRight,
  Layers, RefreshCw, Brain, Sparkles, Wifi, WifiOff, Plus,
  Pencil, Trash2, X, Clock, Check, Key,
  Download, Upload, Info, Repeat2,
} from "lucide-react";

// ═══════════════════════════════════════════════════════════════════
// § 0. STORAGE — real localStorage for browser deployment
// ═══════════════════════════════════════════════════════════════════

const STORAGE_KEY   = "fz_portfolio_v4";
const API_KEY_STORE = "fz_finnhub_key";

const Store = {
  get: (k)    => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ═══════════════════════════════════════════════════════════════════
// § 1. CONFIG
// ═══════════════════════════════════════════════════════════════════

const ASSET_COLORS  = ["#10b981","#34d399","#f59e0b","#8b5cf6","#06b6d4","#f43f5e","#a78bfa","#fb923c"];
const FALLBACK_RATE = 32.5;

const DEFAULT_PORTFOLIO = [
  { id:"voo",   ticker:"VOO",   name:"Vanguard S&P 500",   type:"ETF",    isTL:false, weight:30, color:"#10b981", coingeckoId:null,       lots:5,   avgCost:490.00, dividendPct:1.35, keywords:["S&P 500","vanguard","ETF","Fed","equity","index"] },
  { id:"qqqm",  ticker:"QQQM",  name:"Invesco NASDAQ-100", type:"ETF",    isTL:false, weight:20, color:"#34d399", coingeckoId:null,       lots:12,  avgCost:185.50, dividendPct:0.60, keywords:["NASDAQ","technology","Apple","AI","semiconductor"] },
  { id:"btc",   ticker:"BTC",   name:"Bitcoin",            type:"Crypto", isTL:false, weight:20, color:"#f59e0b", coingeckoId:"bitcoin",  lots:0.5, avgCost:58000,  dividendPct:0,    keywords:["bitcoin","BTC","crypto","halving","ETF"] },
  { id:"eth",   ticker:"ETH",   name:"Ethereum",           type:"Crypto", isTL:false, weight:15, color:"#8b5cf6", coingeckoId:"ethereum", lots:3,   avgCost:3200,   dividendPct:0,    keywords:["ethereum","ETH","DeFi","staking","Layer 2"] },
  { id:"kchol", ticker:"KCHOL", name:"Koç Holding",        type:"Stock",  isTL:true,  weight:15, color:"#06b6d4", coingeckoId:null,       lots:50,  avgCost:130.0,  dividendPct:2.80, keywords:["Koç","KCHOL","Turkey","BIST","EM","lira"] },
];

const STOCK_BASES = { VOO:512.34, QQQM:198.77, KCHOL:142.6 };

// ═══════════════════════════════════════════════════════════════════
// § 2. NEWS
// ═══════════════════════════════════════════════════════════════════

const RAW_NEWS = [
  { id:1, source:"BlackRock", badge:"Makro",     title:"Fed Faiz Kararı: Teknoloji Etkisi",   body:"FOMC sonrası faizlerin sabit kalması NASDAQ'ta baskıyı hafifletti.",   tags:["Fed","NASDAQ","technology","QQQM","equity"],  severity:"neutral",  time:"2s" },
  { id:2, source:"Schwab",    badge:"Strateji",  title:"BTC ETF Girişleri %38 Geriledi",      body:"BlackRock IBIT ve Fidelity FBTC'deki kurumsal alımlar yavaşladı.",    tags:["bitcoin","BTC","ETF","institutional"],        severity:"warning",  time:"1s" },
  { id:3, source:"Goldman",   badge:"EM Görünüm",title:"Türk Varlıkları Rallisi",             body:"BIST 100 ve Koç Holding'de yabancı yatırımcı ilgisi arttı.",          tags:["Turkey","BIST","Koç","KCHOL","EM"],           severity:"positive", time:"3s" },
  { id:4, source:"JPMorgan",  badge:"Kripto",    title:"Ethereum Staking %27'yi Aştı",        body:"Layer 2 işlem hacmi DeFi için olumlu sinyal veriyor.",                 tags:["ethereum","ETH","staking","DeFi","Layer 2"],  severity:"positive", time:"5s" },
  { id:5, source:"Vanguard",  badge:"Pasif",     title:"S&P 500 ETF'lerde Rekor Giriş",      body:"Bu çeyrekte 48 milyar dolar net giriş gerçekleşti.",                  tags:["S&P 500","vanguard","ETF","VOO","equity"],    severity:"positive", time:"6s" },
  { id:6, source:"Ark Invest",badge:"Teknoloji", title:"Apple Zayıf Rehberlik: NASDAQ Baskı", body:"Apple'ın çin satışları QQQM'i olumsuz etkileyebilir.",                tags:["Apple","NASDAQ","QQQM","technology","FAANG"], severity:"warning",  time:"8s" },
];

const scoreNews = (news, portfolio) => {
  const kws = portfolio.flatMap(a => a.keywords);
  const tickers = portfolio.map(a => a.ticker.toLowerCase());
  let score = 0; const matched = [];
  news.tags.forEach(t => {
    const tl = t.toLowerCase();
    if (tickers.includes(tl)) { score += 40; matched.push(t); }
    else if (kws.some(k => k.toLowerCase().includes(tl) || tl.includes(k.toLowerCase()))) { score += 15; matched.push(t); }
  });
  const auth = { BlackRock:8, Goldman:7, JPMorgan:7, Schwab:6, Vanguard:6, "Ark Invest":5 };
  score += auth[news.source] || 0;
  if (news.severity === "warning") score += 8;
  return { score: Math.min(score, 100), matched: [...new Set(matched)].slice(0, 3) };
};

// ═══════════════════════════════════════════════════════════════════
// § 3. API HELPERS
// ═══════════════════════════════════════════════════════════════════

const fetchUsdTry = async () => {
  try {
    const r = await fetch("https://api.exchangerate-api.com/v4/latest/USD", { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error();
    const d = await r.json();
    return d.rates?.TRY || FALLBACK_RATE;
  } catch {
    try {
      const r2 = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(5000) });
      const d2 = await r2.json();
      return d2.rates?.TRY || FALLBACK_RATE;
    } catch { return FALLBACK_RATE; }
  }
};

// ⚠️ Finnhub: browser-side CORS destekli. Ücretsiz key: finnhub.io
// GET https://finnhub.io/api/v1/quote?symbol={TICKER}&token={KEY}
const finnhubFetch = async (ticker, key) => {
  if (!key) throw new Error("no key");
  const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${ticker}&token=${key}`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = await r.json();
  if (!d.c || d.c === 0) throw new Error("empty");
  return { price: d.c, changePct: +(d.dp || 0).toFixed(2), changeAbs: +(d.d || 0).toFixed(2) };
};

const coingeckoFetch = async (ids) => {
  const r = await fetch(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`,
    { signal: AbortSignal.timeout(6000) }
  );
  if (!r.ok) throw new Error("cg");
  return r.json();
};

const mockQuote = (base) => {
  const chg = (Math.random() - 0.46) * 0.025;
  return { price: +(base * (1 + chg)).toFixed(2), changePct: +(chg * 100).toFixed(2), changeAbs: +(base * chg).toFixed(2) };
};

const buildChartData = (finalVal, spxStart) => {
  const months = ["Ağu","Eyl","Eki","Kas","Ara","Oca","Şub","Mar"];
  let pf = finalVal * 0.79, spx = spxStart || finalVal * 0.78;
  return months.map(m => {
    pf  *= (1 + (Math.random() - 0.38) * 0.055);
    spx *= (1 + (Math.random() - 0.42) * 0.04);
    return { month: m, portfolio: Math.round(pf), benchmark: Math.round(spx) };
  });
};

const exportPortfolio = (portfolio, usdTry) => {
  const payload = {
    exportedAt: new Date().toISOString(),
    usdTryRate: usdTry,
    currency: "USD (normalized)",
    assets: portfolio.map(a => ({
      ticker: a.ticker, name: a.name, type: a.type, isTL: a.isTL,
      weight: a.weight, lots: a.lots, avgCostUSD: a.avgCostUSD ?? a.avgCost,
      dividendPct: a.dividendPct, currentPriceUSD: a.currentPrice,
      marketValueUSD: a.marketValue, pnlUSD: a.pnl, pnlPct: a.pnlPct,
      coingeckoId: a.coingeckoId, keywords: a.keywords,
    })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href = url; a.download = `financial-zen-${new Date().toISOString().slice(0, 10)}.json`;
  a.click(); URL.revokeObjectURL(url);
};

// ═══════════════════════════════════════════════════════════════════
// § 4. CONTEXT
// ═══════════════════════════════════════════════════════════════════

const PortfolioCtx = createContext(null);

const PortfolioProvider = ({ children }) => {
  const [portfolio,    setPortfolio]    = useState(() => Store.get(STORAGE_KEY)?.portfolio || DEFAULT_PORTFOLIO);
  const [prices,       setPrices]       = useState({});
  const [chartData,    setChartData]    = useState([]);
  const [usdTry,       setUsdTry]       = useState(FALLBACK_RATE);
  const [dataStatus,   setDataStatus]   = useState("loading");
  const [lastUpdated,  setLastUpdated]  = useState(null);
  const [aiCommentary, setAiCommentary] = useState({ lines: [], loading: true });
  const [finnhubKey,   setFinnhubKey]   = useState(() => Store.get(API_KEY_STORE) || "");
  const timerRef = useRef(null);

  // Persist on change
  useEffect(() => { Store.set(STORAGE_KEY, { portfolio, savedAt: Date.now() }); }, [portfolio]);

  const saveApiKey = useCallback(async (k) => { setFinnhubKey(k); Store.set(API_KEY_STORE, k); }, []);

  const refreshPrices = useCallback(async () => {
    setDataStatus("loading");
    const rate = await fetchUsdTry();
    setUsdTry(rate);

    const next = {};
    let anyLive = false;

    const cgIds = portfolio.filter(a => a.coingeckoId).map(a => a.coingeckoId).join(",");
    if (cgIds) {
      try {
        const d = await coingeckoFetch(cgIds);
        portfolio.filter(a => a.coingeckoId).forEach(a => {
          const raw = d[a.coingeckoId];
          if (raw) { next[a.ticker] = { price: raw.usd, changePct: +(raw.usd_24h_change || 0).toFixed(2), changeAbs: +(raw.usd * (raw.usd_24h_change || 0) / 100).toFixed(2) }; anyLive = true; }
        });
      } catch {}
    }

    await Promise.all(portfolio.filter(a => !a.coingeckoId).map(async a => {
      const base = STOCK_BASES[a.ticker] || a.avgCost || 100;
      if (finnhubKey) {
        try { next[a.ticker] = await finnhubFetch(a.ticker, finnhubKey); anyLive = true; return; } catch {}
      }
      next[a.ticker] = mockQuote(base);
    }));

    setPrices(p => ({ ...p, ...next }));
    setDataStatus(anyLive ? "live" : "mock");
    setLastUpdated(new Date());
  }, [portfolio, finnhubKey]);

  const genCommentary = useCallback(async () => {
    setAiCommentary({ lines: [], loading: true });
    try {
      const summary = portfolio.map(a => {
        const p = prices[a.ticker];
        return `${a.ticker}(${a.type}${a.isTL ? ",TL" : ""},${a.weight}%${p ? `,${p.changePct > 0 ? "+" : ""}${p.changePct}%` : ""})`;
      }).join(", ");
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000,
          messages: [{ role: "user", content: `Sen kıdemli bir portföy analistinin AI asistanısın. Aşağıdaki portföyü analiz et, Türkçe 3 kısa (max 18 kelime) özlü yorum yaz. USD/TRY: ${usdTry.toFixed(1)}. Sadece JSON string array döndür. Portföy: ${summary}` }]
        })
      });
      const d = await res.json();
      const txt = d.content?.map(b => b.text || "").join("").replace(/```json|```/g, "").trim();
      const lines = JSON.parse(txt);
      setAiCommentary({ lines: Array.isArray(lines) ? lines : [txt], loading: false });
    } catch {
      setAiCommentary({ lines: [
        `USD/TRY ${usdTry.toFixed(1)} — KCHOL kur riskini yakından izle.`,
        "Teknoloji ağırlığın yüksek; Fed açıklamaları volatiliteyi artırabilir.",
        "BTC konsolidasyon bölgesinde — spot ETF girişlerini takip et.",
      ], loading: false });
    }
  }, [portfolio, prices, usdTry]);

  useEffect(() => {
    refreshPrices();
    timerRef.current = setInterval(refreshPrices, 30000);
    return () => clearInterval(timerRef.current);
  }, [refreshPrices]);

  useEffect(() => {
    if (Object.keys(prices).length >= 2 && aiCommentary.loading) genCommentary();
  }, [prices, aiCommentary.loading, genCommentary]);

  const enriched = portfolio.map(a => {
    const p = prices[a.ticker];
    const rawPrice = p?.price || a.avgCost;
    const priceUSD = a.isTL ? rawPrice / usdTry : rawPrice;
    const costUSD  = a.isTL ? a.avgCost / usdTry : a.avgCost;
    const marketValue = priceUSD * a.lots;
    const pnl  = (priceUSD - costUSD) * a.lots;
    const pnlPct = ((priceUSD - costUSD) / costUSD) * 100;
    const annualDiv = marketValue * (a.dividendPct || 0) / 100;
    return { ...a, ...(p || {}), currentPrice: priceUSD, avgCostUSD: costUSD, marketValue, pnl, pnlPct, annualDiv, loading: !p };
  });

  const totalValue = enriched.reduce((s, a) => s + a.marketValue, 0);
  const totalPnl   = enriched.reduce((s, a) => s + a.pnl, 0);
  const totalDiv   = enriched.reduce((s, a) => s + a.annualDiv, 0);
  const wChange    = enriched.reduce((s, a) => s + (a.changePct || 0) * a.weight / 100, 0);

  useEffect(() => {
    if (totalValue > 0) setChartData(buildChartData(totalValue, totalValue * 0.78));
  }, [Math.round(totalValue / 1000)]);

  const addAsset = useCallback((a) => {
    setPortfolio(prev => {
      const exists = prev.find(x => x.ticker === a.ticker.toUpperCase());
      if (exists) return prev.map(x => x.ticker === a.ticker.toUpperCase() ? { ...x, ...a } : x);
      const used  = prev.map(x => x.color);
      const color = a.color || ASSET_COLORS.find(c => !used.includes(c)) || "#6b7280";
      return [...prev, { id: a.ticker.toLowerCase() + Date.now(), ...a, ticker: a.ticker.toUpperCase(), color }];
    });
  }, []);

  const updateAsset = useCallback((id, u) => setPortfolio(p => p.map(a => a.id === id ? { ...a, ...u } : a)), []);
  const removeAsset = useCallback((id)    => setPortfolio(p => p.filter(a => a.id !== id)), []);
  const rankedNews  = RAW_NEWS.map(n => ({ ...n, ...scoreNews(n, portfolio) })).sort((a, b) => b.score - a.score);

  return (
    <PortfolioCtx.Provider value={{
      portfolio: enriched, rawPortfolio: portfolio,
      chartData, usdTry, dataStatus, lastUpdated,
      aiCommentary, rankedNews,
      refreshPrices, genCommentary,
      addAsset, updateAsset, removeAsset,
      totalValue, totalPnl, totalDiv, wChange,
      finnhubKey, saveApiKey,
      exportData: () => exportPortfolio(enriched, usdTry),
    }}>
      {children}
    </PortfolioCtx.Provider>
  );
};

const usePortfolio = () => useContext(PortfolioCtx);

// ═══════════════════════════════════════════════════════════════════
// § 5. ATOMS
// ═══════════════════════════════════════════════════════════════════

const Glass = ({ children, className = "", style = {} }) => (
  <div className={`rounded-2xl border border-white/[0.06] ${className}`}
    style={{ background: "rgba(255,255,255,0.025)", backdropFilter: "blur(24px)", WebkitBackdropFilter: "blur(24px)", ...style }}>
    {children}
  </div>
);

const Pill = ({ children, color = "#10b981" }) => (
  <span className="text-[9px] font-bold tracking-widest uppercase px-1.5 py-0.5 rounded-full"
    style={{ background: `${color}22`, color }}>{children}</span>
);

const Sk = ({ className = "" }) => <div className={`rounded animate-pulse bg-white/[0.06] ${className}`} />;

const typeColor = { ETF: "#10b981", Crypto: "#f59e0b", Stock: "#06b6d4", Bond: "#a78bfa", Commodity: "#fb923c" };
const fmt$ = (v, d = 2) => v >= 10000 ? `$${(v / 1000).toFixed(1)}K` : `$${v.toLocaleString("en-US", { maximumFractionDigits: d })}`;

// ═══════════════════════════════════════════════════════════════════
// § 6. CHART TOOLTIP
// ═══════════════════════════════════════════════════════════════════

const ChartTip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  const pf  = payload.find(p => p.dataKey === "portfolio");
  const spx = payload.find(p => p.dataKey === "benchmark");
  return (
    <div className="rounded-xl border border-white/10 px-3.5 py-2.5 space-y-1"
      style={{ background: "rgba(2,6,23,0.96)", backdropFilter: "blur(12px)" }}>
      <p className="text-[9px] text-white/30 uppercase tracking-widest mb-1">{label}</p>
      {pf  && <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-400" /><span className="text-[11px] text-white/55">Portföy</span><span className="text-[11px] font-bold text-emerald-400 ml-auto">{fmt$(pf.value, 0)}</span></div>}
      {spx && <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-blue-400" /><span className="text-[11px] text-white/55">S&P 500</span><span className="text-[11px] font-bold text-blue-400 ml-auto">{fmt$(spx.value, 0)}</span></div>}
      {pf && spx && (
        <div className="border-t border-white/[0.06] pt-1 mt-1">
          <span className="text-[9px] text-white/28">Alpha: </span>
          <span className={`text-[9px] font-bold ${pf.value > spx.value ? "text-emerald-400" : "text-rose-400"}`}>
            {pf.value > spx.value ? "+" : ""}{fmt$(pf.value - spx.value, 0)}
          </span>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// § 7. DETAIL PANEL
// ═══════════════════════════════════════════════════════════════════

const DetailPanel = ({ asset, onClose, usdTry }) => {
  const up    = (asset.changePct || 0) >= 0;
  const pnlUp = asset.pnlPct >= 0;

  const mini = Array.from({ length: 12 }, (_, i) => {
    const t = i / 11, n = (Math.random() - 0.45) * 0.08, tr = (asset.pnlPct / 100) * t;
    return { i, v: +(asset.avgCostUSD * (1 + tr + n)).toFixed(2) };
  });

  const trades = [
    { date: "2024-11-03", type: "BUY", qty: +(asset.lots * 0.4).toFixed(3), price: +(asset.avgCostUSD * 0.97).toFixed(2) },
    { date: "2025-01-15", type: "BUY", qty: +(asset.lots * 0.6).toFixed(3), price: +(asset.avgCostUSD * 1.01).toFixed(2) },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(2,6,23,0.88)", backdropFilter: "blur(10px)" }}
      onClick={onClose}>
      <Glass className="w-full max-w-md relative" style={{ maxHeight: "92vh", overflowY: "auto", scrollbarWidth: "none" }}
        onClick={e => e.stopPropagation()}>
        <div className="h-0.5 w-full rounded-t-2xl" style={{ background: `linear-gradient(90deg,${asset.color},transparent)` }} />

        <div className="flex items-start justify-between p-5 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: `${asset.color}18`, border: `1px solid ${asset.color}35` }}>
              <span className="text-sm font-bold" style={{ color: asset.color }}>{asset.ticker.slice(0, 2)}</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">{asset.ticker}</h3>
                <Pill color={typeColor[asset.type] || "#6b7280"}>{asset.type}</Pill>
                {asset.isTL && <Pill color="#f59e0b">₺→$</Pill>}
              </div>
              <p className="text-[11px] text-white/40">{asset.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg border border-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all">
            <X size={13} />
          </button>
        </div>

        {asset.isTL && (
          <div className="mx-5 mb-3 rounded-lg px-3 py-2 flex items-center gap-2"
            style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)" }}>
            <Repeat2 size={11} className="text-amber-400 flex-shrink-0" />
            <p className="text-[10px] text-amber-400/80">BIST varlığı — 1 USD = ₺{usdTry.toFixed(2)} ile normalize edildi</p>
          </div>
        )}

        <div className="px-5 pb-3">
          <p className="text-[9px] text-white/28 uppercase tracking-widest mb-0.5">Güncel Fiyat (USD)</p>
          <div className="flex items-end gap-2">
            {asset.loading ? <Sk className="h-8 w-32" /> :
              <p className="text-2xl font-bold text-white tabular-nums">{fmt$(asset.currentPrice)}</p>}
            <div className={`flex items-center gap-0.5 text-sm font-semibold mb-0.5 ${up ? "text-emerald-400" : "text-rose-400"}`}>
              {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
              {up ? "+" : ""}{(asset.changePct || 0).toFixed(2)}%
            </div>
          </div>
        </div>

        <div className="px-5 pb-3">
          <ResponsiveContainer width="100%" height={56}>
            <AreaChart data={mini} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={asset.color} stopOpacity={0.35} /><stop offset="100%" stopColor={asset.color} stopOpacity={0} /></linearGradient></defs>
              <Area type="monotone" dataKey="v" stroke={asset.color} strokeWidth={1.5} fill="url(#dg)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="grid grid-cols-2 gap-2 px-5 pb-4">
          {[
            { l: "Ağırlık",        v: `${asset.weight}%`,                            c: "text-white/80" },
            { l: "Lot",            v: `${asset.lots}`,                               c: "text-white/80" },
            { l: "Ort. Maliyet $", v: fmt$(asset.avgCostUSD),                        c: "text-white/80" },
            { l: "Piyasa Değeri",  v: fmt$(asset.marketValue, 0),                    c: "text-white/80" },
            { l: "Açık P&L",       v: `${pnlUp ? "+" : ""}${fmt$(asset.pnl, 0)}`,   c: pnlUp ? "text-emerald-400" : "text-rose-400" },
            { l: "Getiri %",       v: `${pnlUp ? "+" : ""}${asset.pnlPct.toFixed(2)}%`, c: pnlUp ? "text-emerald-400" : "text-rose-400" },
          ].map(s => (
            <div key={s.l} className="rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
              <p className="text-[9px] text-white/28 uppercase tracking-widest mb-1">{s.l}</p>
              <p className={`text-sm font-bold ${s.c}`}>{s.v}</p>
            </div>
          ))}
        </div>

        {(asset.dividendPct || 0) > 0 && (
          <div className="mx-5 mb-4 rounded-xl p-3.5" style={{ background: "rgba(16,185,129,0.07)", border: "1px solid rgba(16,185,129,0.18)" }}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[9px] text-emerald-400/70 uppercase tracking-widest mb-0.5">Tahmini Temettü Geliri</p>
                <p className="text-lg font-bold text-emerald-400">{fmt$(asset.annualDiv, 0)}<span className="text-[10px] font-normal text-emerald-400/60 ml-1">/ yıl</span></p>
              </div>
              <div className="text-right">
                <p className="text-[9px] text-white/30 mb-0.5">Temettü Verimi</p>
                <p className="text-sm font-bold text-white/70">{asset.dividendPct.toFixed(2)}%</p>
              </div>
            </div>
            <div className="mt-2 pt-2 border-t border-emerald-500/15 flex gap-4">
              <div><p className="text-[9px] text-white/25">Aylık</p><p className="text-xs font-semibold text-white/60">{fmt$(asset.annualDiv / 12, 0)}</p></div>
              <div><p className="text-[9px] text-white/25">Günlük</p><p className="text-xs font-semibold text-white/60">{fmt$(asset.annualDiv / 365, 2)}</p></div>
            </div>
          </div>
        )}

        <div className="px-5 pb-5">
          <div className="flex items-center gap-2 mb-2"><Clock size={11} className="text-white/25" /><span className="text-[9px] text-white/25 uppercase tracking-widest">İşlem Geçmişi</span></div>
          <div className="space-y-1.5">
            {trades.map((t, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: "rgba(255,255,255,0.03)" }}>
                <div className="flex items-center gap-2">
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${t.type === "BUY" ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"}`}>{t.type}</span>
                  <span className="text-[10px] text-white/40">{t.date}</span>
                </div>
                <div>
                  <span className="text-[10px] text-white/65">{t.qty} lot</span>
                  <span className="text-[10px] text-white/30 ml-2">@ {fmt$(t.price)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Glass>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// § 8. PORTFOLIO MODAL
// ═══════════════════════════════════════════════════════════════════

const PortfolioModal = ({ editAsset, onClose }) => {
  const { addAsset, updateAsset, removeAsset, finnhubKey, saveApiKey, exportData } = usePortfolio();
  const [tab,   setTab]   = useState("asset");
  const isEdit            = !!editAsset;
  const [form,  setForm]  = useState(isEdit ? {
    ticker: editAsset.ticker, name: editAsset.name, type: editAsset.type,
    isTL: editAsset.isTL || false, weight: editAsset.weight, lots: editAsset.lots,
    avgCost: editAsset.avgCostUSD || editAsset.avgCost, dividendPct: editAsset.dividendPct || 0,
    coingeckoId: editAsset.coingeckoId || "", color: editAsset.color,
  } : { ticker: "", name: "", type: "ETF", isTL: false, weight: 10, lots: 1, avgCost: 100, dividendPct: 0, coingeckoId: "", color: "#10b981" });

  const [apiKey,   setApiKey]   = useState(finnhubKey);
  const [keySaved, setKeySaved] = useState(false);
  const [delConf,  setDelConf]  = useState(false);

  const upd = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const handleSave = () => {
    if (!form.ticker || !form.name) return;
    const p = { ...form, ticker: form.ticker.toUpperCase(), weight: +form.weight, lots: +form.lots, avgCost: +form.avgCost, dividendPct: +form.dividendPct, coingeckoId: form.coingeckoId || null };
    isEdit ? updateAsset(editAsset.id, p) : addAsset(p);
    onClose();
  };
  const handleKey = () => { saveApiKey(apiKey); setKeySaved(true); setTimeout(() => setKeySaved(false), 2000); };

  const inp = "w-full bg-white/[0.05] border border-white/[0.09] rounded-lg px-3 py-2 text-sm text-white/90 focus:outline-none focus:border-emerald-500/40 transition-colors placeholder-white/20";
  const F   = ({ label, children }) => <div><label className="block text-[9px] text-white/35 uppercase tracking-widest mb-1">{label}</label>{children}</div>;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(2,6,23,0.9)", backdropFilter: "blur(12px)" }}
      onClick={onClose}>
      <Glass className="w-full max-w-sm" style={{ maxHeight: "92vh", overflowY: "auto", scrollbarWidth: "none" }}
        onClick={e => e.stopPropagation()}>
        <div className="h-0.5 rounded-t-2xl" style={{ background: "linear-gradient(90deg,#10b981,#06b6d4,transparent)" }} />

        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white">{isEdit ? "Varlığı Düzenle" : "Portföy Yöneticisi"}</h3>
            <p className="text-[10px] text-white/30">{isEdit ? editAsset.name : "Varlık · API · Yedek"}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg border border-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all"><X size={13} /></button>
        </div>

        {!isEdit && (
          <div className="flex gap-1 px-5 pb-3">
            {[["asset","Varlık"],["api","API"],["backup","Yedek"]].map(([v, l]) => (
              <button key={v} onClick={() => setTab(v)} className="text-[10px] px-3 py-1.5 rounded-lg transition-all"
                style={tab === v ? { background: "#10b98118", color: "#10b981", border: "1px solid #10b98135" } : { background: "transparent", color: "rgba(255,255,255,0.28)", border: "1px solid rgba(255,255,255,0.07)" }}>
                {l}
              </button>
            ))}
          </div>
        )}

        <div className="px-5 pb-5 space-y-3">

          {tab === "asset" && <>
            <div className="grid grid-cols-2 gap-3">
              <F label="Ticker"><input className={inp} value={form.ticker} onChange={e => upd("ticker", e.target.value.toUpperCase())} placeholder="AAPL" maxLength={8} /></F>
              <F label="Tür">
                <select className={inp + " cursor-pointer"} value={form.type} onChange={e => upd("type", e.target.value)}>
                  {["ETF","Stock","Crypto","Bond","Commodity"].map(t => <option key={t} value={t} style={{ background: "#0f172a" }}>{t}</option>)}
                </select>
              </F>
            </div>
            <F label="İsim"><input className={inp} value={form.name} onChange={e => upd("name", e.target.value)} placeholder="Varlık tam adı" /></F>

            <div className="flex items-center justify-between rounded-xl px-3.5 py-2.5"
              style={{ background: "rgba(245,158,11,0.07)", border: "1px solid rgba(245,158,11,0.18)" }}>
              <div className="flex items-center gap-2">
                <Repeat2 size={13} className="text-amber-400" />
                <div>
                  <p className="text-[11px] text-white/70 font-semibold">BIST / TL Varlığı</p>
                  <p className="text-[9px] text-white/30">Fiyat USD'ye otomatik normalize edilir</p>
                </div>
              </div>
              <button onClick={() => upd("isTL", !form.isTL)}
                className="w-10 h-5 rounded-full transition-all relative"
                style={{ background: form.isTL ? "#f59e0b" : "rgba(255,255,255,0.1)" }}>
                <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all" style={{ left: form.isTL ? "22px" : "2px" }} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <F label="Ağırlık %"><input className={inp} type="number" value={form.weight} onChange={e => upd("weight", e.target.value)} min="1" max="100" /></F>
              <F label="Lot"><input className={inp} type="number" value={form.lots} onChange={e => upd("lots", e.target.value)} step="0.001" min="0" /></F>
              <F label={form.isTL ? "Maliyet ₺" : "Maliyet $"}><input className={inp} type="number" value={form.avgCost} onChange={e => upd("avgCost", e.target.value)} step="0.01" min="0" /></F>
            </div>

            <F label="Yıllık Temettü Verimi %">
              <div className="relative">
                <input className={inp + " pr-8"} type="number" value={form.dividendPct} onChange={e => upd("dividendPct", e.target.value)} step="0.01" min="0" max="30" placeholder="0.00" />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-emerald-400/60">%</span>
              </div>
            </F>

            {form.type === "Crypto" && <F label="CoinGecko ID"><input className={inp} value={form.coingeckoId} onChange={e => upd("coingeckoId", e.target.value)} placeholder="bitcoin / ethereum" /></F>}

            <F label="Renk">
              <div className="flex gap-2 flex-wrap">
                {ASSET_COLORS.map(c => (
                  <button key={c} onClick={() => upd("color", c)} className="w-6 h-6 rounded-md transition-all"
                    style={{ background: c, boxShadow: form.color === c ? `0 0 0 2px #020617,0 0 0 3.5px ${c}` : "none" }} />
                ))}
              </div>
            </F>

            <div className="flex gap-2 pt-1">
              <button onClick={handleSave} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white"
                style={{ background: "linear-gradient(135deg,#10b981,#059669)" }}>
                {isEdit ? "Güncelle" : "Ekle"}
              </button>
              {isEdit && !delConf && <button onClick={() => setDelConf(true)} className="px-3 py-2.5 rounded-xl border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 transition-all"><Trash2 size={14} /></button>}
              {isEdit && delConf  && <button onClick={() => { removeAsset(editAsset.id); onClose(); }} className="px-3 py-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 text-xs font-bold">Sil?</button>}
            </div>
          </>}

          {tab === "api" && <>
            <div className="rounded-xl p-3.5" style={{ background: "rgba(16,185,129,0.06)", border: "1px solid rgba(16,185,129,0.15)" }}>
              <div className="flex items-start gap-2">
                <Info size={12} className="text-emerald-400 mt-0.5 flex-shrink-0" />
                <div className="text-[10px] text-white/48 space-y-0.5 leading-relaxed">
                  <p><strong className="text-emerald-400">Finnhub</strong> — ücretsiz: finnhub.io</p>
                  <p>VOO, QQQM, KCHOL için gerçek zamanlı fiyat.</p>
                  <p className="text-white/28">60 istek/dk · CORS destekli · Anahtar localStorage'da saklanır.</p>
                </div>
              </div>
            </div>
            <F label="Finnhub API Anahtarı"><input className={inp} type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="d1abc2def3..." /></F>
            <div className="rounded-xl p-3 font-mono text-[10px]" style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.05)" }}>
              <p className="text-white/35">GET /api/v1/quote?symbol=VOO</p>
              <p className="text-white/20">  &token={"{YOUR_KEY}"}</p>
              <p className="mt-1 text-white/25">→ {"{ c: price, dp: changePct% }"}</p>
            </div>
            <button onClick={handleKey} className="w-full py-2.5 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-2"
              style={{ background: keySaved ? "rgba(16,185,129,0.3)" : "linear-gradient(135deg,#10b981,#059669)" }}>
              {keySaved ? <><Check size={14} />Kaydedildi</> : <><Key size={14} />Kaydet & Uygula</>}
            </button>
          </>}

          {tab === "backup" && <>
            <div className="rounded-xl p-4" style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-[10px] text-white/40 leading-relaxed">Portföyünü JSON formatında indirin. Tüm lot, maliyet, temettü ve USD/TRY kuru dahil.</p>
              <div className="mt-2 text-[9px] text-white/22 font-mono space-y-0.5">
                <p>{"{ exportedAt, usdTryRate,"}</p>
                <p className="pl-3">{"assets: [ticker, lots, avgCostUSD,"}</p>
                <p className="pl-6">{"marketValue, pnl, dividendPct] }"}</p>
              </div>
            </div>
            <button onClick={() => { exportData(); onClose(); }} className="w-full py-2.5 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-2"
              style={{ background: "linear-gradient(135deg,#10b981,#059669)" }}>
              <Download size={14} /> JSON Olarak İndir
            </button>
            <div className="rounded-xl p-3.5" style={{ background: "rgba(6,182,212,0.06)", border: "1px solid rgba(6,182,212,0.15)" }}>
              <div className="flex items-start gap-2">
                <Upload size={12} className="text-cyan-400 mt-0.5 flex-shrink-0" />
                <p className="text-[10px] text-white/38"><strong className="text-cyan-400">Import yakında:</strong> JSON yükleyerek portföyü geri yükleme özelliği geliyor.</p>
              </div>
            </div>
          </>}
        </div>
      </Glass>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// § 9. AI BANNER
// ═══════════════════════════════════════════════════════════════════

const AIBanner = () => {
  const { aiCommentary, dataStatus, lastUpdated, usdTry, refreshPrices } = usePortfolio();
  const [idx, setIdx] = useState(0);
  const lines = aiCommentary.lines;
  useEffect(() => { if (lines.length > 1) { const t = setInterval(() => setIdx(i => (i + 1) % lines.length), 4500); return () => clearInterval(t); } }, [lines.length]);

  return (
    <div className="border-b border-white/[0.04] px-5 py-2.5" style={{ background: "rgba(16,185,129,0.035)" }}>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <div className="w-5 h-5 rounded-md flex items-center justify-center"
            style={{ background: "linear-gradient(135deg,#10b981,#059669)", boxShadow: "0 0 10px #10b98140" }}>
            <Brain size={10} className="text-white" />
          </div>
          <span className="text-[9px] font-bold tracking-widest text-emerald-400 uppercase hidden sm:block">AI</span>
        </div>
        <div className="w-px h-3 bg-white/10" />
        <div className="flex-1 overflow-hidden">
          {aiCommentary.loading
            ? <div className="flex items-center gap-2">{[0, 1, 2].map(i => <div key={i} className="w-1 h-1 rounded-full bg-emerald-400/60 animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />)}<span className="text-[10px] text-white/30">Analiz ediliyor...</span></div>
            : <div className="flex items-center gap-2"><Sparkles size={9} className="text-emerald-400/50 flex-shrink-0" /><p className="text-[10px] text-white/58 truncate"><span className="text-white/25 mr-1.5 font-mono">[{idx + 1}/{lines.length}]</span>{lines[idx]}</p></div>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="flex items-center gap-1 border border-white/[0.07] rounded-lg px-2 py-0.5">
            <Repeat2 size={9} className="text-amber-400" />
            <span className="text-[9px] text-amber-400 font-mono">₺{usdTry.toFixed(1)}</span>
          </div>
          {dataStatus === "live" ? <Wifi size={9} className="text-emerald-400" /> : <WifiOff size={9} className="text-amber-400" />}
          <span className={`text-[9px] tracking-widest uppercase ${dataStatus === "live" ? "text-emerald-400" : "text-amber-400"}`}>{dataStatus === "live" ? "Canlı" : "Simüle"}</span>
          {lastUpdated && <span className="text-[9px] text-white/18 hidden md:block font-mono">{lastUpdated.toLocaleTimeString("tr-TR")}</span>}
          <button onClick={refreshPrices} className="w-5 h-5 rounded border border-white/[0.08] flex items-center justify-center text-white/22 hover:text-emerald-400 hover:border-emerald-500/30 transition-all"><RefreshCw size={9} /></button>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// § 10. ASSET ROW
// ═══════════════════════════════════════════════════════════════════

const AssetRow = ({ asset, onSelect, onEdit }) => {
  const up = (asset.changePct || 0) >= 0;
  const fmtP = p => asset.type === "Crypto"
    ? `$${(+p).toLocaleString("en-US", { maximumFractionDigits: p > 999 ? 0 : 2 })}`
    : `$${(+p).toFixed(2)}`;

  return (
    <div className="group flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer transition-all hover:bg-emerald-500/[0.04]"
      onClick={() => onSelect(asset)}>
      <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: asset.color, boxShadow: `0 0 6px ${asset.color}88` }} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[13px] font-bold text-white tracking-wide">{asset.ticker}</span>
          {asset.isTL && <span className="text-[8px] text-amber-400/60 border border-amber-400/25 rounded px-1">₺</span>}
          <span className="text-[8px] text-white/22 border border-white/[0.07] rounded px-1">{asset.type}</span>
        </div>
        <p className="text-[10px] text-white/32 truncate">{asset.lots} lot · {fmtP(asset.avgCostUSD || asset.avgCost)}</p>
      </div>
      <div className="text-right flex-shrink-0">
        {asset.loading ? <Sk className="h-3.5 w-14 mb-1 ml-auto" /> : <p className="text-[12px] font-semibold text-white/90">{fmtP(asset.currentPrice)}</p>}
        <div className={`flex items-center justify-end gap-0.5 text-[10px] font-semibold ${up ? "text-emerald-400" : "text-rose-400"}`}>
          {up ? <ArrowUpRight size={9} /> : <ArrowDownRight size={9} />}{up ? "+" : ""}{(asset.changePct || 0).toFixed(2)}%
        </div>
      </div>
      <button onClick={e => { e.stopPropagation(); onEdit(asset); }}
        className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded-lg border border-white/[0.08] flex items-center justify-center text-white/28 hover:text-emerald-400 hover:border-emerald-500/30 transition-all flex-shrink-0">
        <Pencil size={9} />
      </button>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// § 11. INSIGHT CARD
// ═══════════════════════════════════════════════════════════════════

const InsightCard = ({ news }) => {
  const sc = news.score >= 70 ? "#10b981" : news.score >= 40 ? "#f59e0b" : "#6b7280";
  const bc = news.severity === "positive" ? "#10b98120" : news.severity === "warning" ? "#f59e0b20" : "#ffffff0d";
  return (
    <div className="rounded-xl p-3.5 border cursor-pointer group transition-all"
      style={{ background: "rgba(255,255,255,0.02)", borderColor: bc }}
      onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.04)"}
      onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.02)"}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-bold text-white/45">{news.source}</span>
          <Pill color={news.severity === "positive" ? "#10b981" : news.severity === "warning" ? "#f59e0b" : "#6b7280"}>{news.badge}</Pill>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <div className="h-1 w-8 rounded-full bg-white/[0.06] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${news.score}%`, background: sc }} /></div>
          <span className="text-[9px] font-bold tabular-nums" style={{ color: sc }}>{news.score}</span>
        </div>
      </div>
      <h4 className="text-[11px] font-semibold text-white/85 mb-1.5 leading-snug group-hover:text-emerald-300 transition-colors">{news.title}</h4>
      <p className="text-[10px] text-white/36 leading-relaxed line-clamp-2">{news.body}</p>
      {news.matched?.length > 0 && <div className="flex gap-1 mt-2 flex-wrap">{news.matched.map(k => <span key={k} className="text-[8px] px-1.5 py-0.5 rounded bg-white/[0.05] text-white/28 font-mono">{k}</span>)}</div>}
      <div className="flex items-center justify-between mt-2">
        <span className="text-[9px] text-white/18">{news.time} önce</span>
        <ChevronRight size={10} className="text-white/14 group-hover:text-emerald-400 transition-colors" />
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// § 12. RISK METER
// ═══════════════════════════════════════════════════════════════════

const RiskMeter = ({ score = 0.72 }) => {
  const p = score * 100, col = p < 40 ? "#10b981" : p < 70 ? "#f59e0b" : "#f43f5e";
  return (
    <div>
      <div className="flex justify-between mb-1.5">
        <span className="text-[9px] text-white/30 uppercase tracking-widest">Beta</span>
        <span className="text-xs font-bold" style={{ color: col }}>{score.toFixed(2)}</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${p}%`, background: `linear-gradient(90deg,#10b981,${col})`, boxShadow: `0 0 8px ${col}55`, transition: "width 1s ease" }} />
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// § 13. DASHBOARD
// ═══════════════════════════════════════════════════════════════════

const Dashboard = () => {
  const { portfolio, chartData, totalValue, totalPnl, totalDiv, wChange, rankedNews, usdTry, exportData } = usePortfolio();
  const [clock,      setClock]      = useState(new Date());
  const [selAsset,   setSelAsset]   = useState(null);
  const [editAsset,  setEditAsset]  = useState(null);
  const [modal,      setModal]      = useState(false);
  const [showExp,    setShowExp]    = useState(false);

  useEffect(() => { const t = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(t); }, []);

  const totalUp   = wChange >= 0;
  const pnlUp     = totalPnl >= 0;
  const allocData = portfolio.map(a => ({ name: a.ticker, value: a.weight, color: a.color }));
  const top3      = rankedNews.slice(0, 3);
  const lastPf    = chartData[chartData.length - 1]?.portfolio || 0;
  const lastSpx   = chartData[chartData.length - 1]?.benchmark || 0;
  const alpha     = lastPf - lastSpx;

  const openEdit   = a => { setEditAsset(a); setModal(true); };
  const closeModal = () => { setModal(false); setEditAsset(null); };

  return (
    <div className="min-h-screen w-full overflow-hidden font-mono"
      style={{ background: "#020617", backgroundImage: `radial-gradient(ellipse 80% 50% at 50% -15%,rgba(16,185,129,0.09) 0%,transparent 60%),radial-gradient(ellipse 40% 40% at 88% 55%,rgba(6,182,212,0.05) 0%,transparent 55%),radial-gradient(ellipse 30% 30% at 12% 80%,rgba(139,92,246,0.04) 0%,transparent 50%)` }}>

      <div className="fixed inset-0 pointer-events-none opacity-[0.02]"
        style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`, backgroundSize: "128px" }} />

      {/* NAV */}
      <header className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.04]">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center"
            style={{ background: "linear-gradient(135deg,#10b981,#059669)", boxShadow: "0 0 16px #10b98140" }}>
            <Layers size={13} className="text-white" />
          </div>
          <span className="text-sm font-bold tracking-[0.15em] text-white/90 uppercase">Financial</span>
          <span className="text-sm font-bold tracking-[0.15em] text-emerald-400 uppercase -ml-2">Zen</span>
          <div className="w-px h-4 bg-white/10 mx-1" />
          <span className="text-[9px] text-white/18 tracking-widest uppercase hidden sm:block">v4 Pro</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-emerald-400 font-semibold tabular-nums hidden md:block">{clock.toLocaleTimeString("tr-TR")}</span>
          <button onClick={() => setModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-white"
            style={{ background: "linear-gradient(135deg,#10b981,#059669)", boxShadow: "0 0 10px #10b98130" }}>
            <Plus size={11} /> Ekle
          </button>
          <div className="relative">
            <button onClick={() => setShowExp(v => !v)}
              className="w-7 h-7 rounded-lg border border-white/[0.07] flex items-center justify-center text-white/25 hover:text-white/60 transition-all">
              <Settings size={12} />
            </button>
            {showExp && (
              <div className="absolute right-0 top-9 z-40 rounded-xl border border-white/[0.08] overflow-hidden min-w-[160px]"
                style={{ background: "rgba(8,15,35,0.97)", backdropFilter: "blur(20px)" }}>
                <button onClick={() => { exportData(); setShowExp(false); }}
                  className="flex items-center gap-2.5 w-full px-4 py-2.5 text-[11px] text-white/60 hover:text-emerald-400 hover:bg-emerald-500/[0.06] transition-all text-left">
                  <Download size={11} /> JSON Export
                </button>
                <button onClick={() => { setModal(true); setShowExp(false); }}
                  className="flex items-center gap-2.5 w-full px-4 py-2.5 text-[11px] text-white/60 hover:text-cyan-400 hover:bg-cyan-500/[0.06] transition-all text-left">
                  <Key size={11} /> API Ayarları
                </button>
              </div>
            )}
          </div>
          <button className="w-7 h-7 rounded-lg border border-white/[0.07] flex items-center justify-center text-white/25 hover:text-white/60 transition-all">
            <Bell size={12} />
          </button>
        </div>
      </header>

      <AIBanner />

      {/* GRID */}
      <main className="grid grid-cols-12 gap-3 p-3" style={{ height: "calc(100vh - 109px)" }}
        onClick={() => { if (showExp) setShowExp(false); }}>

        {/* LEFT */}
        <aside className="col-span-12 md:col-span-3 flex flex-col gap-2.5">
          <Glass className="p-4">
            <p className="text-[9px] text-white/28 tracking-widest uppercase mb-1">Toplam (USD)</p>
            <h2 className="text-2xl font-bold text-white">{fmt$(totalValue, 0)}</h2>
            <div className={`flex items-center gap-1 mt-0.5 ${totalUp ? "text-emerald-400" : "text-rose-400"}`}>
              {totalUp ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
              <span className="text-xs font-semibold">{totalUp ? "+" : ""}{wChange.toFixed(2)}% bugün</span>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-white/[0.05]">
              <div>
                <p className="text-[9px] text-white/22 uppercase tracking-widest">Açık P&L</p>
                <p className={`text-sm font-semibold ${pnlUp ? "text-emerald-400" : "text-rose-400"}`}>{pnlUp ? "+" : ""}{fmt$(totalPnl, 0)}</p>
              </div>
              <div>
                <p className="text-[9px] text-white/22 uppercase tracking-widest">Yıllık Temettü</p>
                <p className="text-sm font-semibold text-emerald-300">{fmt$(totalDiv, 0)}</p>
              </div>
            </div>
          </Glass>
          <Glass className="flex-1 py-1.5 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-[9px] text-white/28 tracking-widest uppercase">Varlıklar</span>
              <span className="text-[9px] text-white/18">↗ detay</span>
            </div>
            <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
              {portfolio.map(a => <AssetRow key={a.id} asset={a} onSelect={setSelAsset} onEdit={openEdit} />)}
            </div>
          </Glass>
        </aside>

        {/* CENTER */}
        <section className="col-span-12 md:col-span-6 flex flex-col gap-2.5">
          <Glass className="flex-1 p-4">
            <div className="flex items-start justify-between mb-3">
              <div>
                <p className="text-[9px] text-white/28 tracking-widest uppercase">Portföy vs S&P 500</p>
                <p className="text-sm font-bold text-white">Benchmark Karşılaştırma</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <div className="flex gap-3">
                  <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-emerald-400" /><span className="text-[9px] text-white/40">Portföy</span></div>
                  <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-blue-400" /><span className="text-[9px] text-white/40">S&P 500</span></div>
                </div>
                {alpha !== 0 && <div className="flex items-center gap-1">
                  <span className="text-[9px] text-white/28">Alpha:</span>
                  <span className={`text-[9px] font-bold ${alpha > 0 ? "text-emerald-400" : "text-rose-400"}`}>{alpha > 0 ? "+" : ""}{fmt$(alpha, 0)}</span>
                </div>}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={186}>
              <ComposedChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -15 }}>
                <defs>
                  <linearGradient id="gPf" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.25} /><stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gSpx" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.1} /><stop offset="100%" stopColor="#60a5fa" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.033)" />
                <XAxis dataKey="month" tick={{ fill: "rgba(255,255,255,0.2)", fontSize: 9, fontFamily: "monospace" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "rgba(255,255,255,0.2)", fontSize: 9, fontFamily: "monospace" }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v / 1000).toFixed(0)}K`} />
                <Tooltip content={<ChartTip />} />
                <Area type="monotone" dataKey="portfolio" stroke="#10b981" strokeWidth={2} fill="url(#gPf)" dot={false} activeDot={{ r: 3.5, fill: "#10b981", stroke: "#020617", strokeWidth: 2 }} />
                <Line type="monotone" dataKey="benchmark" stroke="#60a5fa" strokeWidth={1.5} strokeDasharray="4 3" dot={false} activeDot={{ r: 3, fill: "#60a5fa", stroke: "#020617", strokeWidth: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </Glass>

          <div className="grid grid-cols-2 gap-2.5">
            <Glass className="p-4">
              <div className="flex items-center gap-2 mb-3"><Shield size={11} className="text-emerald-400" /><span className="text-[9px] text-white/28 tracking-widest uppercase">Risk</span></div>
              <RiskMeter score={0.72} />
              <div className="mt-3 space-y-2">
                {[{ l: "Sharpe", v: "1.84", up: true }, { l: "Max Drawdown", v: "-12.3%", up: false }, { l: "Volatilite", v: "18.6%", up: null }, { l: "BTC/ETH Kor.", v: "0.28", up: true }].map(m => (
                  <div key={m.l} className="flex justify-between">
                    <span className="text-[10px] text-white/28">{m.l}</span>
                    <span className={`text-[10px] font-semibold ${m.up === true ? "text-emerald-400" : m.up === false ? "text-rose-400" : "text-white/50"}`}>{m.v}</span>
                  </div>
                ))}
              </div>
            </Glass>
            <Glass className="p-4">
              <div className="flex items-center gap-2 mb-3"><Zap size={11} className="text-cyan-400" /><span className="text-[9px] text-white/28 tracking-widest uppercase">Dağılım</span></div>
              <div className="flex items-center gap-2">
                <PieChart width={74} height={74}>
                  <Pie data={allocData} cx={33} cy={33} innerRadius={21} outerRadius={34} dataKey="value" strokeWidth={0}>
                    {allocData.map((e, i) => <Cell key={i} fill={e.color} />)}
                  </Pie>
                </PieChart>
                <div className="flex-1 space-y-1.5 overflow-hidden">
                  {allocData.map(d => (
                    <div key={d.name} className="flex items-center gap-1.5">
                      <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: d.color }} />
                      <span className="text-[9px] text-white/38 flex-1">{d.name}</span>
                      <span className="text-[9px] text-white/60 font-semibold">{d.value}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </Glass>
          </div>
        </section>

        {/* RIGHT */}
        <aside className="col-span-12 md:col-span-3 flex flex-col gap-2.5">
          <Glass className="px-4 py-3">
            <div className="flex items-center justify-between">
              <div><p className="text-[9px] text-white/28 tracking-widest uppercase">Kurumsal Sinyaller</p><p className="text-[11px] font-semibold text-white/55">Alaka Skoru Sıralı</p></div>
              <div className="flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /><span className="text-[9px] text-emerald-400">Canlı</span></div>
            </div>
          </Glass>
          <div className="flex-1 flex flex-col gap-2 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
            {top3.map(n => <InsightCard key={n.id} news={n} />)}
          </div>
          <Glass className="p-3">
            <div className="flex items-center gap-2 mb-2"><Globe size={10} className="text-white/22" /><span className="text-[9px] text-white/22 tracking-widest uppercase">Piyasa</span></div>
            <div className="grid grid-cols-2 gap-1.5">
              {[{ l: "S&P 500", v: "+0.82%", up: true }, { l: "VIX", v: "16.4", up: false }, { l: "DXY", v: "104.2", up: null }, { l: "Gold", v: "+0.31%", up: true }].map(m => (
                <div key={m.l} className="rounded-lg p-2" style={{ background: "rgba(255,255,255,0.02)" }}>
                  <p className="text-[8px] text-white/20 uppercase tracking-widest">{m.l}</p>
                  <p className={`text-[11px] font-semibold mt-0.5 ${m.up === true ? "text-emerald-400" : m.up === false ? "text-rose-400" : "text-white/50"}`}>{m.v}</p>
                </div>
              ))}
            </div>
          </Glass>
        </aside>
      </main>

      {selAsset && <DetailPanel asset={selAsset} onClose={() => setSelAsset(null)} usdTry={usdTry} />}
      {modal    && <PortfolioModal editAsset={editAsset} onClose={closeModal} />}
    </div>
  );
};

export default function App() {
  return <PortfolioProvider><Dashboard /></PortfolioProvider>;
}

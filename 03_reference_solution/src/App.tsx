import React, { useEffect, useMemo, useState } from "react";
import itemsRaw from "./data/items.json";
import tiersRaw from "./data/tiers.json";
import curveRaw from "./data/curve.json";
import { calcEstimate, OptOneId, OptTwoId } from "./pricing";

type Lang = "zh" | "en";
type RoutePath = "/" | "/releases" | "/bandwidth" | "/channels";

interface CatalogItem {
  id: string;
  platform: string;
  arch: string;
  checksum: string;
  titleZh: string;
  titleEn: string;
  noteZh: string;
  noteEn: string;
}

interface TierItem {
  id: string;
  nameZh: string;
  nameEn: string;
  priceCny: number;
  featured: boolean;
  descZh: string;
  descEn: string;
}

const ITEMS = itemsRaw as CatalogItem[];
const TIERS = tiersRaw as TierItem[];
const CURVE = curveRaw as Array<{ period: string; yieldFactor: number }>;
const CATS = ["Linux", "macOS", "Windows", "Container"];
const CHIPS = ["arm64", "fips", "docker"];

const CAT_ICON: Record<string, string> = {
  Linux: "/diagrams/cat_linux.svg",
  macOS: "/diagrams/cat_macos.svg",
  Windows: "/diagrams/cat_windows.svg",
  Container: "/diagrams/cat_container.svg"
};

function parseRoute(p: string): RoutePath {
  if (p === "/releases" || p === "/bandwidth" || p === "/channels") return p;
  return "/";
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("cv_lang") === "en" ? "en" : "zh"));
  const [route, setRoute] = useState<RoutePath>(() => parseRoute(window.location.pathname));
  const [drawerOpen, setDrawerOpen] = useState(false);

  const sp = new URLSearchParams(window.location.search);
  const [heroQ, setHeroQ] = useState("");
  const [catQ, setCatQ] = useState(sp.get("q") || "");
  const [catFilter, setCatFilter] = useState(sp.get("cat") || "ALL");
  const [fmtFilter, setFmtFilter] = useState(sp.get("fmt") || "ALL");
  const [activeItem, setActiveItem] = useState<CatalogItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pinnedIds, setPinnedIds] = useState<string[]>([ITEMS[0].id]);
  const [verifyInput, setVerifyInput] = useState("");
  const [verifyStatus, setVerifyStatus] = useState<string | null>(null);

  useEffect(() => {
    if (activeItem) {
      setVerifyInput(`${activeItem.id}:${activeItem.platform}:${activeItem.arch}`);
      setVerifyStatus(null);
    }
  }, [activeItem?.id]);

  const verifyChecksum = async () => {
    if (!activeItem) return;
    const raw = (activeItem as unknown as Record<string, string>).checksum || "";
    const m = raw.match(/sha256:([a-f0-9]{64})/i);
    if (!m) { setVerifyStatus("SHA-256 MISMATCH"); return; }
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifyInput));
    const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    setVerifyStatus(hex === m[1].toLowerCase() ? "SHA-256 MATCH" : "SHA-256 MISMATCH");
  };

  const [optOne, setOptOne] = useState<OptOneId>("community");
  const [optTwo, setOptTwo] = useState<OptTwoId>("sha256");
  const [units, setUnits] = useState<number>(20);

  const [altBilling, setAltBilling] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [email, setEmail] = useState("");
  const [qtyStr, setQtyStr] = useState("10");
  const [formErr, setFormErr] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem("cv_lang", lang);
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setActiveItem(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const navTo = (target: RoutePath, params?: Record<string, string>) => {
    const u = new URL(window.location.href);
    u.pathname = target;
    u.search = "";
    if (params) {
      for (const [k, v] of Object.entries(params)) if (v && v !== "ALL") u.searchParams.set(k, v);
    }
    window.history.pushState({}, "", u.toString());
    setRoute(target);
    setDrawerOpen(false);
    if (target === "/releases") {
      setCatQ(params?.q ?? "");
      setCatFilter(params?.cat ?? "ALL");
      setFmtFilter(params?.fmt ?? "ALL");
    }
  };

  const syncUrl = (q: string, cat: string, fmt: string) => {
    const u = new URL(window.location.href);
    u.pathname = "/releases";
    u.search = "";
    if (q.trim()) u.searchParams.set("q", q.trim());
    if (cat !== "ALL") u.searchParams.set("cat", cat);
    if (fmt !== "ALL") u.searchParams.set("fmt", fmt);
    window.history.replaceState({}, "", u.toString());
  };

  const filteredItems = useMemo(() => {
    const q = catQ.trim().toLowerCase();
    return ITEMS.filter((it) => {
      if (catFilter !== "ALL" && it.platform !== catFilter) return false;
      if (fmtFilter !== "ALL" && it.arch !== fmtFilter) return false;
      if (!q) return true;
      return `${it.id} ${it.platform} ${it.arch} ${it.checksum} ${it.titleZh} ${it.titleEn} ${it.noteZh} ${it.noteEn}`.toLowerCase().includes(q);
    });
  }, [catQ, catFilter, fmtFilter]);

  const quote = useMemo(() => calcEstimate({ optOne, optTwo, units }), [optOne, optTwo, units]);

  const exportManifest = () => {
    const payload = {
      brand: "CrateVault Release Hub",
      optOne,
      optTwo,
      units,
      pinnedItems: pinnedIds,
      totalCostCny: quote.totalCostCny,
      projectedGrossCny: quote.projectedGrossCny,
      breakevenRatio: quote.breakevenRatio
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cratevault-${optOne}-spec.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setReceipt(null);
    const n = orgName.trim();
    const emOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    const qty = Number(qtyStr);
    if (!n) { setFormErr("请填写机构或团队名称"); return; }
    if (!emOk) { setFormErr("请输入有效技术联系邮箱"); return; }
    if (!Number.isFinite(qty) || qty <= 0) { setFormErr("申请镜像节点数必须大于 0"); return; }
    setFormErr(null);
    const code = 4100 + Math.round(qty) * 7;
    setReceipt(`CV-2026-${String(code).padStart(4, "0").slice(-4)}`);
  };

  const t = (zh: string, en: string) => (lang === "zh" ? zh : en);

  return (
    <div>
      <header className="site-header" data-testid="site-header">
        <div className="hdr-inner">
          <button className="brand-btn" onClick={() => navTo("/")}>
            <img src="/diagrams/logo_cratevault.svg" alt="CrateVault" width={32} height={32} />
            <span>CrateVault</span>
          </button>
          <nav className="nav-links">
            <button className={`nav-btn ${route === "/" ? "active" : ""}`} onClick={() => navTo("/")}>{t("总览", "Overview")}</button>
            <button className={`nav-btn ${route === "/releases" ? "active" : ""}`} onClick={() => navTo("/releases")}>{t("下载目录", "Releases")}</button>
            <button className={`nav-btn ${route === "/bandwidth" ? "active" : ""}`} onClick={() => navTo("/bandwidth")}>{t("带宽测算", "Bandwidth")}</button>
            <button className={`nav-btn ${route === "/channels" ? "active" : ""}`} onClick={() => navTo("/channels")}>{t("企业通道", "Channels")}</button>
          </nav>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="lang-btn" data-testid="lang-toggle" onClick={() => setLang((l) => (l === "zh" ? "en" : "zh"))}>{lang === "zh" ? "EN" : "ZH"}</button>
            <button className="hamburger-btn" data-testid="hamburger-btn" onClick={() => setDrawerOpen((v) => !v)}>☰</button>
          </div>
        </div>
        <div className={`mobile-drawer ${drawerOpen ? "open" : ""}`} data-testid="mobile-drawer">
          <button className="nav-btn" onClick={() => navTo("/")}>{t("总览", "Overview")}</button>
          <button className="nav-btn" onClick={() => navTo("/releases")}>{t("下载目录", "Releases")}</button>
          <button className="nav-btn" onClick={() => navTo("/bandwidth")}>{t("带宽测算", "Bandwidth")}</button>
          <button className="nav-btn" onClick={() => navTo("/channels")}>{t("企业通道", "Channels")}</button>
        </div>
      </header>

      <main className="wrap">
        {route === "/" && (
          <div>
            <section className="hero">
              <div>
                <h1 style={{ margin: "0 0 10px", fontSize: 28 }}>{t("CrateVault 开发者下载中心与校验台", "CrateVault Developer Release & Checksum Hub")}</h1>
                <p style={{ color: "#e2e8f0", margin: "0 0 16px" }}>{t("12 个跨平台可复现合成发行包 · 支持 SHA-256 指纹核验、镜像带宽测算与发布清单 JSON 导出。", "12 reproducible cross-platform release artifacts with SHA-256 inspection, mirror ROI curve, and manifest JSON export.")}</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input className="search-input" data-testid="hero-search-input" value={heroQ} onChange={(e) => setHeroQ(e.target.value)} placeholder={t("检索发行包或架构（如 arm64、sha256）", "Search releases (e.g. arm64, docker)")} />
                  <button className="primary-btn" data-testid="hero-search-btn" onClick={() => navTo("/releases", { q: heroQ.trim() })}>{t("检索镜像", "Search Builds")}</button>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                  {CHIPS.map((tag) => (
                    <button key={tag} className="chip" onClick={() => navTo("/releases", { q: tag })}>#{tag}</button>
                  ))}
                </div>
              </div>
              <img src="/diagrams/release_topology.svg" alt="CrateVault Release Hub" />
            </section>

            <section className="grid-4">
              <div className="card"><p style={{ color: "var(--muted)", margin: 0 }}>{t("发行产物包", "Release Artifacts")}</p><p className="kpi-val">12</p></div>
              <div className="card"><p style={{ color: "var(--muted)", margin: 0 }}>{t("ARM64 占比", "ARM64 Builds")}</p><p className="kpi-val">50%</p></div>
              <div className="card"><p style={{ color: "var(--muted)", margin: 0 }}>{t("全球镜像可用率", "Mirror SLA")}</p><p className="kpi-val">99.98%</p></div>
              <div className="card"><p style={{ color: "var(--muted)", margin: 0 }}>{t("已固定校验包", "Pinned Artifacts")}</p><p className="kpi-val" data-testid="home-pinned-count">{pinnedIds.length}</p></div>
            </section>

            <section className="grid-4">
              {CATS.map((c) => (
                <button key={c} className="card" style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", textAlign: "left" }} onClick={() => navTo("/releases", { cat: c })}>
                  <img src={CAT_ICON[c]} alt={c} width={44} height={44} />
                  <strong>{c}</strong>
                </button>
              ))}
            </section>
          </div>
        )}

        {route === "/releases" && (
          <div>
            <h2>{t("跨平台安装包与校验目录", "Cross-Platform Release Catalog")}</h2>
            <div className="filter-bar">
              <input data-testid="cat-search-input" value={catQ} onChange={(e) => { setCatQ(e.target.value); syncUrl(e.target.value, catFilter, fmtFilter); }} placeholder={t("检索发行包或架构（如 arm64、sha256）", "Search releases (e.g. arm64, docker)")} />
              <select data-testid="cat-primary-select" value={catFilter} onChange={(e) => { setCatFilter(e.target.value); syncUrl(catQ, e.target.value, fmtFilter); }}>
                <option value="ALL">ALL</option>
                <option value="Linux">Linux</option>
                <option value="macOS">macOS</option>
                <option value="Windows">Windows</option>
                <option value="Container">Container</option>
              </select>
              <select data-testid="cat-fmt-select" value={fmtFilter} onChange={(e) => { setFmtFilter(e.target.value); syncUrl(catQ, catFilter, e.target.value); }}>
                <option value="ALL">ALL</option>
                <option value="x86_64">x86_64</option>
                <option value="arm64">arm64</option>
              </select>
              <span data-testid="cat-count" style={{ color: "var(--muted)" }}>{filteredItems.length} items</span>
            </div>
            <div className="grid-3">
              {filteredItems.map((it) => (
                <article key={it.id} className="card item-card" style={{ cursor: "pointer" }} onClick={() => setActiveItem(it)}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--muted)" }}>
                    <span>{it.platform}</span><span>{it.arch}</span>
                  </div>
                  <h3 style={{ margin: "6px 0" }}>{lang === "zh" ? it.titleZh : it.titleEn}</h3>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{lang === "zh" ? it.noteZh : it.noteEn}</p>
                </article>
              ))}
            </div>
          </div>
        )}

        {route === "/bandwidth" && (
          <div>
            <h2>{t("全球镜像带宽与分发成本测算", "Global Mirror & CDN Bandwidth Estimator")}</h2>
            <div className="grid-3" style={{ gridTemplateColumns: "1fr 1.2fr" }}>
              <div className="card">
                <div className="field">
                  <label>{t("边缘节点层级", "Edge Tier")}</label>
                  <select data-testid="est-opt1" value={optOne} onChange={(e) => setOptOne(e.target.value as OptOneId)}>
                    <option value="community">Community PoP (8 nodes)</option>
                    <option value="pro">Pro CDN Mesh (32 nodes)</option>
                    <option value="enterprise">Dedicated AirGap Mirror</option>
                  </select>
                </div>
                <div className="field">
                  <label>{t("制品签名策略", "Signing Mode")}</label>
                  <select data-testid="est-opt2" value={optTwo} onChange={(e) => setOptTwo(e.target.value as OptTwoId)}>
                    <option value="sha256">SHA-256 Manifest Only</option>
                    <option value="cosign">Sigstore Cosign + SBOM</option>
                  </select>
                </div>
                <div className="field">
                  <label>Mirror Concurrency (Nodes): {units}</label>
                  <input data-testid="est-units" type="range" min={5} max={80} value={units} onChange={(e) => setUnits(Number(e.target.value))} />
                </div>
                <button className="primary-btn" data-testid="export-json-btn" onClick={exportManifest}>{t("导出发布清单 JSON", "Export Release JSON")}</button>
              </div>
              <div className="card">
                <div style={{ display: "flex", gap: 20 }}>
                  <div><span>{t("估算总成本", "Total Cost")}</span><p className="kpi-val" data-testid="est-total">{quote.totalCostCny} RMB</p></div>
                  <div><span>{t("预期回报估值", "Projected Value")}</span><p className="kpi-val" data-testid="est-gross">{quote.projectedGrossCny} RMB</p></div>
                </div>
                <svg viewBox="0 0 560 200" width="560" height="200" data-testid="estimator-svg">
                  <rect width="560" height="200" rx="10" fill="#111827" />
                  <line x1="40" y1="110" x2="530" y2="110" stroke="#60a5fa" strokeWidth="2" strokeDasharray="6 4" data-testid="est-baseline" />
                  {CURVE.map((pt, i) => {
                    const x = 56 + i * 50;
                    const y = Math.round(176 - Math.min(1.8, pt.yieldFactor * quote.breakevenRatio * 0.45) * 76);
                    return <circle key={pt.period} className="est-node" cx={x} cy={y} r="5" fill="#1d4ed8" stroke="#ffffff" strokeWidth="1.5" />;
                  })}
                </svg>
              </div>
            </div>
          </div>
        )}

        {route === "/channels" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <h2>{t("企业加速通道与 SLA 申请", "Enterprise Channel & SLA Registration")}</h2>
              <button className="secondary-btn" data-testid="billing-toggle" onClick={() => setAltBilling((v) => !v)}>
                {altBilling ? "Global Mesh (-20%)" : "Single Region"}
              </button>
            </div>
            <div className="grid-3">
              {TIERS.map((tr) => {
                const p = altBilling ? Math.round(tr.priceCny * 0.8) : tr.priceCny;
                return (
                  <div key={tr.id} className={`card ${tr.featured ? "featured" : ""}`}>
                    <h3 style={{ marginTop: 0 }}>{lang === "zh" ? tr.nameZh : tr.nameEn}</h3>
                    <p className="kpi-val" data-testid={`tier-price-${tr.id}`}>{p} RMB</p>
                    <p style={{ color: "var(--muted)", fontSize: 13 }}>{lang === "zh" ? tr.descZh : tr.descEn}</p>
                  </div>
                );
              })}
            </div>
            <form className="card" style={{ marginTop: 20 }} onSubmit={submitForm}>
              <h3>{t("提交合作登记申请", "Submit Application")}</h3>
              {formErr && <div className="error-banner" data-testid="form-error">{formErr}</div>}
              <div className="field"><label>{t("机构或团队名称", "Organization")}</label><input data-testid="form-org" value={orgName} onChange={(e) => setOrgName(e.target.value)} /></div>
              <div className="field"><label>Email</label><input data-testid="form-email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <div className="field"><label>{t("申请镜像节点数", "Edge Nodes")}</label><input data-testid="form-qty" value={qtyStr} onChange={(e) => setQtyStr(e.target.value)} /></div>
              <button className="primary-btn" type="submit" data-testid="form-submit">{t("提交通道申请", "Request Access")}</button>
              {receipt && <div className="success-banner" data-testid="form-receipt">{receipt}</div>}
            </form>
          </div>
        )}
      </main>

      {activeItem && (
        <div className="modal-backdrop" data-testid="item-modal" onClick={() => setActiveItem(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3>{lang === "zh" ? activeItem.titleZh : activeItem.titleEn}</h3>
            <p style={{ color: "var(--muted)" }}>{activeItem.platform} · {activeItem.arch}</p>
            <div className="code-box">{activeItem.checksum}</div>
            <p>{lang === "zh" ? activeItem.noteZh : activeItem.noteEn}</p>
            {true && (
              <div style={{ marginBottom: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input data-testid="sha-verify-input" value={verifyInput} onChange={(e) => setVerifyInput(e.target.value)} style={{ flex: 1, minWidth: 200, padding: "6px 10px", border: "1px solid #94a3b8", borderRadius: 6 }} />
                <button className="secondary-btn" data-testid="sha-verify-btn" onClick={verifyChecksum}>Verify SHA-256</button>
                {verifyStatus && <strong data-testid="sha-verify-status" style={{ color: verifyStatus === "SHA-256 MATCH" ? "#047857" : "#b91c1c" }}>{verifyStatus}</strong>}
              </div>
            )}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="primary-btn" data-testid="modal-copy" onClick={() => setCopiedId(activeItem.id)}>
                {copiedId === activeItem.id ? "Copied" : t("复制 SHA-256", "Copy SHA-256")}
              </button>
              <button className="secondary-btn" data-testid="modal-pin" onClick={() => setPinnedIds((ids) => ids.includes(activeItem.id) ? ids.filter((x) => x !== activeItem.id) : [...ids, activeItem.id])}>
                {t("固定包", "Pin Build")} ({pinnedIds.length})
              </button>
              <button className="secondary-btn" data-testid="modal-close" onClick={() => setActiveItem(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

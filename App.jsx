import { useState, useEffect, useCallback } from "react";

const P = {
  bg:          "#FFE4EC",
  bgCard:      "#FFF0F5",
  bgHeader:    "#FFDCE8",
  bgNav:       "#FFF0F5",
  border:      "#F9C0D0",
  accent:      "#E8729A",
  accentLight: "#F4A7BE",
  text:        "#5C2A3A",
  textMid:     "#A0607A",
  textLight:   "#C9909F",
  green:       "#A8D8B9",
  orange:      "#F9C8A0",
};

const CATEGORIES = [
  { id: "comida",          label: "Comida",      emoji: "🛒", color: "#F4A7BE" },
  { id: "transporte",      label: "Transporte",  emoji: "🚗", color: "#A8C8E8" },
  { id: "salud",           label: "Salud",       emoji: "💊", color: "#A8D8B9" },
  { id: "educacion",       label: "Educación",   emoji: "📚", color: "#D4B8E0" },
  { id: "entretenimiento", label: "Entretenimiento",emoji: "🎮", color: "#F9E4A0" },
  { id: "ahorro",          label: "Ahorro",      emoji: "💸", color: "#CCCCFF" },
  { id: "ropa",            label: "Ropa",        emoji: "👕", color: "#F9C8A0" },
  { id: "hogar",           label: "Hogar",       emoji: "🏠", color: "#A8D8D4" },
  { id: "otro",            label: "Otro",        emoji: "📦", color: "#D0D0D8" },
];

const MEMBERS = ["Barby", "Eri", "Mamá", "Papá"];

const MEMBER_COLORS = {
  "Barby":       "#fc3872",
  "Eri":   "#674ea7",
  "Mamá": "#c90076",
  "Papá": "#4aa8ff",
};

function fmt(n) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n);
}
function fmtDate(iso) {
  return new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "short" });
}
function initSplits() {
  return MEMBERS.reduce((acc, m) => ({ ...acc, [m]: { on: false, pct: 0 } }), {});
}
function equalPcts(members) {
  if (!members.length) return {};
  const base = Math.floor(100 / members.length);
  const rem  = 100 - base * members.length;
  return members.reduce((acc, m, i) => ({ ...acc, [m]: base + (i === 0 ? rem : 0) }), {});
}

export default function GastosFamilia() {
  const [expenses, setExpenses]         = useState([]);
  const [view, setView]                 = useState("dashboard");
  const [loading, setLoading]           = useState(true);
  const [saving, setSaving]             = useState(false);
  const [synced, setSynced]             = useState(null);
  const [filterCat, setFilterCat]       = useState("all");
  const [filterMember, setFilterMember] = useState("all");
  const [splitError, setSplitError]     = useState("");

  const [form, setForm] = useState({
    amount: "", description: "", category: "comida",
    paidBy: "Yo", date: new Date().toISOString().split("T")[0],
  });

  // splits: { [member]: { on: bool, pct: number } }
  const [splits, setSplits] = useState(initSplits());

  /* ── Storage ── */
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const r = await window.storage.get("family-expenses-v2", true);
      if (r?.value) setExpenses(JSON.parse(r.value));
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const iv = setInterval(loadData, 15000);
    return () => clearInterval(iv);
  }, [loadData]);

  const saveData = async (list) => {
    setSaving(true);
    try {
      await window.storage.set("family-expenses-v2", JSON.stringify(list), true);
      setSynced(Date.now());
    } catch (e) { console.error(e); }
    setSaving(false);
  };

  /* ── Split helpers ── */
  const included = MEMBERS.filter(m => splits[m].on);
  const totalPct  = included.reduce((s, m) => s + (splits[m].pct || 0), 0);

  const toggleMember = (m) => {
    setSplits(prev => {
      const next = { ...prev, [m]: { ...prev[m], on: !prev[m].on } };
      const nowIn = MEMBERS.filter(x => next[x].on);
      if (!nowIn.length) return next;
      const eq = equalPcts(nowIn);
      nowIn.forEach(x => { next[x] = { on: true, pct: eq[x] }; });
      MEMBERS.filter(x => !next[x].on).forEach(x => { next[x] = { on: false, pct: 0 }; });
      return next;
    });
    setSplitError("");
  };

  const changePct = (m, raw) => {
    const val = Math.max(0, Math.min(100, parseInt(raw) || 0));
    setSplits(prev => {
      const others = included.filter(x => x !== m);
      if (!others.length) return prev;
      const remaining = 100 - val;
      const next = { ...prev, [m]: { on: true, pct: val } };
      const base = Math.floor(remaining / others.length);
      const rem  = remaining - base * others.length;
      others.forEach((x, i) => { next[x] = { on: true, pct: base + (i === 0 ? rem : 0) }; });
      return next;
    });
    setSplitError("");
  };

  const equalizeAll = () => {
    if (!included.length) return;
    const eq = equalPcts(included);
    setSplits(prev => {
      const next = { ...prev };
      included.forEach(m => { next[m] = { on: true, pct: eq[m] }; });
      return next;
    });
    setSplitError("");
  };

  /* ── Add expense ── */
  const addExpense = async () => {
    if (!form.amount || isNaN(parseFloat(form.amount))) return;
    if (!included.length) { setSplitError("Seleccioná al menos una persona"); return; }
    if (totalPct !== 100)  { setSplitError(`Los % deben sumar 100 (suman ${totalPct})`); return; }

    const amount = parseFloat(form.amount);
    const splitDetail = included.map(m => ({
      member: m, pct: splits[m].pct,
      amount: parseFloat((amount * splits[m].pct / 100).toFixed(2)),
    }));

    const entry = {
      id: Date.now().toString(), amount,
      description: form.description || CATEGORIES.find(c => c.id === form.category)?.label,
      category: form.category, paidBy: form.paidBy,
      date: form.date, splitDetail,
      createdAt: new Date().toISOString(),
    };
    const updated = [entry, ...expenses];
    setExpenses(updated);
    await saveData(updated);
    setForm({ amount: "", description: "", category: "comida", paidBy: "Yo", date: new Date().toISOString().split("T")[0] });
    setSplits(initSplits());
    setSplitError("");
    setView("dashboard");
  };

  const deleteExpense = async (id) => {
    const updated = expenses.filter(e => e.id !== id);
    setExpenses(updated);
    await saveData(updated);
  };

  /* ── Stats ── */
  const now = new Date();
  const thisMonth = expenses.filter(e => {
    const d = new Date(e.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const totalMonth = thisMonth.reduce((s, e) => s + e.amount, 0);

  // Per-member totals using splitDetail
  const memberTotals = MEMBERS.map(m => {
    const total = thisMonth.reduce((s, e) => {
      if (!e.splitDetail) return s;
      const sd = e.splitDetail.find(x => x.member === m);
      return sd ? s + sd.amount : s;
    }, 0);
    return { name: m, total };
  }).filter(x => x.total > 0).sort((a, b) => b.total - a.total);

  const byCategory = CATEGORIES.map(cat => ({
    ...cat,
    total: thisMonth.filter(e => e.category === cat.id).reduce((s, e) => s + e.amount, 0),
  })).filter(c => c.total > 0).sort((a, b) => b.total - a.total);
  const maxCatTotal = byCategory[0]?.total || 1;

  const filtered = expenses.filter(e => {
    if (filterCat    !== "all" && e.category !== filterCat) return false;
    if (filterMember !== "all") {
      if (!e.splitDetail?.some(s => s.member === filterMember)) return false;
    }
    return true;
  });

  /* ── Styles ── */
  const labelStyle = { fontSize: 11, color: P.textLight, textTransform: "uppercase", letterSpacing: 1.2 };
  const inputStyle = {
    width: "100%", background: P.bgCard, border: `1.5px solid ${P.border}`,
    color: P.text, padding: "12px 16px", borderRadius: 12,
    marginTop: 6, marginBottom: 16, boxSizing: "border-box",
    outline: "none", fontFamily: "inherit",
  };

  /* ── Loading ── */
  if (loading) return (
    <div style={{ minHeight: "100vh", background: P.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 52, marginBottom: 12 }}>🌸</div>
        <div style={{ color: P.textMid, fontFamily: "Georgia, serif", fontSize: 15 }}>Cargando datos compartidos...</div>
      </div>
    </div>
  );

  return (
    <div style={{
      minHeight: "100vh", background: P.bg,
      fontFamily: "Georgia, 'Palatino Linotype', serif",
      color: P.text, maxWidth: 480, margin: "0 auto", paddingBottom: 84,
    }}>

      {/* ── Header ── */}
      <div style={{
        padding: "22px 20px 14px", background: P.bgHeader,
        borderBottom: `1.5px solid ${P.border}`,
        position: "sticky", top: 0, zIndex: 10,
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 21, fontWeight: 700, color: P.accent }}>🌸 Gastos Familia</div>
            <div style={{ fontSize: 11, color: P.textLight, marginTop: 3, display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: saving ? P.orange : P.green, display: "inline-block" }} />
              {saving ? "Sincronizando..." : synced
                ? `Sincronizado · ${new Date(synced).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}`
                : "Compartido entre dispositivos"}
            </div>
          </div>
          <button onClick={loadData} style={{
            background: P.bgCard, border: `1px solid ${P.border}`, color: P.textMid,
            borderRadius: 10, padding: "6px 11px", cursor: "pointer", fontSize: 16,
          }}>↻</button>
        </div>
      </div>

      {/* ══════════════ DASHBOARD ══════════════ */}
      {view === "dashboard" && (
        <div style={{ padding: "18px 20px" }}>

          {/* Total mes */}
          <div style={{
            background: `linear-gradient(135deg, ${P.accentLight}55, #FFD6E5AA)`,
            border: `1.5px solid ${P.accentLight}`,
            borderRadius: 20, padding: "22px 24px", marginBottom: 20,
            boxShadow: `0 4px 20px ${P.accentLight}44`,
          }}>
            <div style={{ fontSize: 11, color: P.textMid, textTransform: "uppercase", letterSpacing: 1.2 }}>
              {now.toLocaleDateString("es-AR", { month: "long", year: "numeric" })}
            </div>
            <div style={{ fontSize: 40, fontWeight: 800, color: P.accent, letterSpacing: -1.5, marginTop: 6 }}>
              {fmt(totalMonth)}
            </div>
            <div style={{ fontSize: 12, color: P.textLight, marginTop: 4 }}>
              {thisMonth.length} gastos este mes
            </div>
          </div>

          {/* Por persona (con splits) */}
          {memberTotals.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: P.textLight, marginBottom: 10, textTransform: "uppercase", letterSpacing: 1.2 }}>
                Lo que corresponde a cada uno
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {memberTotals.map(m => (
                  <div key={m.name} style={{
                    background: P.bgCard, border: `1.5px solid ${MEMBER_COLORS[m.name] || P.border}`,
                    borderRadius: 12, padding: "10px 14px", flex: 1, minWidth: 90,
                  }}>
                    <div style={{ fontSize: 11, color: P.textLight }}>{m.name}</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: P.accent, marginTop: 2 }}>{fmt(m.total)}</div>
                    <div style={{ fontSize: 10, color: P.textLight, marginTop: 1 }}>
                      {totalMonth > 0 ? Math.round(m.total / totalMonth * 100) : 0}% del total
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Por categoría */}
          {byCategory.length > 0 && (
            <div style={{
              background: P.bgCard, borderRadius: 16, padding: "16px 18px",
              border: `1px solid ${P.border}`, marginBottom: 16,
            }}>
              <div style={{ fontSize: 11, color: P.textLight, marginBottom: 12, textTransform: "uppercase", letterSpacing: 1.2 }}>
                Por categoría
              </div>
              {byCategory.map(cat => (
                <div key={cat.id} style={{ marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, fontSize: 13 }}>
                    <span>{cat.emoji} {cat.label}</span>
                    <span style={{ color: P.accent, fontWeight: 700 }}>{fmt(cat.total)}</span>
                  </div>
                  <div style={{ height: 6, background: P.border, borderRadius: 4, overflow: "hidden" }}>
                    <div style={{
                      height: "100%", width: `${(cat.total / maxCatTotal) * 100}%`,
                      background: cat.color, borderRadius: 4, transition: "width 0.6s ease",
                    }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Recientes */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontSize: 11, color: P.textLight, textTransform: "uppercase", letterSpacing: 1.2 }}>Recientes</div>
              <button onClick={() => setView("history")} style={{
                background: "none", border: "none", color: P.accent, fontSize: 12,
                cursor: "pointer", fontFamily: "inherit",
              }}>Ver todos →</button>
            </div>
            {expenses.slice(0, 5).map(e => {
              const cat = CATEGORIES.find(c => c.id === e.category);
              return (
                <div key={e.id} style={{
                  padding: "12px 14px", background: P.bgCard, borderRadius: 12, marginBottom: 8,
                  border: `1px solid ${P.border}`,
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{
                        fontSize: 20, background: cat?.color + "66", borderRadius: 10,
                        width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center",
                      }}>{cat?.emoji}</span>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{e.description}</div>
                        <div style={{ fontSize: 11, color: P.textLight }}>Pagó {e.paidBy} · {fmtDate(e.date)}</div>
                      </div>
                    </div>
                    <span style={{ fontWeight: 700, color: P.accent, fontSize: 15 }}>{fmt(e.amount)}</span>
                  </div>
                  {e.splitDetail?.length > 0 && (
                    <div style={{ display: "flex", gap: 5, marginTop: 8, flexWrap: "wrap" }}>
                      {e.splitDetail.map(s => (
                        <span key={s.member} style={{
                          fontSize: 11, padding: "3px 9px", borderRadius: 20,
                          background: (MEMBER_COLORS[s.member] || "#ccc") + "44",
                          border: `1px solid ${MEMBER_COLORS[s.member] || P.border}`,
                          color: P.text,
                        }}>
                          {s.member} {s.pct}% · {fmt(s.amount)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {expenses.length === 0 && (
              <div style={{ textAlign: "center", color: P.textLight, padding: "40px 0" }}>
                <div style={{ fontSize: 44 }}>🌷</div>
                <div style={{ marginTop: 10, fontSize: 14 }}>Sin gastos aún. ¡Agregá el primero!</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════ ADD ══════════════ */}
      {view === "add" && (
        <div style={{ padding: "20px" }}>
          <div style={{ fontSize: 19, fontWeight: 700, color: P.accent, marginBottom: 20 }}>🌸 Nuevo gasto</div>

          <label style={labelStyle}>Monto</label>
          <input type="number" placeholder="0" value={form.amount}
            onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
            style={{ ...inputStyle, fontSize: 34, fontWeight: 800, color: P.accent }} />

          <label style={labelStyle}>Descripción (opcional)</label>
          <input type="text" placeholder="ej: supermercado" value={form.description}
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            style={{ ...inputStyle, fontSize: 15 }} />

          <label style={labelStyle}>Categoría</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8, marginBottom: 16 }}>
            {CATEGORIES.map(cat => (
              <button key={cat.id} onClick={() => setForm(f => ({ ...f, category: cat.id }))} style={{
                background: form.category === cat.id ? cat.color + "99" : P.bgCard,
                border: `1.5px solid ${form.category === cat.id ? cat.color : P.border}`,
                color: P.text, borderRadius: 10, padding: "8px 12px", cursor: "pointer",
                fontSize: 13, fontWeight: form.category === cat.id ? 700 : 400,
                fontFamily: "inherit", transition: "all 0.15s",
              }}>{cat.emoji} {cat.label}</button>
            ))}
          </div>

          <label style={labelStyle}>¿Quién pagó?</label>
          <div style={{ display: "flex", gap: 7, marginTop: 8, marginBottom: 16, flexWrap: "wrap" }}>
            {MEMBERS.map(m => (
              <button key={m} onClick={() => setForm(f => ({ ...f, paidBy: m }))} style={{
                background: form.paidBy === m ? (MEMBER_COLORS[m] || P.accentLight) + "77" : P.bgCard,
                border: `1.5px solid ${form.paidBy === m ? (MEMBER_COLORS[m] || P.accentLight) : P.border}`,
                color: form.paidBy === m ? P.text : P.textMid,
                borderRadius: 10, padding: "8px 12px", cursor: "pointer", fontSize: 13,
                fontFamily: "inherit", transition: "all 0.15s",
                fontWeight: form.paidBy === m ? 700 : 400,
              }}>{m}</button>
            ))}
          </div>

          {/* ── DIVISIÓN ── */}
          <label style={labelStyle}>División del gasto</label>
          <div style={{
            background: P.bgCard, border: `1.5px solid ${P.border}`,
            borderRadius: 14, padding: "14px", marginTop: 8, marginBottom: 16,
          }}>
            <div style={{ fontSize: 12, color: P.textMid, marginBottom: 12 }}>
              Activá las personas que comparten este gasto y ajustá el porcentaje de cada una.
            </div>

            {MEMBERS.map(m => {
              const isOn      = splits[m].on;
              const pct       = splits[m].pct;
              const amount    = parseFloat(form.amount) || 0;
              const mAmount   = parseFloat((amount * pct / 100).toFixed(2));
              const mColor    = MEMBER_COLORS[m] || P.accentLight;

              return (
                <div key={m} style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "10px 10px", borderRadius: 10, marginBottom: 6,
                  background: isOn ? mColor + "22" : "#FFF8FA",
                  border: `1.5px solid ${isOn ? mColor : P.border}`,
                  transition: "all 0.15s",
                }}>

                  {/* Toggle */}
                  <button onClick={() => toggleMember(m)} style={{
                    width: 28, height: 28, borderRadius: "50%", border: "none",
                    background: isOn ? mColor : P.border,
                    color: isOn ? "#fff" : P.textLight,
                    fontSize: 14, cursor: "pointer", flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    transition: "all 0.15s",
                  }}>
                    {isOn ? "✓" : "+"}
                  </button>

                  {/* Name */}
                  <span style={{
                    flex: 1, fontSize: 14, fontWeight: isOn ? 700 : 400,
                    color: isOn ? P.text : P.textLight,
                  }}>{m}</span>

                  {/* % input — solo si está activo */}
                  {isOn && (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input
                          type="number" min="0" max="100"
                          value={pct}
                          onChange={e => changePct(m, e.target.value)}
                          style={{
                            width: 52, background: "#fff",
                            border: `1.5px solid ${mColor}`,
                            color: P.text, fontSize: 15, fontWeight: 700,
                            padding: "5px 6px", borderRadius: 8,
                            outline: "none", fontFamily: "inherit", textAlign: "center",
                          }}
                        />
                        <span style={{ fontSize: 13, color: P.textMid }}>%</span>
                      </div>

                      {/* Monto calculado */}
                      <span style={{
                        fontSize: 13, color: P.accent, fontWeight: 700,
                        minWidth: 76, textAlign: "right",
                      }}>
                        {amount > 0 ? fmt(mAmount) : "—"}
                      </span>
                    </>
                  )}
                </div>
              );
            })}

            {/* Total indicator */}
            {included.length > 0 && (
              <div style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: "9px 12px", borderRadius: 10, marginTop: 6,
                background: totalPct === 100 ? P.green + "44" : P.orange + "44",
                border: `1px solid ${totalPct === 100 ? P.green : P.orange}`,
              }}>
                <span style={{ fontSize: 12, color: P.textMid }}>Total asignado</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: totalPct === 100 ? "#4A8C6A" : "#A05000" }}>
                  {totalPct}% {totalPct === 100 ? "✓" : `(faltan ${100 - totalPct}%)`}
                </span>
              </div>
            )}

            {/* Equalizer button */}
            {included.length > 1 && totalPct !== 100 && (
              <button onClick={equalizeAll} style={{
                marginTop: 8, width: "100%", padding: "8px", borderRadius: 10,
                background: "none", border: `1px dashed ${P.accentLight}`,
                color: P.accent, fontSize: 12, cursor: "pointer", fontFamily: "inherit",
              }}>
                ↺ Distribuir en partes iguales
              </button>
            )}

            {splitError && (
              <div style={{
                marginTop: 10, fontSize: 12, color: "#C05050",
                background: "#FFDDDD", borderRadius: 8, padding: "8px 12px",
              }}>
                ⚠️ {splitError}
              </div>
            )}
          </div>

          <label style={labelStyle}>Fecha</label>
          <input type="date" value={form.date}
            onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
            style={{ ...inputStyle, fontSize: 15, marginBottom: 24 }} />

          <button onClick={addExpense} disabled={saving || !form.amount} style={{
            width: "100%", padding: "16px", borderRadius: 14, border: "none",
            background: form.amount ? `linear-gradient(135deg, ${P.accent}, ${P.accentLight})` : P.border,
            color: form.amount ? "#FFF" : P.textLight,
            fontSize: 16, fontWeight: 700, cursor: form.amount ? "pointer" : "default",
            fontFamily: "inherit", transition: "all 0.2s",
            boxShadow: form.amount ? `0 4px 16px ${P.accentLight}88` : "none",
          }}>
            {saving ? "Guardando..." : "Guardar gasto 🌸"}
          </button>
        </div>
      )}

      {/* ══════════════ HISTORY ══════════════ */}
      {view === "history" && (
        <div style={{ padding: "20px" }}>
          <div style={{ fontSize: 19, fontWeight: 700, color: P.accent, marginBottom: 16 }}>📋 Historial</div>

          <div style={{ display: "flex", gap: 8, marginBottom: 16, overflowX: "auto", paddingBottom: 4 }}>
            <select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={{
              background: P.bgCard, border: `1px solid ${P.border}`, color: P.text,
              borderRadius: 10, padding: "8px 12px", fontSize: 13, outline: "none", fontFamily: "inherit",
            }}>
              <option value="all">Todas las categorías</option>
              {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.label}</option>)}
            </select>
            <select value={filterMember} onChange={e => setFilterMember(e.target.value)} style={{
              background: P.bgCard, border: `1px solid ${P.border}`, color: P.text,
              borderRadius: 10, padding: "8px 12px", fontSize: 13, outline: "none", fontFamily: "inherit",
            }}>
              <option value="all">Todos</option>
              {MEMBERS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          {filtered.map(e => {
            const cat = CATEGORIES.find(c => c.id === e.category);
            return (
              <div key={e.id} style={{
                padding: "12px 14px", background: P.bgCard, borderRadius: 12, marginBottom: 8,
                border: `1px solid ${P.border}`,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{
                      fontSize: 20, background: cat?.color + "66", borderRadius: 10,
                      width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center",
                    }}>{cat?.emoji}</span>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{e.description}</div>
                      <div style={{ fontSize: 11, color: P.textLight }}>Pagó {e.paidBy} · {fmtDate(e.date)}</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 700, color: P.accent, fontSize: 15 }}>{fmt(e.amount)}</span>
                    <button onClick={() => deleteExpense(e.id)} style={{
                      background: "none", border: "none", color: P.textLight,
                      cursor: "pointer", fontSize: 16, padding: 4,
                    }}>✕</button>
                  </div>
                </div>
                {e.splitDetail?.length > 0 && (
                  <div style={{ display: "flex", gap: 5, marginTop: 8, flexWrap: "wrap" }}>
                    {e.splitDetail.map(s => (
                      <span key={s.member} style={{
                        fontSize: 11, padding: "3px 9px", borderRadius: 20,
                        background: (MEMBER_COLORS[s.member] || "#ccc") + "44",
                        border: `1px solid ${MEMBER_COLORS[s.member] || P.border}`,
                        color: P.text,
                      }}>
                        {s.member} {s.pct}% · {fmt(s.amount)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div style={{ textAlign: "center", color: P.textLight, padding: "40px 0" }}>
              <div style={{ fontSize: 44 }}>🌷</div>
              <div style={{ marginTop: 10, fontSize: 14 }}>Sin resultados</div>
            </div>
          )}
        </div>
      )}

      {/* ── Bottom Nav ── */}
      <div style={{
        position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
        width: "100%", maxWidth: 480, background: P.bgNav,
        borderTop: `1.5px solid ${P.border}`, display: "flex", padding: "8px 0",
        boxShadow: `0 -4px 16px ${P.accentLight}22`,
      }}>
        {[
          { id: "dashboard", label: "Inicio",    icon: "🏠" },
          { id: "add",       label: "Agregar",   icon: "🌸" },
          { id: "history",   label: "Historial", icon: "📋" },
        ].map(nav => (
          <button key={nav.id} onClick={() => setView(nav.id)} style={{
            flex: 1, background: "none", border: "none",
            color: view === nav.id ? P.accent : P.textLight,
            cursor: "pointer", padding: "8px 0",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
            fontFamily: "inherit",
          }}>
            <span style={{ fontSize: 22 }}>{nav.icon}</span>
            <span style={{ fontSize: 10, fontWeight: view === nav.id ? 700 : 400 }}>{nav.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

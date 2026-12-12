// Funções de apoio — mesmas regras da versão desktop (tabela_dinamica.py).

export const NOMES_MESES = ["", "Janeiro", "Fevereiro", "Março", "Abril", "Maio",
  "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

const fmtNum = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

/** -1234.5 → "-R$ 1.234,50" (igual ao desktop). */
export function fmtValor(v) {
  v = Number(v) || 0;
  return (v < 0 ? "-" : "") + "R$ " + fmtNum.format(Math.abs(v));
}

export function corValor(v) {
  v = Number(v) || 0;
  return v < 0 ? "neg" : v > 0 ? "pos" : "zero";
}

/** Número sem "R$" (tabelas largas no celular): -1234.5 → "-1.234,50". */
export function fmtNumero(v) {
  v = Number(v) || 0;
  return (v < 0 ? "-" : "") + fmtNum.format(Math.abs(v));
}

/** 12.345 → "12,35%". */
export function fmtPct(v, casas = 2) {
  return (Number(v) || 0).toFixed(casas).replace(".", ",") + "%";
}

export const MESES_CURTOS = ["", "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

/** Texto → número, aceitando "1.234,56", "1,234.56", "R$ 10,5", "-3". */
export function parseValor(raw) {
  let s = String(raw ?? "").trim().replace(/[R$\s]/g, "");
  if (!s) return 0;
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`Valor inválido: ${raw}`);
  return n;
}

function dataValida(a, m, d, h = 0, mi = 0, s = 0) {
  if (m < 1 || m > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return false;
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Lê "dd/mm/aaaa [hh:mm[:ss]]" ou "aaaa-mm-dd [hh:mm[:ss]]".
 * Retorna {a, m, d, h, mi, s, temHora} ou null.
 */
export function parseData(txt) {
  txt = String(txt ?? "").trim();
  let r = txt.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  let p = null;
  if (r) p = { d: +r[1], m: +r[2], a: +r[3], h: +(r[4] || 0), mi: +(r[5] || 0), s: +(r[6] || 0), temHora: !!r[4] };
  else {
    r = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (r) p = { a: +r[1], m: +r[2], d: +r[3], h: +(r[4] || 0), mi: +(r[5] || 0), s: +(r[6] || 0), temHora: !!r[4] };
  }
  if (!p || !dataValida(p.a, p.m, p.d, p.h, p.mi, p.s)) return null;
  return p;
}

const z = (n) => String(n).padStart(2, "0");

/** Monta o texto no padrão do desktop: dd/mm/aaaa, dd/mm/aaaa hh:mm ou com :ss. */
export function montarData(p) {
  const base = `${z(p.d)}/${z(p.m)}/${p.a}`;
  if (!p.h && !p.mi && !p.s) return base;
  if (p.s) return `${base} ${z(p.h)}:${z(p.mi)}:${z(p.s)}`;
  return `${base} ${z(p.h)}:${z(p.mi)}`;
}

/** Número de série do Excel (dias desde 30/12/1899) → partes da data, sem fuso. */
export function dataDoExcel(serial) {
  const seg = Math.round((serial - 25569) * 86400);
  const dt = new Date(seg * 1000);
  return {
    a: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(),
    h: dt.getUTCHours(), mi: dt.getUTCMinutes(), s: dt.getUTCSeconds(), temHora: true,
  };
}

/** Padroniza qualquer data importada para o formato brasileiro (como o desktop). */
export function normalizarData(raw) {
  if (raw == null) return "";
  if (typeof raw === "number") return montarData(dataDoExcel(raw));
  const txt = String(raw).trim();
  if (!txt || ["nan", "nat", "none"].includes(txt.toLowerCase())) return "";
  const p = parseData(txt);
  return p ? montarData(p) : txt;
}

/** Chave numérica para ordenar por data (mais recente = maior). */
export function chaveData(reg) {
  const p = parseData(reg.Data);
  if (p) return p.a * 1e10 + p.m * 1e8 + p.d * 1e6 + p.h * 1e4 + p.mi * 100 + p.s;
  return (reg.Ano || 0) * 1e10 + (reg.Mes || 0) * 1e8;
}

/** Ordena números como números (Ano, Mês) e textos sem diferenciar maiúsculas. */
export function ordemItem(a, b) {
  const na = Number(a), nb = Number(b);
  const ea = a !== "" && Number.isFinite(na), eb = b !== "" && Number.isFinite(nb);
  if (ea && eb) return na - nb;
  if (ea) return -1;
  if (eb) return 1;
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
}

/** Para pesquisa: minúsculas e sem acentos ("Alimentação" → "alimentacao"). */
export function semAcento(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function agoraPartes() {
  const n = new Date();
  return { a: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate(), h: n.getHours(), mi: n.getMinutes(), s: 0 };
}

/** Partes da data → "aaaa-mm-dd" e "hh:mm" (campos de data/hora do celular). */
export function paraCampos(p) {
  return { data: `${p.a}-${z(p.m)}-${z(p.d)}`, hora: `${z(p.h)}:${z(p.mi)}` };
}

/** Dias entre a data p e hoje (positivo = passado). */
export function diasAteHoje(p) {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const d = new Date(p.a, p.m - 1, p.d);
  return Math.round((hoje - d) / 86400000);
}

export function rotuloMes(chave) {
  const n = parseInt(chave, 10);
  return Number.isFinite(n) && NOMES_MESES[n] ? `${n} – ${NOMES_MESES[n]}` : String(chave);
}

/** "aaaa-mm-dd" (campo de data) → número aaaammdd, para comparar com reg._dia. */
export function isoParaDia(iso) {
  const r = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return r ? +r[1] * 10000 + +r[2] * 100 + +r[3] : null;
}

export function hojeIso() {
  const n = new Date();
  return `${n.getFullYear()}-${z(n.getMonth() + 1)}-${z(n.getDate())}`;
}

/**
 * Filtra pelo período (De/Até, inclusive), como o "Filtrar por período" do
 * desktop. Lançamentos sem data reconhecível ficam de fora.
 */
export function filtrarPeriodo(regs, per) {
  if (!per || !per.ligado) return regs;
  const de = isoParaDia(per.de), ate = isoParaDia(per.ate);
  return regs.filter((r) => r._dia != null && (de == null || r._dia >= de) && (ate == null || r._dia <= ate));
}

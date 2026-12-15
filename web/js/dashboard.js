// Aba Dashboard: cartões de resumo, 3 painéis configuráveis e "Mostrar itens"
// (o que é desmarcado some da Dashboard inteira — igual à versão desktop).

import * as db from "./db.js";
import { NOMES_MESES, fmtValor, corValor, ordemItem, esc, rotuloMes, filtrarPeriodo } from "./util.js";
import { preencherSelect, lerConfig, gravarConfig, ligarPeriodo, quandoVisivel } from "./ui.js";
import { abrirMostrar } from "./mostrar.js";

const DIMS = {
  "Categoria": "Categoria", "Sub-Categoria": "Sub_Categoria", "Transação": "Transacao",
  "Descrição": "Descricao", "Mês": "Mes", "Ano": "Ano",
};
const TEMPORAIS = new Set(["Mês", "Ano"]);
const PADRAO = {
  ano: "", mes: "",
  periodo: { ligado: false, de: "", ate: "" },
  paineis: [{ dim: "Categoria", tipo: "Saídas" }, { dim: "Sub-Categoria", tipo: "Saídas" }, { dim: "Mês", tipo: "Saídas" }],
  ocultos: {},
};
const LINHAS_INICIAIS = 8;
const num = (v) => fmtValor(v).replace("R$ ", "");   // tabela de meses: sem "R$" (cabe no celular)

let cfg;
let ocultos;                 // {dimensão: Set de itens escondidos}
let expandido = [false, false, false];
let basePeriodo = [];        // lançamentos do período (antes do "Mostrar itens")
const $ = (id) => document.getElementById(id);

export function iniciarDashboard() {
  cfg = lerConfig("fluxo.dashboard", structuredClone(PADRAO));
  const valido = (p) => p && DIMS[p.dim] && ["Saídas", "Entradas"].includes(p.tipo);
  if (!Array.isArray(cfg.paineis) || cfg.paineis.length !== 3 || !cfg.paineis.every(valido)) {
    cfg.paineis = structuredClone(PADRAO.paineis);
  }
  ocultos = {};
  for (const d of Object.keys(DIMS)) ocultos[d] = new Set((cfg.ocultos || {})[d] || []);

  $("g-ano").onchange = $("g-mes").onchange = () => {
    cfg.ano = $("g-ano").value; cfg.mes = $("g-mes").value; salvar(); desenhar();
  };
  if (!cfg.periodo || typeof cfg.periodo !== "object") cfg.periodo = { ...PADRAO.periodo };
  ligarPeriodo("g", cfg.periodo, () => { salvar(); desenhar(); });
  $("g-paineis").addEventListener("change", (ev) => {
    const el = ev.target, i = Number(el.closest(".painel").dataset.i);
    if (el.classList.contains("p-dim")) cfg.paineis[i].dim = el.value;
    if (el.classList.contains("p-tipo")) cfg.paineis[i].tipo = el.value;
    expandido[i] = false;
    salvar(); desenhar();
  });
  $("g-paineis").addEventListener("click", (ev) => {
    const painel = ev.target.closest(".painel");
    if (!painel) return;
    const i = Number(painel.dataset.i);
    if (ev.target.closest(".p-mostrar")) abrirMostrarPainel(i);
    if (ev.target.closest(".p-todos")) { expandido[i] = !expandido[i]; desenhar(); }
  });
  db.aoMudar(quandoVisivel("aba-dash", desenhar));
}

function salvar() {
  cfg.ocultos = {};
  for (const [d, s] of Object.entries(ocultos)) if (s.size) cfg.ocultos[d] = [...s].sort();
  gravarConfig("fluxo.dashboard", cfg);
}

/** Texto que identifica um item (Mês/Ano como inteiro: "10", "2026"). */
function chave(col, v) {
  if (col === "Mes" || col === "Ano") {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? String(n) : String(v ?? "");
  }
  return String(v ?? "");
}

/** Dimensões exibidas em algum painel. Só elas filtram. */
function dimsAtivas() {
  return [...new Set(cfg.paineis.map((p) => p.dim))];
}

function aplicarOcultos(regs, exceto = null) {
  const filtros = dimsAtivas()
    .filter((d) => d !== exceto && ocultos[d] && ocultos[d].size)
    .map((d) => [DIMS[d], ocultos[d]]);
  if (!filtros.length) return regs;
  return regs.filter((r) => filtros.every(([col, esc_]) => !esc_.has(chave(col, r[col]))));
}

function ocultosExistentes(d) {
  const s = ocultos[d];
  if (!s || !s.size) return new Set();
  const col = DIMS[d];
  const naBase = new Set(db.registros().map((r) => chave(col, r[col])));
  return new Set([...s].filter((x) => naBase.has(x)));
}

function desenhar() {
  const todos = db.registros();
  const anos = [...new Set(todos.map((r) => r.Ano).filter((a) => a))].sort((a, b) => b - a);
  preencherSelect($("g-ano"), [["", "Todos os anos"], ...anos.map((a) => [String(a), String(a)])], cfg.ano);
  preencherSelect($("g-mes"), [["", "Todos os meses"],
    ...NOMES_MESES.slice(1).map((n, i) => [String(i + 1), n])], cfg.mes);

  basePeriodo = filtrarPeriodo(todos.filter((r) =>
    (!$("g-ano").value || String(r.Ano) === $("g-ano").value) &&
    (!$("g-mes").value || String(r.Mes) === $("g-mes").value)), cfg.periodo);
  const regs = aplicarOcultos(basePeriodo);

  // cartões
  let ent = 0, sai = 0;
  for (const r of regs) { if (r.Valor > 0) ent += r.Valor; else sai += r.Valor; }
  const sal = ent + sai;
  $("c-ent").textContent = fmtValor(ent);
  $("c-sai").textContent = fmtValor(sai);
  $("c-sal").textContent = fmtValor(sal);
  $("c-sal").closest(".cartao").classList.toggle("negativo", sal < 0);
  $("c-qtd").textContent = String(regs.length);

  // aviso de itens ocultos
  const resumo = [];
  for (const d of dimsAtivas()) {
    const itens = [...ocultosExistentes(d)].sort(ordemItem);
    if (itens.length) resumo.push(`<b>${esc(d)}:</b> ${esc((DIMS[d] === "Mes" ? itens.map(rotuloMes) : itens).join(", "))}`);
  }
  $("g-aviso").hidden = !resumo.length;
  $("g-aviso").innerHTML = resumo.length
    ? `⚠ <b>Há itens ocultos — os totais não os incluem.</b><br><small>${resumo.join(" · ")}</small>` : "";

  // painéis
  $("g-paineis").innerHTML = cfg.paineis.map((p, i) => painelHtml(p, i, regs)).join("");

  // maior gasto único
  let maior = null;
  for (const r of regs) if (r.Valor < 0 && (!maior || r.Valor < maior.Valor)) maior = r;
  $("g-maior").innerHTML = maior
    ? `Maior gasto único: <b>${esc(maior.Data)}</b> · ${esc(maior.Categoria)} · ${esc(maior.Descricao || maior.Sub_Categoria)} · <span class="neg">${fmtValor(maior.Valor)}</span>`
    : "";
}

function painelHtml(p, i, regs) {
  const col = DIMS[p.dim];
  const temporal = TEMPORAIS.has(p.dim);
  const nOcultos = ocultosExistentes(p.dim).size;
  const titulo = temporal ? p.dim : `${p.dim} — ${p.tipo}`;
  const opDim = Object.keys(DIMS).map((d) => `<option${d === p.dim ? " selected" : ""}>${esc(d)}</option>`).join("");
  const opTipo = ["Saídas", "Entradas"].map((t) => `<option${t === p.tipo ? " selected" : ""}>${t}</option>`).join("");

  let linhas = "", total = 0;
  if (temporal) {
    const grupos = new Map();
    for (const r of regs) {
      const k = chave(col, r[col]);
      if (!k.trim()) continue;
      const g = grupos.get(k) || { ent: 0, sai: 0 };
      if (r.Valor > 0) g.ent += r.Valor; else g.sai += r.Valor;
      grupos.set(k, g);
    }
    const chaves = [...grupos.keys()].sort(ordemItem);
    total = chaves.length;
    const vis = chaves;                       // meses/anos: sempre todos
    linhas = `<li class="t-cab"><span class="nome">em R$</span><span>Entradas</span><span>Saídas</span><span>Saldo</span></li>` +
      vis.map((k) => {
        const g = grupos.get(k), s = g.ent + g.sai;
        return `<li class="t-lin"><span class="nome">${esc(col === "Mes" ? rotuloMes(k) : k)}</span>
          <span class="pos">${num(g.ent)}</span><span class="neg">${num(g.sai)}</span>
          <span class="${corValor(s)}">${num(s)}</span></li>`;
      }).join("");
  } else {
    const saida = p.tipo === "Saídas";
    const grupos = new Map();
    let base = 0;
    for (const r of regs) {
      if (saida ? r.Valor >= 0 : r.Valor <= 0) continue;
      base += Math.abs(r.Valor);
      const k = chave(col, r[col]);
      grupos.set(k, (grupos.get(k) || 0) + r.Valor);
    }
    const lista = [...grupos.entries()].filter(([k]) => k.trim())
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    total = lista.length;
    const maiorAbs = lista.length ? Math.abs(lista[0][1]) : 1;
    const vis = expandido[i] ? lista : lista.slice(0, LINHAS_INICIAIS);
    linhas = vis.map(([k, v]) => {
      const pct = base ? (Math.abs(v) / base) * 100 : 0;
      const barra = maiorAbs ? (Math.abs(v) / maiorAbs) * 100 : 0;
      return `<li class="r-lin"><i class="barra ${saida ? "neg" : "pos"}" style="width:${barra.toFixed(1)}%"></i>
        <span class="nome">${esc(col === "Mes" ? rotuloMes(k) : k)}</span>
        <span class="${corValor(v)}">${fmtValor(v)}</span><span class="pct">${pct.toFixed(1).replace(".", ",")}%</span></li>`;
    }).join("");
  }
  if (!total) linhas = `<li class="vazio">Nada para mostrar.</li>`;
  const btnTodos = !temporal && total > LINHAS_INICIAIS
    ? `<button type="button" class="p-todos">${expandido[i] ? "Ver menos" : `Ver todos (${total})`}</button>` : "";

  return `<div class="painel" data-i="${i}">
    <div class="p-cab"><h3>${esc(titulo)}</h3>
      <button type="button" class="p-mostrar${nOcultos ? " com-ocultos" : ""}">Mostrar itens${nOcultos ? ` (${nOcultos} oculto${nOcultos > 1 ? "s" : ""})` : ""} ▾</button></div>
    <div class="p-ctrl"><select class="p-dim" aria-label="Dimensão">${opDim}</select>
      ${temporal ? "" : `<select class="p-tipo" aria-label="Tipo">${opTipo}</select>`}</div>
    <ol class="p-linhas${temporal ? " temporal" : ""}">${linhas}</ol>${btnTodos}
  </div>`;
}

function abrirMostrarPainel(i) {
  const p = cfg.paineis[i];
  const col = DIMS[p.dim];
  // lista o que este painel pode mostrar: período + escolhas dos OUTROS painéis
  let base = aplicarOcultos(basePeriodo, p.dim);
  if (!TEMPORAIS.has(p.dim)) base = base.filter((r) => (p.tipo === "Saídas" ? r.Valor < 0 : r.Valor > 0));
  const visiveis = [...new Set(base.map((r) => chave(col, r[col])))].sort(ordemItem);
  const vSet = new Set(visiveis);
  const fora = [...ocultosExistentes(p.dim)].filter((x) => !vSet.has(x)).sort(ordemItem);
  const outros = dimsAtivas().some((d) => d !== p.dim && ocultos[d] && ocultos[d].size);
  abrirMostrar({
    nome: p.dim,
    dica: "Vale para a Dashboard inteira (cartões e painéis)." +
      (outros ? "<br>Listando só o que sobra com as escolhas dos outros painéis." : ""),
    visiveis, ocultos: fora, escondidos: ocultos[p.dim],
    aoMudar: () => { salvar(); desenhar(); },
    rotulo: col === "Mes" ? rotuloMes : null,
  });
}

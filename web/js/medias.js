// Aba Médias — mesmas contas da versão desktop (AbaTendencias):
// saldo médio por período (mês ou ano), simulação de meta e a média dos
// itens escolhidos em Categoria, Sub-Categoria e Transação.

import * as db from "./db.js";
import { NOMES_MESES, fmtValor, corValor, ordemItem, esc, rotuloMes, filtrarPeriodo } from "./util.js";
import { preencherSelect, lerConfig, gravarConfig, ligarPeriodo, quandoVisivel } from "./ui.js";
import { abrirMostrar } from "./mostrar.js";

const PAINEIS = [["Categoria", "Categoria"], ["Sub-Categoria", "Sub_Categoria"], ["Transação", "Transacao"]];
const PADRAO = {
  ano: "", mes: "", gran: "Mês",
  periodo: { ligado: false, de: "", ate: "" },
  escolhidos: { Categoria: [], Sub_Categoria: [], Transacao: [] },
};

let cfg;
let escolhidos;          // {coluna: Set dos itens marcados}
const $ = (id) => document.getElementById(id);

export function iniciarMedias() {
  cfg = lerConfig("fluxo.medias", structuredClone(PADRAO));
  if (!cfg.periodo || typeof cfg.periodo !== "object") cfg.periodo = { ...PADRAO.periodo };
  escolhidos = {};
  for (const [, col] of PAINEIS) escolhidos[col] = new Set((cfg.escolhidos || {})[col] || []);
  $("m-gran").value = cfg.gran === "Ano" ? "Ano" : "Mês";

  $("m-ano").onchange = $("m-mes").onchange = $("m-gran").onchange = () => {
    cfg.ano = $("m-ano").value; cfg.mes = $("m-mes").value; cfg.gran = $("m-gran").value;
    salvar(); desenhar();
  };
  // simulação: não é guardada (começa sempre em 0, como no desktop)
  $("m-fat").oninput = $("m-desp").oninput = desenhar;
  ligarPeriodo("m", cfg.periodo, () => { salvar(); desenhar(); });

  $("m-paineis").addEventListener("click", (ev) => {
    const b = ev.target.closest(".p-escolher");
    if (b) abrirEscolha(Number(b.closest(".painel").dataset.i));
  });
  db.aoMudar(quandoVisivel("aba-medias", desenhar));
}

function salvar() {
  cfg.escolhidos = {};
  for (const [col, s] of Object.entries(escolhidos)) cfg.escolhidos[col] = [...s].sort(ordemItem);
  gravarConfig("fluxo.medias", cfg);
}

const pct = (id) => {
  const v = parseFloat(String($(id).value).replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};

/**
 * Nº de períodos pelos DIAS CORRIDOS entre o primeiro e o último lançamento:
 * dias/30,417 (mês) ou dias/365,25 (ano). Menos de 1 = projeção.
 */
function qtePeriodos(regs) {
  let min = Infinity, max = -Infinity;
  for (const r of regs) {
    if (r._ts == null) continue;
    if (r._ts < min) min = r._ts;
    if (r._ts > max) max = r._ts;
  }
  if (min === Infinity) return 0;
  const dias = Math.max(1, Math.floor((max - min) / 86400000) + 1);
  return dias / (cfg.gran === "Ano" ? 365.25 : 30.417);
}

function desenhar() {
  const todos = db.registros();
  const anos = [...new Set(todos.map((r) => r.Ano).filter((a) => a))].sort((a, b) => a - b);
  preencherSelect($("m-ano"), [["", "Todos os anos"], ...anos.map((a) => [String(a), String(a)])], cfg.ano);
  preencherSelect($("m-mes"), [["", "Todos os meses"],
    ...NOMES_MESES.slice(1).map((n, i) => [String(i + 1), n])], cfg.mes);

  const regs = filtrarPeriodo(todos.filter((r) =>
    (!$("m-ano").value || String(r.Ano) === $("m-ano").value) &&
    (!$("m-mes").value || String(r.Mes) === $("m-mes").value)), cfg.periodo);
  const n = qtePeriodos(regs);
  const unidade = cfg.gran === "Ano" ? "ano" : "mês";

  // saldo médio (com a simulação sobre faturamento e despesas)
  let fat = 0, desp = 0;
  for (const r of regs) { if (r.Valor > 0) fat += r.Valor; else if (r.Valor < 0) desp += r.Valor; }
  const f = pct("m-fat") / 100, d = pct("m-desp") / 100;
  const media = n ? (fat * (1 + f) + desp * (1 + d)) / n : 0;
  $("m-saldo").textContent = `${fmtValor(media)} por ${unidade}`;
  $("m-destaque").classList.toggle("negativo", media < 0);
  const sim = $("m-sim");
  sim.hidden = !(f || d);
  if (f || d) {
    const real = n ? (fat + desp) / n : 0;
    const sinal = (v) => (v >= 0 ? "+" : "") + v.toFixed(2).replace(".", ",") + "%";
    sim.textContent = `simulação (faturamento ${sinal(f * 100)}, despesas ${sinal(d * 100)}) · ` +
      `saldo real: ${fmtValor(real)} por ${unidade}`;
    $("m-resumo-sim").textContent = `faturamento ${sinal(f * 100)} · despesas ${sinal(d * 100)}`;
  } else {
    $("m-resumo-sim").textContent = "";
  }

  const aviso = $("m-previsao");
  aviso.hidden = !(n > 0 && n < 1);
  if (!aviso.hidden) {
    const um = cfg.gran === "Ano" ? "um ano" : "um mês";
    aviso.textContent = `⚠ Há menos de ${um} de dados: os valores são uma projeção ` +
      `(estimativa para ${um} inteiro, mantido o ritmo atual).`;
  }

  // painéis
  $("m-paineis").innerHTML = PAINEIS.map(([nome, col], i) => {
    const sel = escolhidos[col];
    const lista = regs.filter((r) => sel.has(String(r[col] ?? "")));
    const total = lista.reduce((s, r) => s + r.Valor, 0);
    const m = n ? total / n : 0;
    const nomes = [...sel].sort(ordemItem);
    const texto = nomes.length
      ? `<b>${nomes.length}</b> escolhido${nomes.length > 1 ? "s" : ""}: ${esc(nomes.join(", "))}`
      : "Nenhum item escolhido — toque em <b>Escolher itens</b>.";
    return `<div class="painel m-painel" data-i="${i}">
      <div class="p-cab"><h3>${esc(nome)}</h3>
        <button type="button" class="p-escolher">Escolher itens ▾</button></div>
      <div class="m-res"><small>Média por ${unidade}</small>
        <b class="${corValor(m)}">${fmtValor(m)}</b>
        <small>Total no período: ${fmtValor(total)}</small></div>
      <p class="m-sel">${texto}</p>
    </div>`;
  }).join("");
}

function abrirEscolha(i) {
  const [nome, col] = PAINEIS[i];
  // como no desktop: a lista traz todos os itens da base (sem os em branco)
  const itens = [...new Set(db.registros().map((r) => String(r[col] ?? "")).filter((v) => v.trim()))].sort(ordemItem);
  abrirMostrar({
    nome, titulo: "Escolher itens",
    dicaBase: "Marque os itens que entram na média deste painel.",
    visiveis: itens, ocultos: [], marcados: escolhidos[col],
    aoMudar: () => { salvar(); desenhar(); },
    rotulo: col === "Mes" ? rotuloMes : null,
  });
}

// Aba Tabela Dinâmica — mesmas contas da versão desktop (AbaPivot):
// Linha 1 (grupo), Linha 2 (subgrupo), Colunas, Agregar, Total Geral, %,
// Filtros de Relatório e "Mostrar itens" nas duas linhas.

import * as db from "./db.js";
import {
  NOMES_MESES, MESES_CURTOS, fmtNumero, fmtPct, corValor, ordemItem, esc, rotuloMes,
  filtrarPeriodo,
} from "./util.js";
import { preencherSelect, lerConfig, gravarConfig, ligarPeriodo, quandoVisivel, toast } from "./ui.js";
import { abrirMostrar } from "./mostrar.js";

const DIMS = ["Ano", "Mes", "Categoria", "Sub_Categoria", "Transacao", "Descricao"];
const NOME_DIM = {
  Ano: "Ano", Mes: "Mês", Categoria: "Categoria", Sub_Categoria: "Sub-Categoria",
  Transacao: "Transação", Descricao: "Descrição",
};
const AGGS = [["sum", "Soma"], ["count", "Contagem"], ["mean", "Média"], ["min", "Mínimo"], ["max", "Máximo"]];
const NENHUMA = "";
const TODOS = "__todos__";            // valor da opção "(todos)" nos filtros
const PADRAO = {
  l1: "Categoria", l2: "Descricao", col: "Mes", agg: "sum", total: true, pct: false,
  valores: "todos", ano: TODOS, mes: TODOS, cat: TODOS, sub: TODOS, tran: TODOS,
  periodo: { ligado: false, de: "", ate: "" },
  excluidos1: [], excluidos2: [], expandidos: [], sortCol: null, sortDesc: true,
};

let cfg;
let excl1, excl2, expandidos;
let ultimo = null;        // última tabela montada (para o Excel)
const $ = (id) => document.getElementById(id);

export function iniciarPivot() {
  cfg = lerConfig("fluxo.pivot", structuredClone(PADRAO));
  if (!cfg.periodo || typeof cfg.periodo !== "object") cfg.periodo = { ...PADRAO.periodo };
  excl1 = new Set(cfg.excluidos1 || []);
  excl2 = new Set(cfg.excluidos2 || []);
  expandidos = new Set(cfg.expandidos || []);

  const dims = DIMS.map((d) => [d, NOME_DIM[d]]);
  preencherSelect($("t-l1"), dims, cfg.l1);
  preencherSelect($("t-l2"), [[NENHUMA, "(nenhuma)"], ...dims], cfg.l2);
  preencherSelect($("t-col"), [[NENHUMA, "(nenhuma)"], ...dims], cfg.col);
  preencherSelect($("t-agg"), AGGS, cfg.agg);
  $("t-total").checked = !!cfg.total;
  $("t-pct").checked = !!cfg.pct;
  for (const r of document.querySelectorAll('input[name="t-val"]')) r.checked = r.value === cfg.valores;

  const mudou = () => { lerTela(); desenhar(); };
  for (const id of ["t-l1", "t-l2", "t-col", "t-agg", "t-total", "t-pct", "t-ano", "t-mes", "t-cat", "t-sub", "t-tran"]) {
    $(id).addEventListener("change", mudou);
  }
  for (const r of document.querySelectorAll('input[name="t-val"]')) r.addEventListener("change", mudou);
  ligarPeriodo("t", cfg.periodo, desenhar);
  $("t-limpar").onclick = () => {
    for (const id of ["t-ano", "t-mes", "t-cat", "t-sub", "t-tran"]) $(id).value = TODOS;
    document.querySelector('input[name="t-val"][value="todos"]').checked = true;
    cfg.periodo.ligado = false;
    ligarPeriodo("t", cfg.periodo, desenhar);
    mudou();
  };
  $("t-m1").onclick = () => abrirMostrarLinha(1);
  $("t-m2").onclick = () => abrirMostrarLinha(2);
  $("t-exp").onclick = () => { if (ultimo) { for (const g of ultimo.grupos) expandidos.add(g.chave); salvar(); desenhar(); } };
  $("t-rec").onclick = () => { if (ultimo) { for (const g of ultimo.grupos) expandidos.delete(g.chave); salvar(); desenhar(); } };
  $("t-excel").onclick = exportarExcel;

  // cabeçalho: ordenar; linha de grupo: abrir/fechar os subgrupos
  $("t-tabela").addEventListener("click", (ev) => {
    const th = ev.target.closest("thead th[data-c]");
    if (th) {
      const c = Number(th.dataset.c);
      if (cfg.sortCol === c) cfg.sortDesc = !cfg.sortDesc;
      else { cfg.sortCol = c; cfg.sortDesc = true; }       // nova coluna: maior → menor
      salvar(); desenhar();
      return;
    }
    const tr = ev.target.closest("tr.grupo[data-g]");
    if (tr && tr.classList.contains("tem-sub")) {
      const g = tr.dataset.g;
      if (expandidos.has(g)) expandidos.delete(g); else expandidos.add(g);
      salvar();
      const aberto = expandidos.has(g);
      tr.classList.toggle("aberto", aberto);
      let prox = tr.nextElementSibling;
      while (prox && prox.classList.contains("sub")) { prox.hidden = !aberto; prox = prox.nextElementSibling; }
    }
  });

  db.aoMudar(quandoVisivel("aba-pivot", desenhar));
}

function lerTela() {
  cfg.l1 = $("t-l1").value; cfg.l2 = $("t-l2").value; cfg.col = $("t-col").value;
  cfg.agg = $("t-agg").value; cfg.total = $("t-total").checked; cfg.pct = $("t-pct").checked;
  cfg.valores = document.querySelector('input[name="t-val"]:checked').value;
  cfg.ano = $("t-ano").value; cfg.mes = $("t-mes").value;
  cfg.cat = $("t-cat").value; cfg.sub = $("t-sub").value; cfg.tran = $("t-tran").value;
}

function salvar() {
  cfg.excluidos1 = [...excl1]; cfg.excluidos2 = [...excl2]; cfg.expandidos = [...expandidos];
  gravarConfig("fluxo.pivot", cfg);
}

/** Texto do item (Mês/Ano como inteiro). null = sem valor (fica fora dos grupos). */
function chave(col, v) {
  if (v == null) return null;
  if (col === "Mes" || col === "Ano") {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? String(n) : null;
  }
  return String(v);
}
const rotuloItem = (col, k) => (col === "Mes" ? rotuloMes(k) : (k.trim() ? k : "(em branco)"));
const rotuloColuna = (col, k) => (col === "Mes" && MESES_CURTOS[+k] ? MESES_CURTOS[+k] : rotuloItem(col, k));

/** Listas dos Filtros de Relatório (todas as opções da base, como o desktop). */
function atualizarFiltros(todos) {
  const distintos = (col) => [...new Set(todos.map((r) => chave(col, r[col])).filter((v) => v != null))].sort(ordemItem);
  const ops = (vals, rot = (v) => rotuloItem("", v)) => [[TODOS, "(todos)"], ...vals.map((v) => [v, rot(v)])];
  preencherSelect($("t-ano"), ops(distintos("Ano"), String), cfg.ano);
  preencherSelect($("t-mes"), ops(NOMES_MESES.slice(1).map((_, i) => String(i + 1)), rotuloMes), cfg.mes);
  preencherSelect($("t-cat"), ops(distintos("Categoria")), cfg.cat);
  preencherSelect($("t-sub"), ops(distintos("Sub_Categoria")), cfg.sub);
  preencherSelect($("t-tran"), ops(distintos("Transacao")), cfg.tran);
  lerTela();
}

/** Ano, Mês, Categoria, Transação, Sub-Categoria, período e positivos/negativos. */
function aplicarFiltrosRelatorio(regs) {
  const igual = (col, sel) => (r) => sel === TODOS || chave(col, r[col]) === sel;
  const filtros = [
    igual("Ano", cfg.ano), igual("Mes", cfg.mes), igual("Categoria", cfg.cat),
    igual("Transacao", cfg.tran), igual("Sub_Categoria", cfg.sub),
  ];
  if (cfg.valores === "pos") filtros.push((r) => r.Valor > 0);
  if (cfg.valores === "neg") filtros.push((r) => r.Valor < 0);
  return filtrarPeriodo(regs.filter((r) => filtros.every((f) => f(r))), cfg.periodo);
}

function agregar(vals) {
  if (!vals.length) return 0;
  switch (cfg.agg) {
    case "count": return vals.length;
    case "mean": return vals.reduce((s, v) => s + v, 0) / vals.length;
    case "min": return Math.min(...vals);
    case "max": return Math.max(...vals);
    default: return vals.reduce((s, v) => s + v, 0);
  }
}

/** Monta os números da tabela (sem HTML) — usado na tela e no Excel. */
function montar() {
  const todos = db.registros();
  atualizarFiltros(todos);
  let regs = aplicarFiltrosRelatorio(todos);
  const { l1, l2, col } = cfg;
  if (excl1.size) regs = regs.filter((r) => !excl1.has(String(chave(l1, r[l1]))));
  if (l2 && excl2.size) regs = regs.filter((r) => !excl2.has(String(chave(l2, r[l2]))));
  if (!regs.length) return null;

  const colVals = col ? [...new Set(regs.map((r) => chave(col, r[col])).filter((v) => v != null))].sort(ordemItem) : [];
  const porColuna = (lista) => {
    if (!col) return [];
    const m = new Map();
    for (const r of lista) {
      const k = chave(col, r[col]);
      if (k == null) continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r.Valor);
    }
    return colVals.map((cv) => agregar(m.get(cv) || []));
  };
  const valores = (lista) => lista.map((r) => r.Valor);

  // os totais aplicam a MESMA agregação sobre os lançamentos (não somam subtotais)
  const mapa = new Map();
  for (const r of regs) {
    const g = chave(l1, r[l1]);
    if (g == null) continue;
    if (!mapa.has(g)) mapa.set(g, []);
    mapa.get(g).push(r);
  }
  const grupos = [...mapa.keys()].sort(ordemItem).map((g) => {
    const lista = mapa.get(g);
    const subs = [];
    if (l2) {
      const m2 = new Map();
      for (const r of lista) {
        const sg = chave(l2, r[l2]);
        if (sg == null) continue;
        if (!m2.has(sg)) m2.set(sg, []);
        m2.get(sg).push(r);
      }
      for (const sg of [...m2.keys()].sort(ordemItem)) {
        const l = m2.get(sg);
        subs.push({ chave: sg, cols: porColuna(l), total: agregar(valores(l)) });
      }
    }
    return { chave: g, cols: porColuna(lista), total: agregar(valores(lista)), subs };
  });

  // ordenação pelo cabeçalho (0 = rótulo, último = Total Geral)
  const nCols = colVals.length || 1;
  if (cfg.sortCol != null && cfg.sortCol > nCols + 1) cfg.sortCol = null;
  if (cfg.sortCol != null) {
    const sc = cfg.sortCol, sinal = cfg.sortDesc ? -1 : 1;
    const valor = (x) => (sc === nCols + 1 ? x.total : col ? x.cols[sc - 1] : x.total);
    const cmp = sc === 0 ? (a, b) => sinal * ordemItem(a.chave, b.chave) : (a, b) => sinal * (valor(a) - valor(b));
    grupos.sort(cmp);
    for (const g of grupos) g.subs.sort(cmp);
  }

  return {
    l1, l2, col, colVals, grupos, registros: regs.length,
    totalCols: porColuna(regs), totalGeral: agregar(valores(regs)),
  };
}

function desenhar() {
  ultimo = montar();
  atualizarBotoes();
  resumoConfig();
  const tab = $("t-tabela");
  if (!ultimo) {
    tab.innerHTML = "";
    $("t-status").textContent = db.registros().length
      ? "Nenhum dado para os filtros selecionados."
      : "Nenhum lançamento ainda.";
    salvar();
    return;
  }
  const t = ultimo;
  const pct = cfg.pct, contagem = cfg.agg === "count";
  const base = Math.abs(t.totalGeral) || 1;
  const fmt = (v, totalGeral = false) => {
    if (pct) return totalGeral ? "100,00%" : fmtPct((v / base) * 100);
    return contagem ? String(v) : fmtNumero(v);
  };
  const td = (v, totalGeral = false) => `<td class="${corValor(v)}">${fmt(v, totalGeral)}</td>`;
  const seta = (c) => (cfg.sortCol === c ? (cfg.sortDesc ? " ▼" : " ▲") : "");

  const cab = [`${NOME_DIM[t.l1]}${t.l2 ? ` / ${NOME_DIM[t.l2]}` : ""}`,
    ...(t.col ? t.colVals.map((cv) => rotuloColuna(t.col, cv)) : [pct ? "%" : "Valor"]), "Total Geral"];
  let html = `<thead><tr>${cab.map((h, c) => `<th data-c="${c}"${cfg.sortCol === c ? ' class="ordenado"' : ""}>${esc(h)}${seta(c)}</th>`).join("")}</tr></thead><tbody>`;
  const celulas = (x, ehTotalGeral) =>
    (t.col ? x.cols.map((v) => td(v)).join("") : td(x.total)) + td(x.total, ehTotalGeral);

  for (const g of t.grupos) {
    const temSub = g.subs.length > 0;
    const aberto = temSub && expandidos.has(g.chave);
    html += `<tr class="grupo${temSub ? " tem-sub" : ""}${aberto ? " aberto" : ""}" data-g="${esc(g.chave)}">
      <th>${temSub ? '<span class="seta" aria-hidden="true"></span>' : ""}${esc(rotuloItem(t.l1, g.chave))}</th>
      ${celulas(g, pct && g.total === t.totalGeral)}</tr>`;
    for (const s of g.subs) {
      html += `<tr class="sub"${aberto ? "" : " hidden"}><th>${esc(rotuloItem(t.l2, s.chave))}</th>${celulas(s, false)}</tr>`;
    }
  }
  if (cfg.total) {
    html += `<tr class="total"><th>Total Geral</th>${celulas({ cols: t.totalCols, total: t.totalGeral }, pct)}</tr>`;
  }
  tab.innerHTML = html + "</tbody>";
  tab.classList.toggle("sem-colunas", !t.col);

  const nomeAgg = AGGS.find(([v]) => v === cfg.agg)[1].toLowerCase();
  $("t-status").innerHTML = `${t.grupos.length} grupo${t.grupos.length !== 1 ? "s" : ""} · ${t.registros} registros · ${nomeAgg}` +
    (pct ? " · em % do total" : contagem ? "" : " · valores em R$") +
    (t.l2 ? " — toque num grupo para abrir" : "");
  salvar();
}

/** Botões "Mostrar itens": laranja com a contagem quando há itens escondidos. */
function atualizarBotoes() {
  const todos = db.registros();
  for (const [id, campo, excl] of [["t-m1", cfg.l1, excl1], ["t-m2", cfg.l2, excl2]]) {
    const b = $(id);
    b.disabled = !campo;
    let n = 0;
    if (campo && excl.size) {
      const naBase = new Set(todos.map((r) => chave(campo, r[campo])));
      n = [...excl].filter((x) => naBase.has(x)).length;
    }
    b.classList.toggle("com-ocultos", n > 0);
    b.textContent = n ? `Mostrar itens (${n} oculto${n > 1 ? "s" : ""}) ▾` : "Mostrar itens ▾";
  }
}

function abrirMostrarLinha(linha) {
  const todos = db.registros();
  const campo1 = cfg.l1;
  const campo = linha === 1 ? campo1 : cfg.l2;
  if (!campo) return;
  const excl = linha === 1 ? excl1 : excl2;
  // lista só o que pode aparecer: Filtros de Relatório e, na Linha 2, os
  // grupos escondidos na Linha 1 (igual ao desktop)
  let base = aplicarFiltrosRelatorio(todos);
  let restrito = false;
  if (linha === 2 && excl1.size && campo1 !== campo) {
    base = base.filter((r) => !excl1.has(String(chave(campo1, r[campo1]))));
    restrito = true;
  }
  const visiveis = [...new Set(base.map((r) => chave(campo, r[campo])).filter((v) => v != null))].sort(ordemItem);
  const vSet = new Set(visiveis);
  const naBase = new Set(todos.map((r) => chave(campo, r[campo])));
  const ocultos = [...excl].filter((x) => naBase.has(x) && !vSet.has(x)).sort(ordemItem);
  abrirMostrar({
    nome: NOME_DIM[campo], visiveis, ocultos, escondidos: excl,
    dica: restrito ? "Listando só os itens dos grupos marcados na Linha 1." : "",
    aoMudar: () => { salvar(); desenhar(); },
    rotulo: (k) => rotuloItem(campo, k),
  });
}

/** Resumo nas barras recolhidas (ex.: "Categoria › Descrição · por Mês"). */
function resumoConfig() {
  const partes = [NOME_DIM[cfg.l1] + (cfg.l2 ? ` › ${NOME_DIM[cfg.l2]}` : ""), cfg.col ? `por ${NOME_DIM[cfg.col]}` : ""];
  $("t-resumo-estr").textContent = partes.filter(Boolean).join(" · ");
  const f = [];
  const sel = (id) => $(id).options[$(id).selectedIndex]?.text;
  if (cfg.ano !== TODOS) f.push(sel("t-ano"));
  if (cfg.mes !== TODOS) f.push(NOMES_MESES[+cfg.mes]);
  for (const id of ["t-cat", "t-sub", "t-tran"]) if ($(id).value !== TODOS) f.push(sel(id));
  if (cfg.valores === "pos") f.push("só positivos");
  if (cfg.valores === "neg") f.push("só negativos");
  if (cfg.periodo.ligado) f.push("período");
  $("t-resumo-flt").textContent = f.length ? f.join(" · ") : "nenhum";
  $("t-resumo-flt").classList.toggle("ativo", f.length > 0);
}

async function exportarExcel() {
  if (!ultimo) { toast("Não há tabela para exportar."); return; }
  let XLSX = window.XLSX;
  if (!XLSX) {
    await new Promise((ok, erro) => {
      const s = document.createElement("script");
      s.src = "vendor/xlsx.full.min.js"; s.onload = ok; s.onerror = erro;
      document.head.appendChild(s);
    }).catch(() => null);
    XLSX = window.XLSX;
    if (!XLSX) { alert("Não foi possível carregar o gerador de planilhas."); return; }
  }
  const t = ultimo, pct = cfg.pct, base = Math.abs(t.totalGeral) || 1;
  const cab = [`${NOME_DIM[t.l1]}${t.l2 ? ` / ${NOME_DIM[t.l2]}` : ""}`,
    ...(t.col ? t.colVals.map((cv) => (t.col === "Mes" ? NOMES_MESES[+cv] || cv : rotuloItem(t.col, cv))) : ["Valor"]), "Total Geral"];
  const linha = (rot, x, totalGeral) => {
    const nums = [...(t.col ? x.cols : [x.total]), x.total];
    return [rot, ...nums.map((v, i) => (pct ? (totalGeral && i === nums.length - 1 ? 1 : v / base) : v))];
  };
  const aoa = [cab];
  for (const g of t.grupos) {
    aoa.push(linha(rotuloItem(t.l1, g.chave), g, pct && g.total === t.totalGeral));
    for (const s of g.subs) aoa.push(linha("    " + rotuloItem(t.l2, s.chave), s, false));
  }
  if (cfg.total) aoa.push(linha("Total Geral", { cols: t.totalCols, total: t.totalGeral }, true));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const formato = pct ? "0.00%" : cfg.agg === "count" ? "0" : '"R$" #,##0.00;-"R$" #,##0.00';
  for (let r = 1; r < aoa.length; r++) {
    for (let c = 1; c < aoa[r].length; c++) {
      const cel = ws[XLSX.utils.encode_cell({ r, c })];
      if (cel && cel.t === "n") cel.z = formato;
    }
  }
  ws["!cols"] = cab.map((h, i) => ({ wch: i === 0 ? 34 : 14 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Tabela Dinâmica");
  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const n = new Date(), z = (x) => String(x).padStart(2, "0");
  const nome = `tabela_dinamica_${n.getFullYear()}${z(n.getMonth() + 1)}${z(n.getDate())}_${z(n.getHours())}${z(n.getMinutes())}.xlsx`;
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

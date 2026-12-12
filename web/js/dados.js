// Aba Dados: lista de lançamentos (com filtros) e formulário de lançar/editar.

import * as db from "./db.js";
import {
  NOMES_MESES, fmtValor, corValor, parseValor, parseData, montarData, chaveData,
  semAcento, esc, agoraPartes, paraCampos, diasAteHoje,
} from "./util.js";
import { toast, preencherSelect, lerConfig, gravarConfig } from "./ui.js";
import { config } from "./config.js";

const PASSO = 100;              // lançamentos mostrados por vez
const NOVA = "__nova__";
const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

let limite = PASSO;
let editandoId = null;
let tipoValor = "saida";
const $ = (id) => document.getElementById(id);

export function iniciarDados() {
  const cfg = lerConfig("fluxo.dados", { ano: "", mes: "" });
  $("d-ano").onchange = $("d-mes").onchange = () => { limite = PASSO; salvarFiltros(); desenhar(); };
  $("d-busca").oninput = () => { limite = PASSO; desenhar(); };
  $("d-mais").onclick = () => { limite += PASSO; desenhar(); };
  $("d-novo").onclick = () => abrirForm(null);
  $("d-lista").onclick = (ev) => {
    const li = ev.target.closest("li[data-id]");
    if (li) abrirForm(Number(li.dataset.id));
  };
  montarForm();
  atualizarFiltros(cfg);
  db.aoMudar(() => { atualizarFiltros(); desenhar(); });
  desenhar();
}

function salvarFiltros() {
  gravarConfig("fluxo.dados", { ano: $("d-ano").value, mes: $("d-mes").value });
}

function atualizarFiltros(cfg = null) {
  const anos = [...new Set(db.registros().map((r) => r.Ano).filter((a) => a))].sort((a, b) => b - a);
  preencherSelect($("d-ano"), [["", "Todos os anos"], ...anos.map((a) => [String(a), String(a)])],
    cfg ? cfg.ano : $("d-ano").value);
  preencherSelect($("d-mes"), [["", "Todos os meses"],
    ...NOMES_MESES.slice(1).map((n, i) => [String(i + 1), n])], cfg ? cfg.mes : $("d-mes").value);
}

function filtrados() {
  const ano = $("d-ano").value, mes = $("d-mes").value;
  const termos = semAcento($("d-busca").value).split(/\s+/).filter(Boolean);
  return db.registros().filter((r) => {
    if (ano && String(r.Ano) !== ano) return false;
    if (mes && String(r.Mes) !== mes) return false;
    if (termos.length) {
      const txt = semAcento(`${r.Data} ${r.Categoria} ${r.Sub_Categoria} ${r.Transacao} ${r.Descricao} ${fmtValor(r.Valor)}`);
      if (!termos.every((t) => txt.includes(t))) return false;
    }
    return true;
  });
}

function desenhar() {
  const regs = filtrados();
  const soma = regs.reduce((s, r) => s + r.Valor, 0);
  $("d-resumo").innerHTML = regs.length
    ? `${regs.length} lançamento${regs.length > 1 ? "s" : ""} · soma <b class="${corValor(soma)}">${fmtValor(soma)}</b>`
    : (db.registros().length ? "Nenhum lançamento com esses filtros."
      : "Nenhum lançamento ainda. Toque em <b>+</b> para lançar, ou traga sua base do computador na aba <b>Arquivo</b>.");

  const ordem = regs.map((r) => [chaveData(r), r]).sort((a, b) => b[0] - a[0] || b[1].id - a[1].id);
  const mostrar = ordem.slice(0, limite).map((x) => x[1]);

  // soma de cada dia (sobre todos os filtrados, não só os mostrados)
  const somaDia = new Map();
  for (const r of regs) {
    const dia = String(r.Data).slice(0, 10);
    somaDia.set(dia, (somaDia.get(dia) || 0) + r.Valor);
  }

  let html = "", diaAnt = null;
  for (const r of mostrar) {
    const dia = String(r.Data).slice(0, 10);
    if (dia !== diaAnt) {
      const p = parseData(dia);
      const sem = p ? DIAS_SEMANA[new Date(p.a, p.m - 1, p.d).getDay()] + ", " : "";
      const sd = somaDia.get(dia);
      html += `<li class="dia"><span>${esc(sem + dia)}</span><span class="${corValor(sd)}">${fmtValor(sd)}</span></li>`;
      diaAnt = dia;
    }
    const titulo = r.Descricao || r.Sub_Categoria || r.Categoria || "(sem descrição)";
    const sub = [r.Categoria, r.Sub_Categoria].filter(Boolean).join(" › ") + (r.Transacao ? ` · ${r.Transacao}` : "");
    const hora = String(r.Data).slice(11, 16);
    html += `<li data-id="${r.id}">
      <div class="l-esq"><div class="l-titulo">${esc(titulo)}</div><div class="l-sub">${esc(sub)}</div></div>
      <div class="l-dir"><div class="l-valor ${corValor(r.Valor)}">${fmtValor(r.Valor)}</div><div class="l-hora">${esc(hora)}</div></div>
    </li>`;
  }
  $("d-lista").innerHTML = html;
  const resta = ordem.length - mostrar.length;
  $("d-mais").hidden = resta <= 0;
  $("d-mais").textContent = `Mostrar mais (${resta} restantes)`;
}

// ── formulário ────────────────────────────────────────────────────────
function montarForm() {
  const f = $("f-lanc");
  for (const b of f.querySelectorAll(".tipo button")) {
    b.onclick = () => definirTipo(b.dataset.tipo);
  }
  $("f-cat").onchange = () => {
    if ($("f-cat").value === NOVA) return novoCadastro("categoria");
    opcoesSub("");
  };
  $("f-sub").onchange = () => { if ($("f-sub").value === NOVA) novoCadastro("sub"); };
  $("f-tran").onchange = () => { if ($("f-tran").value === NOVA) novoCadastro("transacao"); };
  f.addEventListener("submit", (ev) => {
    if (ev.submitter && ev.submitter.value === "cancelar") return;
    ev.preventDefault();
    salvar();
  });
  // lembra a escolha anterior, para voltar a ela se "➕ Nova…" for cancelado
  for (const s of [$("f-cat"), $("f-sub"), $("f-tran")]) {
    s.addEventListener("focus", () => { if (s.value !== NOVA) s.dataset.anterior = s.value; });
  }
  // "Enter" no valor vai para a descrição (não salva antes de conferir o resto)
  $("f-valor").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); $("f-desc").focus(); }
  });
  $("f-excluir").onclick = excluirAtual;
  $("f-duplicar").onclick = duplicarAtual;
}

function definirTipo(t) {
  tipoValor = t;
  for (const b of $("f-lanc").querySelectorAll(".tipo button")) {
    b.classList.toggle("sel", b.dataset.tipo === t);
  }
}

function opcoes(lista, atual, rotuloVazio) {
  const ops = [["", rotuloVazio], ...lista.map((n) => [n, n])];
  if (atual && !lista.includes(atual)) ops.push([atual, atual]);   // valor antigo, fora do cadastro
  ops.push([NOVA, "➕ Nova…"]);
  return ops;
}
function opcoesCat(atual) { preencherSelect($("f-cat"), opcoes(db.categorias(), atual, "(sem categoria)"), atual); }
function opcoesSub(atual) {
  const cat = $("f-cat").value;
  preencherSelect($("f-sub"), opcoes(cat && cat !== NOVA ? db.subcategorias(cat) : [], atual, "(sem sub-categoria)"), atual);
}
function opcoesTran(atual) { preencherSelect($("f-tran"), opcoes(db.transacoes(), atual, "(sem transação)"), atual); }

function novoCadastro(tipo) {
  const nomes = { categoria: "Nova categoria:", sub: "Nova sub-categoria:", transacao: "Nova transação:" };
  const sel = { categoria: $("f-cat"), sub: $("f-sub"), transacao: $("f-tran") }[tipo];
  const antes = sel.dataset.anterior || "";
  const nome = (prompt(nomes[tipo]) || "").trim();
  if (!nome) { sel.value = antes; return; }
  if (tipo === "sub" && !$("f-cat").value) {
    alert("Escolha a categoria antes de criar uma sub-categoria.");
    sel.value = antes; return;
  }
  const final = db.cadastrar(tipo === "sub" ? "subcategoria" : tipo, nome, $("f-cat").value);
  if (tipo === "categoria") { opcoesCat(final); opcoesSub(""); }
  else if (tipo === "sub") opcoesSub(final);
  else opcoesTran(final);
}

function abrirForm(id, base = null) {
  editandoId = id;
  const reg = id != null ? db.registros().find((r) => r.id === id) : base;
  const ult = reg ? null : db.ultimoLancamento();
  $("f-titulo").textContent = id != null ? "Editar lançamento" : "Novo lançamento";
  $("f-excluir").hidden = $("f-duplicar").hidden = id == null;

  const valor = reg ? reg.Valor : 0;
  definirTipo(valor > 0 ? "entrada" : "saida");
  $("f-valor").value = reg && valor ? String(Math.abs(valor).toFixed(2)).replace(".", ",") : "";

  const p = (id != null && reg && parseData(reg.Data)) || agoraPartes();
  const campos = paraCampos(p);
  $("f-data").value = campos.data;
  $("f-hora").value = campos.hora;

  const src = reg || ult || {};
  opcoesCat(src.Categoria || "");
  opcoesSub(src.Sub_Categoria || "");
  opcoesTran(src.Transacao || "");
  $("f-desc").value = reg ? reg.Descricao || "" : "";
  for (const s of [$("f-cat"), $("f-sub"), $("f-tran")]) s.dataset.anterior = s.value;
  $("dlg-lanc").showModal();
  if (id == null) setTimeout(() => $("f-valor").focus(), 50);
}

function lerForm() {
  let v;
  try { v = parseValor($("f-valor").value); } catch (_) { v = NaN; }
  if (!Number.isFinite(v) || v === 0) {
    alert("Informe um valor (ex.: 25,90).");
    return null;
  }
  v = Math.abs(v) * (tipoValor === "saida" ? -1 : 1);
  const [a, m, d] = ($("f-data").value || "").split("-").map(Number);
  const [h, mi] = ($("f-hora").value || "00:00").split(":").map(Number);
  if (!a || !m || !d) { alert("Informe a data."); return null; }
  const p = { a, m, d, h: h || 0, mi: mi || 0, s: 0 };
  // aviso de data longe de hoje (Configurações), como no desktop
  const dias = diasAteHoje(p), { avisoPassado, avisoFuturo } = config();
  const aviso = -dias > avisoFuturo ? `${-dias} dia(s) no futuro`
    : dias > avisoPassado ? `${dias} dia(s) no passado` : null;
  if (aviso && !confirm(`A data ${montarData({ ...p, h: 0, mi: 0 })} está a ${aviso} de hoje.\n\nTem certeza que está correta?`)) return null;
  const limpo = (s) => (s.value === NOVA ? "" : s.value);
  return {
    // sempre com hora, como o "Hoje" do desktop (hh:mm)
    Data: `${montarData({ ...p, h: 0, mi: 0 })} ${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`,
    Categoria: limpo($("f-cat")), Sub_Categoria: limpo($("f-sub")), Transacao: limpo($("f-tran")),
    Descricao: $("f-desc").value.trim(), Valor: v,
  };
}

function salvar() {
  const reg = lerForm();
  if (!reg) return;
  if (editandoId != null) {
    const antes = { ...db.registros().find((r) => r.id === editandoId) };
    const id = editandoId;
    db.atualizar(id, reg);
    toast("Lançamento atualizado.", { texto: "Desfazer", fn: () => db.atualizar(id, antes) });
  } else {
    db.inserir(reg);
    toast(`Lançamento salvo: ${fmtValor(reg.Valor)}`);
  }
  $("dlg-lanc").close();
}

function excluirAtual() {
  const reg = { ...db.registros().find((r) => r.id === editandoId) };
  db.excluir(reg.id);
  $("dlg-lanc").close();
  toast("Lançamento excluído.", { texto: "Desfazer", fn: () => db.inserir(reg, reg.id) });
}

function duplicarAtual() {
  const reg = db.registros().find((r) => r.id === editandoId);
  $("dlg-lanc").close();
  abrirForm(null, reg);   // mesmos dados, data/hora de agora
}

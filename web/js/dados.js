// Aba Dados: lista de lançamentos (com filtros) e formulário de lançar/editar.

import * as db from "./db.js";
import {
  NOMES_MESES, fmtValor, corValor, parseValor, parseData, montarData, chaveData,
  semAcento, esc, agoraPartes, paraCampos, diasAteHoje,
} from "./util.js";
import { toast, preencherSelect, lerConfig, gravarConfig } from "./ui.js";
import { config } from "./config.js";
import { exportarExcel, exportarCsv } from "./arquivo.js";
import { registrar, rotulo, acao } from "./desfazer.js";

const PASSO = 100;              // lançamentos mostrados por vez
const NOVA = "__nova__";
const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

let limite = PASSO;
let editandoId = null;
let tipoValor = "saida";
// modo "Selecionar": excluir / alterar vários de uma vez (como no desktop)
let selecionando = false;
const selecionados = new Set();
let filtradosAtuais = [];
const $ = (id) => document.getElementById(id);

export function iniciarDados() {
  const cfg = lerConfig("fluxo.dados", { ano: "", mes: "" });
  $("d-ano").onchange = $("d-mes").onchange = () => { limite = PASSO; salvarFiltros(); desenhar(); };
  $("d-busca").oninput = () => { limite = PASSO; desenhar(); };
  $("d-mais").onclick = () => { limite += PASSO; desenhar(); };
  $("d-novo").onclick = () => abrirForm(null);
  ligarLista();
  $("d-sel").onclick = () => entrarSelecao();
  $("d-fim-sel").onclick = sairSelecao;
  $("d-todos").onclick = alternarTodos;
  $("d-excluir-sel").onclick = excluirSelecionados;
  $("d-alterar").onclick = abrirLote;
  $("d-exportar").onclick = abrirExportar;
  $("e-excel").onclick = async () => { if (await exportarExcel(ordenados(filtrados()), "lancamentos")) $("dlg-exp").close(); };
  $("e-csv").onclick = () => { if (exportarCsv(ordenados(filtrados()), "lancamentos")) $("dlg-exp").close(); };
  montarForm();
  montarLote();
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

/** Mesma ordem da tela: mais recentes primeiro. */
function ordenados(regs) {
  return regs.map((r) => [chaveData(r), r]).sort((a, b) => b[0] - a[0] || b[1].id - a[1].id).map((x) => x[1]);
}

function desenhar() {
  const regs = filtrados();
  filtradosAtuais = regs;
  // na seleção só vale o que está na lista (nunca apaga o que não se vê pelo filtro)
  if (selecionando) {
    const visiveis = new Set(regs.map((r) => r.id));
    for (const id of [...selecionados]) if (!visiveis.has(id)) selecionados.delete(id);
  }
  const soma = regs.reduce((s, r) => s + r.Valor, 0);
  $("d-resumo").innerHTML = regs.length
    ? `${regs.length} lançamento${regs.length > 1 ? "s" : ""} · soma <b class="${corValor(soma)}">${fmtValor(soma)}</b>`
    : (db.registros().length ? "Nenhum lançamento com esses filtros."
      : "Nenhum lançamento ainda. Toque em <b>+</b> para lançar, ou traga sua base do computador na aba <b>Arquivo</b>.");

  const ordem = ordenados(regs);
  const mostrar = ordem.slice(0, limite);
  $("d-acoes").hidden = !regs.length || selecionando;
  $("d-dica").hidden = !regs.length || selecionando;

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
      html += `<li class="dia" data-dia="${esc(dia)}"><span>${esc(sem + dia)}</span><span class="${corValor(sd)}">${fmtValor(sd)}</span></li>`;
      diaAnt = dia;
    }
    const titulo = r.Descricao || r.Sub_Categoria || r.Categoria || "(sem descrição)";
    const sub = [r.Categoria, r.Sub_Categoria].filter(Boolean).join(" › ") + (r.Transacao ? ` · ${r.Transacao}` : "");
    const hora = String(r.Data).slice(11, 16);
    html += `<li data-id="${r.id}"${selecionados.has(r.id) ? ' class="sel"' : ""}>
      <div class="l-esq"><div class="l-titulo">${esc(titulo)}</div><div class="l-sub">${esc(sub)}</div></div>
      <div class="l-dir"><div class="l-valor ${corValor(r.Valor)}">${fmtValor(r.Valor)}</div><div class="l-hora">${esc(hora)}</div></div>
    </li>`;
  }
  $("d-lista").innerHTML = html;
  $("d-lista").classList.toggle("selecionando", selecionando);
  if (selecionando) atualizarBarra();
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
    const cat = $("f-cat").value;
    if (cat === NOVA) return novoCadastro("categoria");
    // a sub-categoria escolhida fica, se a nova categoria também tiver uma com esse nome
    const sub = $("f-sub").value;
    opcoesSub(sub && sub !== NOVA && db.subcategorias(cat).includes(sub) ? sub : "");
    lembrar($("f-cat"));
  };
  $("f-sub").onchange = () => {
    if ($("f-sub").value === NOVA) return novoCadastro("sub");
    // escolheu uma sub-categoria de outra categoria: a Categoria se ajusta sozinha.
    // A lista não é remontada agora (as setas do teclado continuam andando nela
    // na mesma ordem); a categoria escolhida volta a vir primeiro na próxima vez.
    const op = $("f-sub").selectedOptions[0];
    const cat = op ? op.dataset.cat : undefined;
    if (cat && cat !== $("f-cat").value) {
      opcoesCat(cat);
      avisarAjuste($("f-cat"));
    }
    lembrar($("f-sub"));
  };
  $("f-tran").onchange = () => {
    if ($("f-tran").value === NOVA) return novoCadastro("transacao");
    lembrar($("f-tran"));
  };
  f.addEventListener("submit", (ev) => {
    if (ev.submitter && ev.submitter.value === "cancelar") return;
    ev.preventDefault();
    salvar();
  });
  // lembra a escolha anterior, para voltar a ela se "➕ Nova…" for cancelado
  for (const s of [$("f-cat"), $("f-sub"), $("f-tran")]) {
    s.addEventListener("focus", () => lembrar(s));
  }
  // "Enter" no valor vai para a descrição (não salva antes de conferir o resto)
  $("f-valor").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); $("f-desc").focus(); }
  });
  $("f-excluir").onclick = excluirAtual;
  $("f-duplicar").onclick = duplicarAtual;
  montarSubToque();
}

// ── Sub-Categoria no celular ──────────────────────────────────────────
// Na tela de toque, a lista do próprio celular não mostra as categorias em
// negrito nem deixa procurar digitando. Lá, o campo vira um botão que abre
// uma lista do app (#dlg-sub); a escolha vai para o mesmo <select id="f-sub">
// (escondido), que continua guardando tudo e disparando o "change".
const TOQUE = matchMedia("(pointer: coarse)");

function montarSubToque() {
  const sel = $("f-sub"), botao = $("f-sub-botao"), dlg = $("dlg-sub");
  const aplicar = () => { sel.hidden = TOQUE.matches; botao.hidden = !TOQUE.matches; };
  aplicar();
  TOQUE.addEventListener("change", aplicar);
  botao.onclick = () => {
    $("sub-busca").value = "";
    desenharSubLista();
    dlg.showModal();
    $("sub-lista").scrollTop = 0;
    const atual = $("sub-lista").querySelector(".atual");
    if (atual) atual.scrollIntoView({ block: "center" });
  };
  $("sub-busca").oninput = desenharSubLista;
  $("sub-lista").onclick = (ev) => {
    const li = ev.target.closest("li[data-i]");
    if (!li) return;
    sel.selectedIndex = Number(li.dataset.i);
    dlg.close();
    sel.dispatchEvent(new Event("change"));
  };
}

/** A lista do #dlg-sub, montada a partir do <select>: categorias em negrito,
 *  filtrada pelo que foi digitado (no nome da sub-categoria ou da categoria). */
function desenharSubLista() {
  const sel = $("f-sub");
  const termos = semAcento($("sub-busca").value).split(/\s+/).filter(Boolean);
  const casa = (txt) => termos.every((t) => semAcento(txt).includes(t));
  const item = (o, classe) => `<li data-i="${o.index}" class="${classe}${o.selected ? " atual" : ""}">` +
    `${esc(o.textContent)}${o.selected ? '<span class="marca">✓</span>' : ""}</li>`;
  let html = "", achou = 0, nova = "";
  for (const el of sel.children) {
    if (el.tagName === "OPTGROUP") {
      const ops = [...el.children].filter((o) => casa(`${o.textContent} ${el.label}`));
      if (!ops.length) continue;
      achou += ops.length;
      html += `<li class="grupo">${esc(el.label)}</li>` + ops.map((o) => item(o, "no-grupo")).join("");
    } else if (el.value === NOVA) {
      nova = item(el, "nova");
    } else if (!termos.length || casa(el.textContent)) {
      if (el.value) achou++;
      html += item(el, el.value ? "" : "vazia");
    }
  }
  if (termos.length && !achou) html += `<li class="nada">Nenhuma sub-categoria encontrada.</li>`;
  $("sub-lista").innerHTML = html + nova;
}

/** O botão do celular mostra a sub-categoria escolhida no <select>. */
function mostrarSub() {
  const o = $("f-sub").selectedOptions[0];
  $("f-sub-botao").textContent = o ? o.textContent : "";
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
function opcoesCat(atual) {
  preencherSelect($("f-cat"), opcoes(db.categorias(), atual, "(sem categoria)"), atual);
  lembrar($("f-cat"));
}
/**
 * Sub-Categoria: todas as sub-categorias do cadastro, agrupadas por categoria
 * (as da categoria escolhida primeiro). Escolher uma de outro grupo ajusta a
 * Categoria (f-sub.onchange). Um nome repetido em duas categorias aparece uma
 * vez em cada grupo; cada opção sabe a sua categoria (data-cat).
 */
function opcoesSub(atual) {
  const sel = $("f-sub");
  const cat = $("f-cat").value === NOVA ? "" : $("f-cat").value;
  const grupos = new Map();
  for (const { cat: c, sub } of db.todasSubcategorias()) {
    if (!grupos.has(c)) grupos.set(c, []);
    grupos.get(c).push(sub);
  }
  const ordem = [...grupos.keys()];
  if (grupos.has(cat)) ordem.splice(ordem.indexOf(cat), 1), ordem.unshift(cat);

  const op = (v, c, t = v) => `<option value="${esc(v)}" data-cat="${esc(c)}">${esc(t)}</option>`;
  let html = `<option value="">(sem sub-categoria)</option>`;
  // valor antigo, fora do cadastro desta categoria: aparece como está, sem mudar a Categoria
  const antigo = atual && !(grupos.get(cat) || []).includes(atual);
  if (antigo) html += op(atual, cat);
  for (const c of ordem) {
    html += `<optgroup label="${esc(c)}">${grupos.get(c).map((s) => op(s, c)).join("")}</optgroup>`;
  }
  html += `<option value="${NOVA}">➕ Nova…</option>`;
  sel.innerHTML = html;

  // seleciona a opção certa (nome + categoria), não só a primeira com o mesmo nome
  sel.selectedIndex = 0;
  if (atual) {
    const alvo = [...sel.options].find((o) => o.value === atual && o.dataset.cat === cat);
    if (alvo) alvo.selected = true;
  }
  lembrar(sel);
}

/** Destaca por um instante um campo que mudou sozinho. */
function avisarAjuste(el) {
  el.classList.remove("ajustado");
  void el.offsetWidth;            // reinicia a animação
  el.classList.add("ajustado");
}
function opcoesTran(atual) {
  preencherSelect($("f-tran"), opcoes(db.transacoes(), atual, "(sem transação)"), atual);
  lembrar($("f-tran"));
}

// Guarda a escolha atual (a posição exata: na Sub-Categoria, um nome pode
// aparecer em mais de uma categoria), para voltar a ela se "➕ Nova…" for cancelado.
function lembrar(sel) {
  if (sel.value === NOVA) return;
  sel.dataset.anterior = sel.value;
  sel.dataset.anteriorIndice = String(sel.selectedIndex);
  if (sel.id === "f-sub") mostrarSub();
}
function voltar(sel) {
  const i = Number(sel.dataset.anteriorIndice);
  const o = sel.options[i];
  if (o && o.value === sel.dataset.anterior) sel.selectedIndex = i;
  else sel.value = sel.dataset.anterior || "";
  if (sel.id === "f-sub") mostrarSub();
}

function novoCadastro(tipo) {
  const nomes = { categoria: "Nova categoria:", sub: "Nova sub-categoria:", transacao: "Nova transação:" };
  const sel = { categoria: $("f-cat"), sub: $("f-sub"), transacao: $("f-tran") }[tipo];
  if (tipo === "sub" && !$("f-cat").value) {
    alert("Escolha a categoria antes de criar uma sub-categoria.");
    voltar(sel); return;
  }
  const nome = (prompt(nomes[tipo]) || "").trim();
  if (!nome) { voltar(sel); return; }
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
  if (!dataConfirmada(p)) return null;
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
    db.atualizar(editandoId, reg);
    toast("Lançamento atualizado.", acao(registrar(rotulo("alteração", [antes]), [antes], [editandoId])));
  } else {
    const id = db.inserir(reg);
    toast(`Lançamento salvo: ${fmtValor(reg.Valor)}`, acao(registrar(rotulo("inclusão", [reg]), [], [id])));
  }
  $("dlg-lanc").close();
}

function excluirAtual() {
  const id = editandoId;
  const antes = db.excluirVarios([id]);
  $("dlg-lanc").close();
  toast("Lançamento excluído.", acao(registrar(rotulo("exclusão", antes), antes, [id])));
}

function duplicarAtual() {
  const reg = db.registros().find((r) => r.id === editandoId);
  $("dlg-lanc").close();
  abrirForm(null, reg);   // mesmos dados, data/hora de agora
}

/** Aviso de data longe de hoje (limites em Configurações), como no desktop. */
function dataConfirmada(p) {
  const dias = diasAteHoje(p), { avisoPassado, avisoFuturo } = config();
  const aviso = -dias > avisoFuturo ? `${-dias} dia(s) no futuro`
    : dias > avisoPassado ? `${dias} dia(s) no passado` : null;
  return !aviso || confirm(`A data ${montarData({ ...p, h: 0, mi: 0, s: 0 })} está a ${aviso} de hoje.\n\nTem certeza que está correta?`);
}

// ── seleção de vários ─────────────────────────────────────────────────
function ligarLista() {
  const lista = $("d-lista");
  let timer = null, inicio = null, ignorarClique = false;
  const cancelar = () => { clearTimeout(timer); timer = null; };
  // tocar e segurar um lançamento também entra na seleção
  lista.addEventListener("pointerdown", (ev) => {
    ignorarClique = false;
    const li = ev.target.closest("li[data-id]");
    if (!li || selecionando || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    inicio = [ev.clientX, ev.clientY];
    timer = setTimeout(() => {
      timer = null;
      ignorarClique = true;
      if (navigator.vibrate) navigator.vibrate(20);
      entrarSelecao(Number(li.dataset.id));
    }, 550);
  });
  lista.addEventListener("pointermove", (ev) => {
    if (timer && Math.hypot(ev.clientX - inicio[0], ev.clientY - inicio[1]) > 10) cancelar();
  });
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) lista.addEventListener(t, cancelar);
  lista.addEventListener("contextmenu", (ev) => { if (ev.target.closest("li[data-id]")) ev.preventDefault(); });
  lista.addEventListener("click", (ev) => {
    if (ignorarClique) { ignorarClique = false; return; }
    const li = ev.target.closest("li[data-id]");
    if (!selecionando) { if (li) abrirForm(Number(li.dataset.id)); return; }
    if (li) {
      const id = Number(li.dataset.id);
      if (selecionados.has(id)) selecionados.delete(id); else selecionados.add(id);
      li.classList.toggle("sel", selecionados.has(id));
      atualizarBarra();
      return;
    }
    // tocar no cabeçalho do dia marca/desmarca o dia inteiro
    const dia = ev.target.closest("li.dia");
    if (dia) {
      const ids = filtradosAtuais.filter((r) => String(r.Data).slice(0, 10) === dia.dataset.dia).map((r) => r.id);
      const todos = ids.every((id) => selecionados.has(id));
      for (const id of ids) { if (todos) selecionados.delete(id); else selecionados.add(id); }
      desenhar();
    }
  });
}

function entrarSelecao(id = null) {
  selecionando = true;
  selecionados.clear();
  if (id != null) selecionados.add(id);
  $("aba-dados").classList.add("modo-sel");
  $("d-barra-sel").hidden = false;
  $("d-novo").hidden = true;
  desenhar();
}

function sairSelecao() {
  selecionando = false;
  selecionados.clear();
  $("aba-dados").classList.remove("modo-sel");
  $("d-barra-sel").hidden = true;
  $("d-novo").hidden = false;
  desenhar();
}

function atualizarBarra() {
  const n = selecionados.size;
  const soma = filtradosAtuais.reduce((s, r) => s + (selecionados.has(r.id) ? r.Valor : 0), 0);
  $("d-nsel").textContent = n ? `${n} selecionado${n > 1 ? "s" : ""}` : "Toque nos lançamentos para marcar";
  $("d-somasel").innerHTML = n ? ` · <b class="${corValor(soma)}">${fmtValor(soma)}</b>` : "";
  $("d-excluir-sel").disabled = $("d-alterar").disabled = !n;
  const tudo = filtradosAtuais.length > 0 && n === filtradosAtuais.length;
  $("d-todos").textContent = tudo ? "Nenhum" : `Todos (${filtradosAtuais.length})`;
}

function alternarTodos() {
  const tudo = selecionados.size === filtradosAtuais.length;
  selecionados.clear();
  if (!tudo) for (const r of filtradosAtuais) selecionados.add(r.id);
  desenhar();
}

function excluirSelecionados() {
  const ids = [...selecionados];
  const n = ids.length;
  if (!n) return;
  if (!confirm(n > 1 ? `Excluir ${n} lançamentos selecionados?` : "Excluir o lançamento selecionado?")) return;
  const antes = db.excluirVarios(ids);
  sairSelecao();
  toast(n > 1 ? `${n} lançamentos excluídos.` : "Lançamento excluído.",
    acao(registrar(rotulo("exclusão", antes), antes, ids)), 10000);
}

// ── alterar vários (o "Aplicar a Selecionados" do desktop) ────────────
const NOMES_CAMPOS = {
  Categoria: "Categoria", Sub_Categoria: "Sub-Categoria", Transacao: "Transação",
  Descricao: "Descrição", Data: "Data", Valor: "Valor",
};
let loteRegs = [];
const caixa = (campo) => $("l-form").querySelector(`.l-campo[data-campo="${campo}"] input[type="checkbox"]`);

function comum(campo) {
  const v = new Set(loteRegs.map((r) => r[campo] ?? ""));
  return v.size === 1 ? [...v][0] : null;
}

function marcar(campo, sim) {
  const c = caixa(campo);
  c.checked = sim;
  c.closest(".l-campo").classList.toggle("marcado", sim);
}

function montarLote() {
  const f = $("l-form");
  for (const div of f.querySelectorAll(".l-campo")) {
    const campo = div.dataset.campo;
    const c = div.querySelector('input[type="checkbox"]');
    c.addEventListener("change", () => {
      div.classList.toggle("marcado", c.checked);
      if (campo === "Categoria") loteSub();
    });
    // mexeu no campo → ele passa a ser alterado (como o desktop faz)
    for (const el of div.querySelectorAll("select, input:not([type=checkbox])")) {
      const ev = el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(ev, () => {
        if (!c.disabled && !c.checked) marcar(campo, true);
        if (campo === "Categoria") loteSub();
      });
    }
  }
  f.addEventListener("submit", (ev) => {
    if (ev.submitter && ev.submitter.value !== "aplicar") return;
    ev.preventDefault();
    aplicarLote();
  });
}

const VARIOS = "__varios__";
/** Opções de um campo do lote; `atual === null` = os selecionados têm valores diferentes. */
function opcoesLote(lista, atual, vazio) {
  const ops = [["", vazio], ...lista.map((n) => [n, n])];
  if (atual === null) ops.unshift([VARIOS, "(vários)"]);
  else if (atual && !lista.includes(atual)) ops.push([atual, atual]);
  return ops;
}

/** Sub-Categoria segue a Categoria: nova categoria → escolhe a sub dela. */
function loteSub() {
  const mudaCat = caixa("Categoria").checked;
  const catComum = comum("Categoria");
  const bloqueado = !mudaCat && catComum === null;
  const cat = mudaCat ? $("l-cat").value : catComum;
  const atual = mudaCat ? $("l-sub").value : (bloqueado ? null : comum("Sub_Categoria"));
  preencherSelect($("l-sub"), opcoesLote(cat && cat !== VARIOS ? db.subcategorias(cat) : [], mudaCat ? "" : atual, "(sem sub-categoria)"),
    atual === null ? VARIOS : atual);
  $("l-sub-dica").hidden = !bloqueado;
  $("l-sub").disabled = bloqueado;
  const c = caixa("Sub_Categoria");
  // mudando a categoria, a sub-categoria vai junto (para não ficar uma sub de outra categoria)
  if (mudaCat) marcar("Sub_Categoria", true);
  else if (bloqueado || c.disabled) marcar("Sub_Categoria", false);
  c.disabled = mudaCat || bloqueado;
}

function abrirLote() {
  const ids = selecionados;
  loteRegs = db.registros().filter((r) => ids.has(r.id));
  if (!loteRegs.length) return;
  const n = loteRegs.length;
  $("l-titulo").textContent = `Alterar ${n} lançamento${n > 1 ? "s" : ""}`;
  for (const campo of Object.keys(NOMES_CAMPOS)) { caixa(campo).disabled = false; marcar(campo, false); }

  const cat = comum("Categoria"), tran = comum("Transacao"), desc = comum("Descricao");
  preencherSelect($("l-cat"), opcoesLote(db.categorias(), cat, "(sem categoria)"), cat ?? VARIOS);
  preencherSelect($("l-tran"), opcoesLote(db.transacoes(), tran, "(sem transação)"), tran ?? VARIOS);
  $("l-desc").value = desc ?? "";
  $("l-desc").placeholder = desc === null ? "(vários)" : "";
  // data: só vem preenchida se todos forem do mesmo dia
  const dias = new Set(loteRegs.map((r) => String(r.Data).slice(0, 10)));
  const p = dias.size === 1 ? parseData([...dias][0]) : null;
  $("l-data").value = p ? paraCampos(p).data : "";
  const val = comum("Valor");
  $("l-tipo").value = val > 0 ? "entrada" : "saida";
  $("l-valor").value = val ? Math.abs(val).toFixed(2).replace(".", ",") : "";
  $("l-valor").placeholder = val === null ? "(vários)" : "0,00";
  loteSub();
  $("dlg-lote").showModal();
}

function aplicarLote() {
  const campos = Object.keys(NOMES_CAMPOS).filter((c) => caixa(c).checked);
  if (!campos.length) { alert("Marque pelo menos um campo para alterar."); return; }
  const novo = {
    Categoria: $("l-cat").value, Sub_Categoria: $("l-sub").value, Transacao: $("l-tran").value,
    Descricao: $("l-desc").value.trim(),
  };
  const semEscolha = campos.find((c) => novo[c] === VARIOS);
  if (semEscolha) { alert(`Escolha a ${NOMES_CAMPOS[semEscolha]} nova (ou desmarque o campo).`); return; }
  let dia = null;
  if (campos.includes("Data")) {
    const [a, m, d] = ($("l-data").value || "").split("-").map(Number);
    if (!a || !m || !d) { alert("Informe a data."); return; }
    dia = { a, m, d };
    if (!dataConfirmada({ ...dia, h: 0, mi: 0, s: 0 })) return;
  }
  if (campos.includes("Valor")) {
    let v;
    try { v = parseValor($("l-valor").value); } catch (_) { v = NaN; }
    if (!Number.isFinite(v) || v === 0) { alert("Informe um valor (ex.: 25,90)."); return; }
    novo.Valor = Math.abs(v) * ($("l-tipo").value === "saida" ? -1 : 1);
  }
  const n = loteRegs.length;
  const lista = campos.map((c) => NOMES_CAMPOS[c]).join(", ");
  if (!confirm(`Alterar ${lista} em ${n} lançamento${n > 1 ? "s" : ""} selecionado${n > 1 ? "s" : ""}?`)) return;
  const ids = loteRegs.map((r) => r.id);
  const antes = db.atualizarVarios(ids, (reg) => {
    for (const c of campos) {
      if (c === "Data") {
        // muda o dia e mantém a hora de cada lançamento
        const p = parseData(reg.Data) || { h: 0, mi: 0, s: 0 };
        reg.Data = montarData({ ...dia, h: p.h, mi: p.mi, s: p.s });
      } else reg[c] = novo[c];
    }
    return reg;
  });
  $("dlg-lote").close();
  sairSelecao();
  toast(`${n} lançamento${n > 1 ? "s" : ""} alterado${n > 1 ? "s" : ""}.`,
    acao(registrar(rotulo("alteração", antes), antes, ids)), 10000);
}

// ── exportar a lista filtrada ───────────────────────────────────────
function abrirExportar() {
  const n = filtrados().length;
  const filtro = $("d-ano").value || $("d-mes").value || $("d-busca").value.trim();
  $("e-texto").textContent = `${n} lançamento${n > 1 ? "s" : ""}` +
    (filtro ? " da lista atual (com os filtros e a pesquisa aplicados)" : " (todos)") +
    ", na mesma ordem da tela.";
  $("dlg-exp").showModal();
}

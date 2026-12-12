// Aba Categorias: cadastro de Categorias, Sub-Categorias e Transações
// (as listas do formulário de lançamento). Mesmas regras do desktop.

import * as db from "./db.js";
import { esc } from "./util.js";
import { toast, quandoVisivel } from "./ui.js";

const abertas = new Set();     // categorias com as sub-categorias à mostra
const $ = (id) => document.getElementById(id);
const NOMES = { categoria: "categoria", subcategoria: "sub-categoria", transacao: "transação" };

export function iniciarCategorias() {
  $("k-nova-cat").onclick = () => novo("categoria");
  $("k-nova-tran").onclick = () => novo("transacao");
  for (const lista of [$("k-cats"), $("k-trans")]) lista.addEventListener("click", clique);
  db.aoMudar(quandoVisivel("aba-cat", desenhar));
}

const uso = (n) => (n ? `${n} lanç.` : "sem uso");

function itemHtml(tipo, x, extra = "") {
  return `<li class="k-item" data-tipo="${tipo}" data-id="${x.id}">
      <span class="k-nome">${esc(x.nome)}</span><small>${uso(x.uso)}${extra}</small>
      <button type="button" class="k-ren" aria-label="Renomear ${esc(x.nome)}" title="Renomear">✏️</button>
      <button type="button" class="k-del" aria-label="Excluir ${esc(x.nome)}" title="Excluir">🗑️</button>
    </li>`;
}

function desenhar() {
  const { cats, trans } = db.cadastros();
  $("k-cats").innerHTML = cats.length ? cats.map((c) => {
    const aberta = abertas.has(c.id);
    return `<li class="k-item k-cat${aberta ? " aberta" : ""}" data-tipo="categoria" data-id="${c.id}">
        <button type="button" class="k-abrir" aria-expanded="${aberta}">
          <span class="seta" aria-hidden="true"></span><span class="k-nome">${esc(c.nome)}</span>
          <small>${uso(c.uso)} · ${c.subs.length} sub</small></button>
        <button type="button" class="k-ren" aria-label="Renomear ${esc(c.nome)}" title="Renomear">✏️</button>
        <button type="button" class="k-del" aria-label="Excluir ${esc(c.nome)}" title="Excluir">🗑️</button>
      </li>
      <li class="k-subs"${aberta ? "" : " hidden"}><ul>
        ${c.subs.map((sc) => itemHtml("subcategoria", sc)).join("")}
        <li><button type="button" class="k-nova-sub b-add" data-cat="${c.id}">+ Nova sub-categoria em ${esc(c.nome)}</button></li>
      </ul></li>`;
  }).join("") : `<li class="vazio">Nenhuma categoria cadastrada.</li>`;
  $("k-trans").innerHTML = trans.length
    ? trans.map((t) => itemHtml("transacao", t)).join("")
    : `<li class="vazio">Nenhuma transação cadastrada.</li>`;
}

function clique(ev) {
  const nova = ev.target.closest(".k-nova-sub");
  if (nova) { novo("subcategoria", Number(nova.dataset.cat)); return; }
  const li = ev.target.closest(".k-item");
  if (!li) return;
  const tipo = li.dataset.tipo, id = Number(li.dataset.id);
  const nome = li.querySelector(".k-nome").textContent;
  if (ev.target.closest(".k-abrir")) {
    if (abertas.has(id)) abertas.delete(id); else abertas.add(id);
    desenhar();
  } else if (ev.target.closest(".k-ren")) {
    const novoNome = prompt(`Renomear ${NOMES[tipo]} “${nome}” para:`, nome);
    if (novoNome == null || !novoNome.trim() || novoNome.trim() === nome) return;
    try {
      const n = db.cadastroRenomear(tipo, id, novoNome);
      toast(`Renomeado para “${novoNome.trim()}”` + (n ? ` (${n} lançamento${n > 1 ? "s" : ""} corrigido${n > 1 ? "s" : ""}).` : "."));
    } catch (e) { alert(e.message); }
  } else if (ev.target.closest(".k-del")) {
    if (!confirm(`Excluir a ${NOMES[tipo]} “${nome}”?`)) return;
    try {
      db.cadastroExcluir(tipo, id);
      abertas.delete(id);
      toast(`${NOMES[tipo][0].toUpperCase() + NOMES[tipo].slice(1)} “${nome}” excluída.`);
    } catch (e) { alert(e.message); }
  }
}

function novo(tipo, categoriaId = null) {
  const nome = prompt(`Nome da nova ${NOMES[tipo]}:`);
  if (nome == null || !nome.trim()) return;
  try {
    db.cadastroNovo(tipo, nome, categoriaId);
    if (categoriaId != null) abertas.add(categoriaId);
    toast(`${NOMES[tipo][0].toUpperCase() + NOMES[tipo].slice(1)} “${nome.trim()}” cadastrada.`);
  } catch (e) { alert(e.message); }
}

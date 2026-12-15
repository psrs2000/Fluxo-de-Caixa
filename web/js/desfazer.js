// Desfazer: as últimas alterações feitas neste aparelho na aba Dados (até 20
// passos), pelo botão "↶ Desfazer", pelo aviso do rodapé ou com Ctrl+Z.
//
// Cada passo guarda, para cada lançamento mexido, como ele estava antes e
// como ficou depois. Na hora de desfazer, o app confere se o lançamento
// ainda está como ficou: se mudou depois (por exemplo, pela sincronização,
// vindo de outro aparelho), ele é deixado como está, sem apagar o que veio.

import * as db from "./db.js";
import { toast } from "./ui.js";

const MAX = 20;
const pilha = [];      // [{ rotulo, itens: [{ id, antes, depois }] }] — o último é o próximo a desfazer
const $ = (id) => document.getElementById(id);

const CAMPOS = ["Data", "Categoria", "Sub_Categoria", "Transacao", "Descricao", "Valor"];
const foto = (r) => ({
  id: r.id, Data: r.Data, Mes: r.Mes, Ano: r.Ano, Categoria: r.Categoria, Sub_Categoria: r.Sub_Categoria,
  Transacao: r.Transacao, Descricao: r.Descricao, Valor: r.Valor,
});
const valor = (r, c) => (c === "Valor" ? Number(r[c]) || 0 : r[c] ?? "");
const igual = (a, b) => !!a && !!b && CAMPOS.every((c) => valor(a, c) === valor(b, c));

/** "a exclusão de “Conta de luz”" / "a exclusão de 3 lançamentos" */
export function rotulo(acao, regs) {
  if (regs.length !== 1) return `a ${acao} de ${regs.length} lançamentos`;
  const r = regs[0];
  const nome = (r.Descricao || r.Sub_Categoria || r.Categoria || "").trim();
  return nome ? `a ${acao} de “${nome.length > 40 ? `${nome.slice(0, 38)}…` : nome}”` : `a ${acao} do lançamento`;
}

/**
 * Guarda um passo, logo depois da alteração. `antes`: cópias de como os
 * lançamentos estavam (vazio numa inclusão); `ids`: os lançamentos mexidos.
 * Devolve o passo (ou null, se nada mudou de fato).
 */
export function registrar(rot, antes, ids) {
  const alvo = new Set(ids);
  const depois = new Map(db.registros().filter((r) => alvo.has(r.id)).map((r) => [r.id, foto(r)]));
  const velhos = new Map(antes.map((r) => [r.id, foto(r)]));
  const itens = [...alvo]
    .map((id) => ({ id, antes: velhos.get(id) || null, depois: depois.get(id) || null }))
    .filter((it) => (it.antes || it.depois) && !igual(it.antes, it.depois));
  if (!itens.length) return null;
  const passo = { rotulo: rot, itens };
  pilha.push(passo);
  if (pilha.length > MAX) pilha.shift();
  desenhar();
  return passo;
}

/** O botão "Desfazer" do aviso do rodapé (só vale se o passo ainda for o último). */
export const acao = (passo) => (passo ? { texto: "Desfazer", fn: () => desfazer(passo) } : null);

/** Desfaz o último passo (ou `passo`, se ele ainda for o último). */
export function desfazer(passo = null) {
  const p = pilha[pilha.length - 1];
  if (!p || (passo && passo !== p)) return false;
  pilha.pop();
  const agora = new Map(db.registros().map((r) => [r.id, r]));
  const apagar = [], recolocar = [], restaurar = [];
  let mudaram = 0;
  for (const it of p.itens) {
    const at = agora.get(it.id);
    if (!it.antes) {                                  // foi incluído: sai, se ainda está como ficou
      if (at && igual(at, it.depois)) apagar.push(it.id);
      else if (at) mudaram++;
    } else if (!it.depois) {                          // foi excluído: volta (com outro id, se este já foi usado)
      if (!at) recolocar.push(it.antes);
      else if (!igual(at, it.antes)) recolocar.push({ ...it.antes, id: null });
    } else if (at && igual(at, it.depois)) {          // foi alterado: volta a ser o que era
      restaurar.push(it.antes);
    } else {
      mudaram++;
    }
  }
  if (apagar.length || recolocar.length || restaurar.length) db.desfazerPasso({ apagar, recolocar, restaurar });
  desenhar();
  const resto = mudaram
    ? ` ${mudaram > 1 ? `${mudaram} lançamentos foram alterados` : "1 lançamento foi alterado"} depois e ${mudaram > 1 ? "ficaram" : "ficou"} como ${mudaram > 1 ? "estão" : "está"}.`
    : "";
  const feito = apagar.length + recolocar.length + restaurar.length;
  toast(feito ? `Desfeito: ${p.rotulo}.${resto}` : `Não deu para desfazer ${p.rotulo}:${resto}`, null, resto ? 7000 : 4000);
  return true;
}

/** Esquece tudo (abriu outro arquivo, importou planilha, apagou os dados…). */
export function limpar() {
  pilha.length = 0;
  desenhar();
}

export const quantos = () => pilha.length;

function desenhar() {
  const b = $("d-desfazer");
  if (!b) return;
  const p = pilha[pilha.length - 1];
  b.hidden = !p;
  b.title = p ? `Desfazer ${p.rotulo} (Ctrl+Z)` : "";
}

export function iniciarDesfazer() {
  $("d-desfazer").onclick = () => desfazer();
  // um arquivo inteiro novo: os passos antigos não valem mais
  db.aoMudar((origem) => { if (origem === "arquivo" || origem === "apagar") limpar(); });
  document.addEventListener("keydown", (ev) => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey || (ev.key || "").toLowerCase() !== "z") return;
    // digitando num campo, o Ctrl+Z desfaz o texto, como em qualquer página
    if (ev.target.closest && ev.target.closest("input, textarea, select, [contenteditable]")) return;
    if (document.querySelector("dialog[open]") || !$("trava").hidden || document.querySelector("main").hidden) return;
    if (!pilha.length) return;
    ev.preventDefault();
    desfazer();
  });
  desenhar();
}

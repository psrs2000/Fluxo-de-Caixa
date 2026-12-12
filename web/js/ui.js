// Pequenos utilitários de tela: aviso rápido ("toast") com botão opcional.

import { esc } from "./util.js";

let timerToast = null;

/** Mostra um aviso no rodapé. acao = {texto, fn} adiciona um botão (ex.: Desfazer). */
export function toast(msg, acao = null, ms = 4000) {
  const el = document.getElementById("toast");
  clearTimeout(timerToast);
  el.innerHTML = `<span>${esc(msg)}</span>` + (acao ? `<button type="button">${esc(acao.texto)}</button>` : "");
  if (acao) {
    el.querySelector("button").onclick = () => {
      el.classList.remove("visivel");
      acao.fn();
    };
  }
  el.classList.add("visivel");
  timerToast = setTimeout(() => el.classList.remove("visivel"), acao ? Math.max(ms, 7000) : ms);
}

/** Preenche um <select> mantendo a escolha atual quando possível. */
export function preencherSelect(sel, opcoes, atual) {
  sel.innerHTML = opcoes.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
  const existe = opcoes.some(([v]) => v === atual);
  sel.value = existe ? atual : (opcoes[0] ? opcoes[0][0] : "");
}

export function lerConfig(chave, padrao) {
  try {
    const v = JSON.parse(localStorage.getItem(chave));
    return v && typeof v === "object" ? { ...padrao, ...v } : { ...padrao };
  } catch (_) {
    return { ...padrao };
  }
}

export function gravarConfig(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (_) { /* sem espaço */ }
}

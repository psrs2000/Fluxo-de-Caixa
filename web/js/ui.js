// Pequenos utilitários de tela: aviso rápido ("toast") com botão opcional.

import { esc, hojeIso } from "./util.js";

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

/**
 * Liga os campos "Período" (caixa + De/Até) de uma aba. `estado` = {ligado, de, ate}
 * é alterado aqui. Ao ligar sem datas, começa em hoje (como o desktop).
 */
export function ligarPeriodo(prefixo, estado, aoMudar) {
  const chk = document.getElementById(`${prefixo}-per`);
  const de = document.getElementById(`${prefixo}-de`);
  const ate = document.getElementById(`${prefixo}-ate`);
  const mostrar = () => {
    chk.checked = !!estado.ligado;
    de.disabled = ate.disabled = !estado.ligado;
    de.value = estado.de || "";
    ate.value = estado.ate || "";
    chk.closest(".periodo").classList.toggle("ativo", !!estado.ligado);
  };
  chk.onchange = () => {
    estado.ligado = chk.checked;
    if (estado.ligado && !estado.de) estado.de = hojeIso();
    if (estado.ligado && !estado.ate) estado.ate = hojeIso();
    mostrar(); aoMudar();
  };
  de.onchange = () => { estado.de = de.value; aoMudar(); };
  ate.onchange = () => { estado.ate = ate.value; aoMudar(); };
  mostrar();
}

/**
 * Redesenho "preguiçoso": se a aba está escondida, só marca que precisa
 * redesenhar e faz isso quando ela for mostrada. Devolve a função de pedir.
 */
export function quandoVisivel(idSecao, desenhar) {
  const sec = document.getElementById(idSecao);
  let pendente = true;
  document.addEventListener("aba-mostrada", (ev) => {
    if (ev.detail === idSecao && pendente) { pendente = false; desenhar(); }
  });
  return () => {
    if (sec.hidden) pendente = true;
    else { pendente = false; desenhar(); }
  };
}

/** Quando foi feita a última cópia do dados.db (ms) — para o lembrete. */
export function registrarCopia() {
  try { localStorage.setItem("fluxo.ultimaCopia", String(Date.now())); } catch (_) { /* ignora */ }
  document.dispatchEvent(new Event("copia-feita"));
}
export function ultimaCopia() {
  try { return Number(localStorage.getItem("fluxo.ultimaCopia")) || null; } catch (_) { return null; }
}

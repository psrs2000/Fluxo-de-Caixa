// Início do app: abre a base, monta as abas e ativa o modo offline.

import * as db from "./db.js";
import { iniciarDados } from "./dados.js";
import { iniciarDashboard } from "./dashboard.js";
import { iniciarArquivo } from "./arquivo.js";
import { toast, lerConfig, gravarConfig } from "./ui.js";

const ABAS = ["dados", "dash", "arquivo"];

function mostrarAba(nome) {
  if (!ABAS.includes(nome)) nome = "dados";
  for (const a of ABAS) {
    document.getElementById(`aba-${a}`).hidden = a !== nome;
    const b = document.querySelector(`nav.abas button[data-aba="${a}"]`);
    if (a === nome) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  gravarConfig("fluxo.app", { aba: nome });
  window.scrollTo(0, 0);
}

async function iniciar() {
  try {
    await db.iniciar();
    iniciarDados();
    iniciarDashboard();
    iniciarArquivo();
  } catch (e) {
    console.error(e);
    document.getElementById("carregando").innerHTML =
      `Não foi possível iniciar o app.<br><small>${String(e && e.message || e)}</small>`;
    return;
  }

  for (const b of document.querySelectorAll("nav.abas button")) {
    b.onclick = () => mostrarAba(b.dataset.aba);
  }
  // botões "Cancelar" / ✕ das janelas
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-fechar]");
    if (b) b.closest("dialog").close();
  });
  // "Mostrar itens": tocar fora da janela (no fundo escuro) fecha.
  // (o formulário de lançamento não, para não perder o que foi digitado)
  const dlgMostrar = document.getElementById("dlg-mostrar");
  dlgMostrar.addEventListener("click", (ev) => { if (ev.target === dlgMostrar) dlgMostrar.close(); });
  // garante a gravação ao trocar de app / fechar a aba
  const gravarPendente = () => { if (db.haAlteracaoPendente()) db.salvarAgora(); };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") gravarPendente();
  });
  window.addEventListener("pagehide", gravarPendente);

  document.getElementById("carregando").hidden = true;
  document.querySelector("main").hidden = false;
  document.querySelector("nav.abas").hidden = false;
  mostrarAba(lerConfig("fluxo.app", { aba: "dados" }).aba);
  registrarServiceWorker();
}

function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const jaTinha = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker:", e));
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // primeira instalação: nada a fazer; depois disso, é uma versão nova
    if (!jaTinha) return;
    toast("Nova versão do app disponível.", {
      texto: "Atualizar",
      fn: async () => { await db.salvarAgora(); location.reload(); },
    }, 15000);
  });
}

iniciar();

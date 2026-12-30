// Início do app: abre a base, monta as abas e ativa o modo offline.

import * as db from "./db.js";
import { iniciarDados } from "./dados.js";
import { iniciarDesfazer } from "./desfazer.js";
import { iniciarPivot } from "./pivot.js";
import { iniciarDashboard } from "./dashboard.js";
import { iniciarMedias } from "./medias.js";
import { iniciarCategorias } from "./categorias.js";
import { iniciarArquivo } from "./arquivo.js";
import { iniciarConfig } from "./config.js";
import { iniciarSenha, pedirSenha } from "./senha.js";
import { iniciarCofre } from "./cofre.js";
import * as cripto from "./cripto.js";
import { iniciarBackup } from "./backup.js";
import { voltaDoLogin, renovarNaAbertura, iniciarNuvem, comecarNuvem } from "./nuvem.js";
import { deveMostrar, mostrarBoasVindas } from "./boasvindas.js";
import { toast, lerConfig, gravarConfig } from "./ui.js";

const ABAS = ["dados", "pivot", "dash", "medias", "mais", "cat", "arquivo", "config"];
const DO_MAIS = new Set(["mais", "cat", "arquivo", "config"]);   // no celular, ficam em "Mais"
const largo = window.matchMedia("(min-width: 900px)");

function mostrarAba(nome) {
  if (!ABAS.includes(nome)) nome = "dados";
  if (nome === "mais" && largo.matches) nome = "cat";        // tela larga não tem "Mais"
  for (const a of ABAS) document.getElementById(`aba-${a}`).hidden = a !== nome;
  document.body.dataset.aba = nome;          // (as abas de análise usam a tela larga inteira: css)
  for (const b of document.querySelectorAll("nav.abas button")) {
    const atual = b.dataset.aba === nome || (b.dataset.aba === "mais" && DO_MAIS.has(nome));
    if (atual) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  gravarConfig("fluxo.app", { aba: nome });
  window.scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent("aba-mostrada", { detail: `aba-${nome}` }));
}

async function iniciar() {
  let retornoLogin = null;
  try {
    retornoLogin = await voltaDoLogin();   // voltando do login (Google / Microsoft)?
    // o acesso ao Google Drive vence em 1 hora: se venceu, vai renová-lo e volta já
    if (!retornoLogin && renovarNaAbertura()) return;
    iniciarCofre();                        // base protegida: a tela que pede a senha
    await db.iniciar();
    iniciarDados();
    iniciarDesfazer();
    iniciarPivot();
    iniciarDashboard();
    iniciarMedias();
    iniciarCategorias();
    iniciarArquivo();
    iniciarConfig();
    iniciarBackup();
    iniciarNuvem();
  } catch (e) {
    console.error(e);
    document.getElementById("carregando").innerHTML =
      `Não foi possível iniciar o app.<br><small>${String(e && e.message || e)}</small>`;
    return;
  }

  for (const b of document.querySelectorAll("nav.abas button")) {
    b.onclick = () => mostrarAba(b.dataset.aba);
  }
  // botões do menu "Mais" e "‹ Mais" (voltar)
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-ir]");
    if (b) mostrarAba(b.dataset.ir);
  });
  document.addEventListener("ir-para-aba", (ev) => mostrarAba(ev.detail));
  largo.addEventListener("change", () => {
    if (largo.matches && !document.getElementById("aba-mais").hidden) mostrarAba("cat");
  });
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
  iniciarSenha();
  if (!cripto.ativa()) await pedirSenha();   // só se houver senha definida (a base protegida já pediu a dela)
  document.querySelector("main").hidden = false;
  document.querySelector("nav.abas").hidden = false;
  mostrarAba(lerConfig("fluxo.app", { aba: "dados" }).aba);
  comecarNuvem(retornoLogin);
  if (deveMostrar(retornoLogin)) mostrarBoasVindas();   // primeira vez neste aparelho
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

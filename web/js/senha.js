// Senha de acesso, como no programa do computador: o mesmo esquema
// (SHA-256 de sal + senha), pedida ao abrir o app. Na web ela também é
// pedida quando o app volta depois de alguns minutos em segundo plano,
// porque no celular ele quase nunca é "fechado" de verdade.

import * as db from "./db.js";
import * as cripto from "./cripto.js";
import { toast } from "./ui.js";

const CHAVE = "fluxo.auth";
export const MINUTOS_TRAVA = 5;
const $ = (id) => document.getElementById(id);
let travado = false;

async function hashSenha(senha, sal) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sal + senha));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function auth() {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE));
    return v && v.hash && typeof v.salt === "string" ? v : null;
  } catch (_) { return null; }
}

export const temSenha = () => !!auth();

export async function definirSenha(senha) {
  const sal = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  localStorage.setItem(CHAVE, JSON.stringify({ salt: sal, hash: await hashSenha(senha, sal) }));
}

export function removerSenha() {
  localStorage.removeItem(CHAVE);
}

/** Mostra a tela de senha; a promessa termina quando a senha certa é digitada. */
export function pedirSenha() {
  const a = auth();
  if (!a || travado) return Promise.resolve();
  travado = true;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  $("trava").hidden = false;
  document.body.classList.add("travado");
  $("tr-senha").value = "";
  $("tr-erro").textContent = "";
  setTimeout(() => $("tr-senha").focus(), 50);
  return new Promise((ok) => {
    const liberar = () => {
      travado = false;
      $("trava").hidden = true;
      document.body.classList.remove("travado");
      document.dispatchEvent(new Event("destravado"));
      ok();
    };
    $("tr-form").onsubmit = async (ev) => {
      ev.preventDefault();
      if (await hashSenha($("tr-senha").value, a.salt) === a.hash) liberar();
      else {
        $("tr-erro").textContent = "Senha incorreta. Tente novamente.";
        $("tr-senha").select();
      }
    };
    $("tr-esqueci").onclick = async () => {
      const n = db.registros().length;
      if (!confirm("Sem a senha, a única saída é APAGAR os dados deste aparelho e depois abrir uma cópia " +
        `(dados.db) na aba Arquivo.\n\nApagar os ${n} lançamentos deste aparelho e remover a senha?`)) return;
      if (!confirm("Tem certeza mesmo? Se não tiver uma cópia (dados.db), os dados serão perdidos.")) return;
      await db.apagarTudo();
      removerSenha();
      liberar();
      toast("Dados apagados e senha removida.");
    };
  });
}

/** Volta a pedir a senha se o app ficou um tempo em segundo plano. */
export function iniciarSenha() {
  let escondidoEm = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { escondidoEm = Date.now(); return; }
    // com a base protegida, quem pede a senha é o js/cofre.js
    if (escondidoEm && temSenha() && !cripto.ativa() && Date.now() - escondidoEm > MINUTOS_TRAVA * 60000) pedirSenha();
    escondidoEm = null;
  });
}

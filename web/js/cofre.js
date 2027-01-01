// A tela que pede a senha da base protegida (js/cripto.js): ao abrir o app,
// quando a sincronização encontra o dados.db protegido, ao abrir um arquivo
// protegido e quando o app volta depois de 5 minutos fora da tela (se a
// senha não está lembrada neste aparelho).

import * as cripto from "./cripto.js";

const MINUTOS_TRAVA = 5;
const $ = (id) => document.getElementById(id);

const TEXTOS = {
  inicio: "Os dados deste aparelho estão protegidos com senha.",
  nuvem: "O dados.db da sincronização está protegido com senha. Digite a senha da base (a mesma dos outros aparelhos).",
  arquivo: "Este arquivo está protegido com senha.",
  travar: "O app ficou um tempo fora da tela. Digite a senha para continuar.",
};

let aberto = false;

/** Pede a senha (ou a chave de recuperação) que abre o cabeçalho `cab`. */
export function pedirSenhaDaBase(cab, motivo = "inicio") {
  if (aberto) return Promise.reject(new cripto.ErroSenhaBase("A senha já está sendo pedida."));
  aberto = true;
  let usarRecuperacao = false;
  const modo = () => {
    $("cf-rotulo").textContent = usarRecuperacao ? "Chave de recuperação:" : "Senha:";
    $("cf-senha").type = usarRecuperacao ? "text" : "password";
    $("cf-senha").placeholder = usarRecuperacao ? "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" : "";
    $("cf-senha").autocapitalize = usarRecuperacao ? "characters" : "off";
    $("cf-trocar").textContent = usarRecuperacao ? "Usar a senha" : "Esqueci a senha (usar a chave de recuperação)";
    $("cf-senha").value = "";
    $("cf-erro").textContent = "";
    setTimeout(() => $("cf-senha").focus(), 50);
  };
  $("cf-texto").textContent = TEXTOS[motivo] || TEXTOS.inicio;
  $("cf-lembrar").checked = false;
  $("cf-lembrar").closest("label").hidden = motivo === "travar";
  $("cf-cancelar").hidden = motivo === "inicio" || motivo === "travar";
  $("cf-apagar").hidden = motivo !== "inicio";
  $("cf-ok").disabled = false;
  modo();
  // (uma janela "modal": fica por cima das outras, que continuam abertas embaixo)
  $("cofre").showModal();
  document.body.classList.add("travado");

  return new Promise((ok, falha) => {
    const fechar = () => {
      aberto = false;
      $("cofre").close();
      if ($("trava").hidden) document.body.classList.remove("travado");
    };
    $("cf-trocar").onclick = () => { usarRecuperacao = !usarRecuperacao; modo(); };
    $("cf-cancelar").onclick = () => {
      fechar();
      const e = new cripto.ErroSenhaBase("O dados.db está protegido com senha. Para usá-lo, digite a senha.");
      e.cancelou = true;
      falha(e);
    };
    $("cf-apagar").onclick = () => {
      if (!confirm("Sem a senha e sem a chave de recuperação, a única saída é APAGAR os dados deste aparelho " +
        "(o dados.db do computador ou da nuvem não muda).\n\nApagar os dados deste aparelho?")) return;
      fechar();
      const e = new cripto.ErroSenhaBase("apagar");
      e.apagar = true;
      falha(e);
    };
    $("cf-form").onsubmit = async (ev) => {
      ev.preventDefault();
      const v = $("cf-senha").value;
      if (!v) { $("cf-erro").textContent = usarRecuperacao ? "Digite a chave de recuperação." : "Digite a senha."; return; }
      $("cf-ok").disabled = true;
      $("cf-erro").textContent = "Conferindo…";
      const chave = await cripto.chaveDoCabecalho(cab, usarRecuperacao ? { recuperacao: v } : { senha: v });
      $("cf-ok").disabled = false;
      if (!chave) {
        $("cf-erro").textContent = usarRecuperacao ? "Chave de recuperação errada." : "Senha errada.";
        $("cf-senha").select();
        return;
      }
      const lembrar = !$("cf-lembrar").closest("label").hidden && $("cf-lembrar").checked;
      fechar();
      if (usarRecuperacao) {
        setTimeout(() => alert("Base aberta com a chave de recuperação. Para escolher uma senha nova: " +
          "Configurações → Base protegida com senha → Trocar a senha (com a sincronização pelo computador, " +
          "no programa do computador)."), 100);
      }
      ok({ chave, lembrar });
    };
  });
}

/** Esconde os dados até a senha certa ser digitada (o app voltou depois de um tempo). */
async function travar() {
  const cab = cripto.cabecalhoAtual();
  if (!cab || aberto) return;
  for (;;) {
    try {
      await pedirSenhaDaBase(cab, "travar");
      return;
    } catch (_) { /* (não tem como cancelar) */ }
  }
}

export function iniciarCofre() {
  cripto.quemPedeSenha(pedirSenhaDaBase);
  // a tecla Esc não fecha a janela da senha (no início e na trava não há como sair sem ela)
  $("cofre").addEventListener("cancel", (ev) => ev.preventDefault());
  $("cofre").addEventListener("close", () => { if (aberto) $("cofre").showModal(); });
  let escondidoEm = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { escondidoEm = Date.now(); return; }
    const p = cripto.ativa();
    if (escondidoEm && p && !p.lembrada && Date.now() - escondidoEm > MINUTOS_TRAVA * 60000) travar();
    escondidoEm = null;
  });
}

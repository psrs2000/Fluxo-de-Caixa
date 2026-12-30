// Aba Configurações: avisos de data (aba Dados), senha, backup automático
// (js/backup.js) e lembrete de cópia de segurança.

import * as db from "./db.js";
import { lerConfig, gravarConfig, ultimaCopia, toast } from "./ui.js";
import { fazerCopia } from "./arquivo.js";
import { temSenha, definirSenha, removerSenha } from "./senha.js";
import * as cripto from "./cripto.js";

export const VERSAO_APP = "0.8.1";
const PADRAO = { avisoPassado: 400, avisoFuturo: 0, lembreteDias: 7 };
const DIA = 86400000;
const $ = (id) => document.getElementById(id);

/** Configurações atuais (usadas também pela aba Dados). */
export function config() {
  return lerConfig("fluxo.config", PADRAO);
}

export function iniciarConfig() {
  // marca o primeiro uso: o lembrete conta a partir daqui até haver uma cópia
  try {
    if (!localStorage.getItem("fluxo.inicio")) localStorage.setItem("fluxo.inicio", String(Date.now()));
  } catch (_) { /* ignora */ }

  const c = config();
  const campos = [["s-pas", "avisoPassado"], ["s-fut", "avisoFuturo"], ["s-lembrete", "lembreteDias"]];
  for (const [id, chave] of campos) {
    $(id).value = c[chave];
    $(id).addEventListener("change", () => {
      const v = Math.max(0, Math.round(Number($(id).value) || 0));
      $(id).value = v;
      gravarConfig("fluxo.config", { ...config(), [chave]: v });
      verificarLembrete();
    });
  }
  $("s-copiar").onclick = fazerCopia;
  ligarSenha();
  ligarProtecao();
  $("s-versao").textContent = `Fluxo de Caixa — versão web ${VERSAO_APP}.`;
  document.addEventListener("copia-feita", verificarLembrete);
  db.aoMudar(verificarLembrete);
  verificarLembrete();
}

const dataBr = (ms) => new Date(ms).toLocaleDateString("pt-BR");

/** Mostra (ou esconde) o aviso de cópia no topo da aba Dados. */
function verificarLembrete() {
  const ult = ultimaCopia();
  const dias = ult ? Math.floor((Date.now() - ult) / DIA) : null;
  $("s-ultima").innerHTML = ult
    ? `Última cópia: <b>${dataBr(ult)}</b>${dias ? ` (há ${dias} dia${dias > 1 ? "s" : ""})` : " (hoje)"}.`
    : "Nenhuma cópia feita por este aparelho ainda.";

  const el = $("d-lembrete");
  const limite = config().lembreteDias;
  let inicio = null;
  try { inicio = Number(localStorage.getItem("fluxo.inicio")) || null; } catch (_) { /* ignora */ }
  const referencia = ult || inicio || Date.now();
  let adiado = 0;
  try { adiado = Number(localStorage.getItem("fluxo.lembreteAdiado")) || 0; } catch (_) { /* ignora */ }
  const passou = Math.floor((Date.now() - referencia) / DIA);
  const mostrar = limite > 0 && db.registros().length > 0 && passou >= limite && Date.now() - adiado > DIA;
  el.hidden = !mostrar;
  if (!mostrar) return;
  el.innerHTML = `<span>💾 ${ult ? `Faz ${passou} dias que não é feita uma cópia dos dados.`
    : "Ainda não foi feita nenhuma cópia dos dados deste aparelho."}</span>
    <button type="button" class="primario" data-acao="copiar">Fazer cópia</button>
    <button type="button" data-acao="depois">Depois</button>`;
  el.querySelector('[data-acao="copiar"]').onclick = fazerCopia;
  el.querySelector('[data-acao="depois"]').onclick = () => {
    try { localStorage.setItem("fluxo.lembreteAdiado", String(Date.now())); } catch (_) { /* ignora */ }
    el.hidden = true;
  };
}

// ── base protegida com senha (ligada no programa do computador) ───────────
function statusProtecao() {
  const p = cripto.ativa();
  $("s-prot-status").innerHTML = p
    ? "<b class='senha-ativa'>A base está protegida com senha.</b> O dados.db e a cópia guardada neste aparelho ficam embaralhados."
    : "<b>A base não está protegida.</b> Para proteger, use o programa do computador: Configurações → Proteger a base com senha.";
  $("s-prot-lembrar-l").hidden = !p;
  $("s-prot-lembrar").checked = !!(p && p.lembrada);
  $("s-senha-bloco").hidden = !!p && !temSenha();   // a senha de acesso antiga não é preciso
}

function ligarProtecao() {
  statusProtecao();
  cripto.aoMudar(statusProtecao);
  $("s-prot-lembrar").onchange = async () => {
    await cripto.lembrarAqui($("s-prot-lembrar").checked);
    toast($("s-prot-lembrar").checked ? "A senha fica lembrada neste aparelho."
      : "Neste aparelho, o app vai pedir a senha ao abrir e ao voltar depois de 5 minutos fora da tela.");
  };
}

// ── senha de acesso (mesmas regras e mensagens do desktop) ──────────────
function statusSenha() {
  const ativa = temSenha();
  $("s-senha-status").textContent = ativa ? "Senha de acesso está ATIVA." : "Nenhuma senha configurada (acesso livre).";
  $("s-senha-status").className = ativa ? "senha-ativa" : "senha-livre";
}

function ligarSenha() {
  statusSenha();
  $("s-definir").onclick = async () => {
    const s1 = $("s-senha1").value, s2 = $("s-senha2").value;
    if (!s1) { alert("Digite a nova senha."); return; }
    if (s1 !== s2) { alert("As senhas não coincidem."); return; }
    if (s1.length < 4) { alert("A senha deve ter ao menos 4 caracteres."); return; }
    await definirSenha(s1);
    $("s-senha1").value = $("s-senha2").value = "";
    statusSenha();
    alert("Senha definida com sucesso. Será pedida na próxima abertura do app.");
  };
  $("s-remover").onclick = () => {
    if (!temSenha()) { alert("Não há senha configurada."); return; }
    if (!confirm("Remover a senha de acesso?")) return;
    removerSenha();
    statusSenha();
    alert("Senha removida.");
  };
}

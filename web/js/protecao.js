// Configurações → Base protegida com senha: ligar, trocar a senha, nova chave
// de recuperação e tirar a proteção, aqui no app (js/cripto.js faz a parte
// do embaralhamento, no mesmo formato do programa do computador).
//
// Quem sincroniza pelo computador (Tailscale) liga e tira a proteção no
// programa: lá os botões daqui ficam escondidos. Pelo Google Drive, a mudança
// feita aqui vai para o dados.db de lá, e os outros aparelhos acompanham (o
// programa do computador a partir da versão 1.09).

import * as cripto from "./cripto.js";
import { temSenha, removerSenha } from "./senha.js";
import { protegerCopias } from "./backup.js";
import * as nuvem from "./nuvem.js";
import { toast } from "./ui.js";

const $ = (id) => document.getElementById(id);
const pelaNuvem = () => ["gdrive", "onedrive"].includes(nuvem.provedorEscolhido());
const peloComputador = () => nuvem.provedorEscolhido() === "computador";

const AVISO_VERSOES =
  "Usa o programa do computador com este mesmo dados.db (pelo Google Drive)? Ele precisa ser a " +
  "versão 1.09 ou mais nova. Em outros aparelhos, a versão web precisa ser a 0.8.0 ou mais nova. " +
  "As mais antigas não abrem a base protegida (nada se perde: é só atualizar).";

// ── a situação, no quadro das Configurações ──────────────────────────────
export function statusProtecao() {
  const p = cripto.ativa();
  const pc = peloComputador();
  $("s-prot-status").innerHTML = p
    ? "<b class='senha-ativa'>A base está protegida com senha.</b> O dados.db e a cópia guardada neste aparelho ficam embaralhados."
    : "<b>A base não está protegida:</b> quem tiver o arquivo dados.db (no Google Drive, numa cópia) consegue ler os seus lançamentos.";
  $("s-prot-ligar").hidden = !!p || pc;
  for (const id of ["s-prot-trocar", "s-prot-chave", "s-prot-tirar"]) $(id).hidden = !p || pc;
  $("s-prot-botoes").hidden = pc;
  $("s-prot-lembrar-l").hidden = !p;
  $("s-prot-lembrar").checked = !!(p && p.lembrada);
  $("s-prot-nota").textContent = pc
    ? "A sincronização é pelo computador (Tailscale): a proteção é ligada, trocada e tirada no programa do " +
      "computador (Configurações → Proteger a base com senha), e este aparelho acompanha. Sem “Lembrar”, " +
      "o app pede a senha ao abrir e quando volta depois de 5 minutos fora da tela."
    : "Com a proteção, o dados.db (no Google Drive, no computador, nas cópias) e a cópia guardada neste " +
      "aparelho ficam embaralhados: sem a senha ou a chave de recuperação, não servem para nada. Sem " +
      "“Lembrar”, o app pede a senha ao abrir e quando volta depois de 5 minutos fora da tela.";
  $("s-senha-bloco").hidden = !!p && !temSenha();   // a senha de acesso antiga não é preciso
}

// ── a janela das senhas ──────────────────────────────────────────────────
/**
 * Abre a janela e espera a pessoa. `campos`: atual | atualOuRecuperacao | nova | lembrar.
 * `acao(valores)` roda ao confirmar; um erro dela aparece na própria janela.
 */
function janelaSenha({ titulo, texto, campos, botao = "Continuar", perigo = false, aviso = "", acao }) {
  const dlg = $("dlg-prot");
  let recuperacao = false;
  const tem = (c) => campos.includes(c);
  const modoAtual = () => {
    $("pr-atual-rot").textContent = recuperacao ? "Chave de recuperação" : "Senha atual";
    $("pr-atual").type = recuperacao ? "text" : "password";
    $("pr-atual").autocapitalize = recuperacao ? "characters" : "off";
    $("pr-atual").placeholder = recuperacao ? "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" : "";
    $("pr-esqueci").textContent = recuperacao ? "Usar a senha atual" : "Esqueci a senha atual (usar a chave de recuperação)";
    $("pr-atual").value = "";
  };
  $("pr-titulo").textContent = titulo;
  $("pr-texto").innerHTML = texto;
  $("pr-aviso").textContent = aviso;
  $("pr-atual-l").hidden = !tem("atual") && !tem("atualOuRecuperacao");
  $("pr-esqueci").hidden = !tem("atualOuRecuperacao");
  $("pr-nova-l").hidden = $("pr-repetir-l").hidden = !tem("nova");
  $("pr-nova-rot").textContent = tem("atual") || tem("atualOuRecuperacao") ? "Senha nova" : "Senha";
  $("pr-lembrar-l").hidden = !tem("lembrar");
  $("pr-lembrar").checked = false;
  for (const id of ["pr-nova", "pr-repetir"]) $(id).value = "";
  $("pr-erro").textContent = "";
  $("pr-ok").textContent = botao;
  $("pr-ok").className = perigo ? "perigo" : "primario";
  $("pr-ok").disabled = false;
  modoAtual();
  $("pr-esqueci").onclick = () => { recuperacao = !recuperacao; modoAtual(); $("pr-atual").focus(); };
  dlg.showModal();
  setTimeout(() => ($("pr-atual-l").hidden ? $("pr-nova") : $("pr-atual")).focus(), 50);

  return new Promise((ok) => {
    let feito = false;
    dlg.addEventListener("close", () => ok(feito), { once: true });
    $("pr-form").onsubmit = async (ev) => {
      ev.preventDefault();
      const erro = (t) => { $("pr-erro").textContent = t; };
      const v = {
        atual: $("pr-atual").value, recuperacao, nova: $("pr-nova").value,
        lembrar: tem("lembrar") && $("pr-lembrar").checked,
      };
      if (!$("pr-atual-l").hidden) {
        if (!v.atual) return erro(recuperacao ? "Digite a chave de recuperação." : "Digite a senha atual.");
        if (recuperacao && cripto.normalizarRecuperacao(v.atual).length !== 30) {
          return erro("A chave de recuperação tem 30 letras e números (6 grupos de 5).");
        }
      }
      if (tem("nova")) {
        if (v.nova.length < cripto.SENHA_MINIMA) return erro(`A senha precisa ter pelo menos ${cripto.SENHA_MINIMA} letras ou números.`);
        if (v.nova !== $("pr-repetir").value) return erro("As duas senhas não são iguais.");
      }
      $("pr-ok").disabled = true;
      erro("Um momento…");
      try {
        await acao(v);
      } catch (e) {
        $("pr-ok").disabled = false;
        return erro(e instanceof cripto.ErroSenhaBase ? e.message : `Não deu certo: ${e.message || e}`);
      }
      feito = true;
      dlg.close();
    };
  });
}

/** Mostra a chave de recuperação; true só depois de a pessoa dizer que guardou. */
function janelaChave(chave) {
  const dlg = $("dlg-prot-chave");
  $("pk-chave").textContent = chave;
  $("pk-msg").textContent = "";
  $("pk-guardei").checked = false;
  $("pk-ok").disabled = true;
  $("pk-guardei").onchange = () => { $("pk-ok").disabled = !$("pk-guardei").checked; };
  $("pk-copiar").onclick = async () => {
    try {
      await navigator.clipboard.writeText(chave);
      $("pk-msg").textContent = "Copiada. Cole num lugar seguro (e não deixe só na área de transferência).";
    } catch (_) {
      $("pk-msg").textContent = "Não deu para copiar: anote a chave à mão.";
    }
  };
  $("pk-salvar").onclick = () => {
    const agora = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    const texto = `Fluxo de Caixa — chave de recuperação da base\nCriada em: ${agora}\n\n${chave}\n\n` +
      "Use esta chave se esquecer a senha (\"Esqueci a senha\").\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([texto], { type: "text/plain;charset=utf-8" }));
    a.download = "Chave de recuperacao - Fluxo de Caixa.txt";   // (sem acento: com ele, o Chrome troca o nome por "download")
    a.hidden = true;
    document.body.append(a);          // (fora da página, alguns navegadores ignoram o nome do arquivo)
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
    $("pk-msg").textContent = "Arquivo salvo (em Downloads). Guarde-o longe do dados.db.";
  };
  dlg.returnValue = "";
  dlg.showModal();
  return new Promise((ok) => {
    $("pk-form").onsubmit = (ev) => { ev.preventDefault(); if (!$("pk-ok").disabled) { dlg.returnValue = "ok"; dlg.close(); } };
    dlg.addEventListener("close", () => ok(dlg.returnValue === "ok"), { once: true });
  });
}

const segredoAtual = (v) => (v.recuperacao ? { recuperacao: v.atual } : { senha: v.atual });

/** A mudança vai para o dados.db da sincronização (se houver) na hora. */
function enviar() {
  if (nuvem.ativo()) nuvem.sincronizar();
}

// ── as quatro ações ──────────────────────────────────────────────────────
async function proteger() {
  let escolha = null;
  const ok = await janelaSenha({
    titulo: "Proteger a base com senha",
    texto: "O dados.db passa a ser gravado <b>embaralhado</b>: sem a senha, o arquivo não serve para nada, " +
      "mesmo no Google Drive. Depois, o app mostra uma <b>chave de recuperação</b>, que abre a base se você " +
      "esquecer a senha.",
    campos: ["nova", "lembrar"],
    aviso: AVISO_VERSOES,
    acao: async (v) => { escolha = v; },
  });
  if (!ok) return;
  const chave = cripto.novaChaveDeRecuperacao();
  if (!(await janelaChave(chave))) return;
  try {
    await cripto.ligar(escolha.nova, chave, escolha.lembrar);
  } catch (e) {
    alert(`Não deu certo: ${e.message || e}`);
    return;
  }
  if (temSenha()) removerSenha();     // a senha de acesso antiga não é mais preciso (como no programa)
  const copias = await protegerCopias().catch(() => 0);
  enviar();
  let msg = "Pronto: a base está protegida com senha.";
  if (copias) msg += `\n\nOs backups automáticos da pasta (${copias}) também foram protegidos.`;
  if (pelaNuvem()) {
    msg += `\n\nO dados.db do ${nuvem.nomeNuvem()} também vai embaralhado. A nuvem ainda guarda por alguns ` +
      "dias as versões antigas do arquivo, sem a proteção. Para apagá-las, no site do Google Drive: botão " +
      "direito no dados.db > Informações do arquivo > Gerenciar versões.";
  }
  msg += "\n\nNos outros aparelhos, o app vai pedir esta mesma senha.";
  alert(msg);
}

async function trocarSenha() {
  const ok = await janelaSenha({
    titulo: "Trocar a senha",
    texto: "A chave de recuperação continua a mesma.",
    campos: ["atualOuRecuperacao", "nova"],
    botao: "Trocar",
    acao: (v) => cripto.trocarSenha(segredoAtual(v), v.nova),
  });
  if (!ok) return;
  enviar();
  alert("Senha trocada. Nos outros aparelhos, use a senha nova.");
}

async function novaChave() {
  let senha = "";
  const ok = await janelaSenha({
    titulo: "Nova chave de recuperação",
    texto: "Uma chave de recuperação nova substitui a antiga, que deixa de abrir a base. Digite a senha atual para continuar.",
    campos: ["atual"],
    acao: async (v) => {
      if (!(await cripto.confere({ senha: v.atual }))) throw new cripto.ErroSenhaBase("A senha atual está errada.");
      senha = v.atual;
    },
  });
  if (!ok) return;
  const chave = cripto.novaChaveDeRecuperacao();
  if (!(await janelaChave(chave))) return;
  try {
    await cripto.trocarRecuperacao(senha, chave);
  } catch (e) {
    alert(`Não deu certo: ${e.message || e}`);
    return;
  }
  enviar();
  alert("Pronto: vale a chave nova. A antiga não abre mais a base.");
}

async function tirar() {
  const ok = await janelaSenha({
    titulo: "Tirar a proteção",
    texto: "O dados.db volta a ser gravado <b>sem embaralhar</b>: quem tiver o arquivo consegue ler os seus " +
      "lançamentos. Os backups antigos continuam protegidos (abrem com a senha). Digite a senha atual para continuar.",
    campos: ["atual"],
    botao: "Tirar a proteção",
    perigo: true,
    acao: (v) => cripto.tirar(v.atual),
  });
  if (!ok) return;
  enviar();
  alert("Pronto: a base não está mais protegida com senha.");
}

export function iniciarProtecao() {
  statusProtecao();
  cripto.aoMudar(statusProtecao);
  document.addEventListener("nuvem-desenhada", statusProtecao);
  $("s-prot-ligar").onclick = proteger;
  $("s-prot-trocar").onclick = trocarSenha;
  $("s-prot-chave").onclick = novaChave;
  $("s-prot-tirar").onclick = tirar;
  $("s-prot-lembrar").onchange = async () => {
    await cripto.lembrarAqui($("s-prot-lembrar").checked);
    toast($("s-prot-lembrar").checked ? "A senha fica lembrada neste aparelho."
      : "Neste aparelho, o app vai pedir a senha ao abrir e ao voltar depois de 5 minutos fora da tela.");
  };
}

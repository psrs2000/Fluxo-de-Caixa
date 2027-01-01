// Backup automático, como no programa do computador: grava uma cópia do
// dados.db (backup_auto_AAAAMMDD_HHMMSS.db) numa pasta escolhida e mantém só
// as 10 mais recentes. Só funciona onde o navegador deixa o site gravar numa
// pasta (Chrome e Edge no computador). No celular fica o lembrete de cópia.
//
// O desktop grava ao fechar o programa; na web "fechar" nem sempre é
// detectável, então a cópia é gravada quando os dados mudam (2 minutos depois
// da última alteração, ou antes, ao sair do app). Cada abertura do app usa um
// arquivo só, que vai sendo atualizado — então cada abertura vira um backup.

import * as db from "./db.js";
import { lerConfig, gravarConfig, registrarCopia, toast } from "./ui.js";
import { esc } from "./util.js";

const CHAVE = "fluxo.backup", OBJ_PASTA = "pasta-backup";
const MANTER = 10;
const ESPERA = 2 * 60000;
const $ = (id) => document.getElementById(id);
export const suportado = typeof window.showDirectoryPicker === "function";

let pendente = false, timer = null, andamento = null, arquivoSessao = null, diaSessao = null;
let avisoAdiado = false;

const estado = () => lerConfig(CHAVE, { ligado: false, pasta: "", ultimo: 0, arquivo: "", erro: "" });
function gravar(mudancas) {
  gravarConfig(CHAVE, { ...estado(), ...mudancas });
  desenhar();
}

async function pasta() {
  try { return (await db.lerObjeto(OBJ_PASTA)) || null; } catch (_) { return null; }
}

async function permitido(h, pedir = false) {
  const op = { mode: "readwrite" };
  if (await h.queryPermission(op) === "granted") return true;
  if (!pedir) return false;
  try { return (await h.requestPermission(op)) === "granted"; } catch (_) { return false; }
}

const z = (n) => String(n).padStart(2, "0");
function nomeArquivo() {
  const d = new Date(), hoje = d.toDateString();
  if (!arquivoSessao || diaSessao !== hoje) {
    arquivoSessao = `backup_auto_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_` +
      `${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.db`;
    diaSessao = hoje;
  }
  return arquivoSessao;
}

/** Grava a cópia (se ligado e se houve alteração, ou se `forcar`). */
export function fazerBackup({ pedir = false, forcar = false } = {}) {
  if (andamento) return andamento;
  andamento = (async () => {
    const e = estado();
    if (!suportado || !e.ligado || (!pendente && !forcar)) return false;
    const h = await pasta();
    if (!h) { gravar({ erro: "Escolha a pasta do backup." }); return false; }
    if (!(await permitido(h, pedir))) { mostrarAviso(true); return false; }
    pendente = false;
    try {
      const nome = nomeArquivo();
      const arq = await h.getFileHandle(nome, { create: true });
      const w = await arq.createWritable();
      await w.write(await db.exportarArquivo());   // embaralhado, se a base é protegida
      await w.close();
      // só os 10 mais recentes, pelo nome (que tem data e hora), como no desktop
      const nomes = [];
      for await (const [n, item] of h.entries()) {
        if (item.kind === "file" && /^backup_auto_.*\.db$/.test(n)) nomes.push(n);
      }
      nomes.sort().reverse();
      for (const velho of nomes.slice(MANTER)) {
        try { await h.removeEntry(velho); } catch (_) { /* ignora */ }
      }
      gravar({ ultimo: Date.now(), arquivo: nome, erro: "" });
      registrarCopia();
      mostrarAviso(false);
      return true;
    } catch (err) {
      pendente = true;
      gravar({ erro: `Não foi possível gravar o backup: ${err.message || err}` });
      return false;
    }
  })();
  return andamento.finally(() => { andamento = null; });
}

/**
 * A base acabou de ser protegida aqui: embaralha, com a mesma chave, os backups
 * antigos da pasta (se o navegador já deixa gravar nela). Devolve quantos.
 */
export async function protegerCopias() {
  const e = estado();
  if (!suportado || !e.ligado) return 0;
  const h = await pasta();
  if (!h || !(await permitido(h, false))) return 0;
  let feitas = 0;
  for await (const [n, item] of h.entries()) {
    if (item.kind !== "file" || !/^backup_auto_.*\.db$/.test(n)) continue;
    try {
      const bytes = new Uint8Array(await (await item.getFile()).arrayBuffer());
      if (new TextDecoder().decode(bytes.slice(0, 15)) !== "SQLite format 3") continue;
      const selado = await db.selarCopia(bytes);
      const w = await item.createWritable();
      await w.write(selado);
      await w.close();
      feitas++;
    } catch (_) { /* fica como estava */ }
  }
  pendente = true;            // e a cópia desta abertura vai embaralhada
  fazerBackup();
  return feitas;
}

async function escolherPasta() {
  let h;
  try {
    h = await window.showDirectoryPicker({ id: "fluxo-backup", mode: "readwrite", startIn: "documents" });
  } catch (e) {
    if (e.name !== "AbortError") alert(`Não foi possível usar essa pasta: ${e.message}`);
    return false;
  }
  await db.guardarObjeto(OBJ_PASTA, h);
  arquivoSessao = null;
  gravar({ ligado: true, pasta: h.name, erro: "" });
  if (await fazerBackup({ pedir: true, forcar: true })) {
    toast(`Backup automático ligado: cópia gravada na pasta “${h.name}”.`);
  }
  return true;
}

/** Aviso na aba Dados quando falta a permissão do navegador para gravar na pasta. */
function mostrarAviso(sim) {
  const el = $("d-backup");
  el.hidden = !sim || avisoAdiado;
  if (el.hidden) return;
  el.innerHTML = `<span>💾 Backup automático pausado: o navegador pede a sua permissão para gravar na pasta
    “${esc(estado().pasta)}”.</span>
    <button type="button" class="primario" data-acao="permitir">Permitir</button>
    <button type="button" data-acao="depois">Depois</button>`;
  el.querySelector('[data-acao="permitir"]').onclick = async () => {
    const h = await pasta();
    if (h && await permitido(h, true)) {
      mostrarAviso(false);
      if (pendente) fazerBackup();
    }
  };
  el.querySelector('[data-acao="depois"]').onclick = () => { avisoAdiado = true; el.hidden = true; };
}

async function verificarPermissao(pedir) {
  const e = estado();
  if (!suportado || !e.ligado) return mostrarAviso(false);
  const h = await pasta();
  if (h) mostrarAviso(!(await permitido(h, pedir)));
}

function desenhar() {
  const e = estado();
  $("b-nao").hidden = suportado;
  $("b-controles").hidden = !suportado;
  if (!suportado) return;
  $("b-ligado").checked = e.ligado;
  $("b-pasta-txt").innerHTML = e.pasta
    ? `Pasta: <b>${esc(e.pasta)}</b>` : "Nenhuma pasta escolhida ainda.";
  $("b-agora").hidden = !e.ligado || !e.pasta;
  const quando = e.ultimo ? new Date(e.ultimo).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
  $("b-status").innerHTML = (e.ultimo && e.ligado ? `Último backup automático: <b>${esc(quando)}</b> (${esc(e.arquivo)}).` : "") +
    (e.erro && e.ligado ? `<br><span class="neg">${esc(e.erro)}</span>` : "");
}

export function iniciarBackup() {
  db.aoMudar(() => {
    if (!estado().ligado) return;
    pendente = true;
    clearTimeout(timer);
    timer = setTimeout(() => fazerBackup(), ESPERA);
  });
  // ao sair do app (trocar de janela, minimizar, fechar) grava o que estiver pendente
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && pendente) fazerBackup();
  });
  window.addEventListener("pagehide", () => { if (pendente) fazerBackup(); });
  // o toque em "Entrar" (senha) serve para o navegador liberar a pasta
  document.addEventListener("destravado", () => verificarPermissao(true));

  $("b-ligado").onchange = async () => {
    if (!$("b-ligado").checked) { gravar({ ligado: false }); mostrarAviso(false); return; }
    if (!(await pasta())) {
      if (!(await escolherPasta())) $("b-ligado").checked = false;
      return;
    }
    gravar({ ligado: true });
    if (await fazerBackup({ pedir: true, forcar: true })) toast("Backup automático ligado.");
  };
  $("b-pasta").onclick = escolherPasta;
  $("b-agora").onclick = async () => {
    if (await fazerBackup({ pedir: true, forcar: true })) toast(`Backup gravado: ${estado().arquivo}`);
  };
  desenhar();
  verificarPermissao(false);
}

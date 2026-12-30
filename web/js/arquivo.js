// Aba Arquivo: levar/trazer a base do computador, importar planilha,
// exportar para Excel, instalar o app e apagar os dados do aparelho.

import * as db from "./db.js";
import * as cripto from "./cripto.js";
import { parseData, esc } from "./util.js";
import { toast, registrarCopia } from "./ui.js";
import { ativo as nuvemAtiva, nomeNuvem } from "./nuvem.js";
import { limpar as limparDesfazer } from "./desfazer.js";

const $ = (id) => document.getElementById(id);

export function iniciarArquivo() {
  $("a-abrir-db").onchange = (ev) => abrirDb(ev.target);
  $("a-importar").onchange = (ev) => importarPlanilha(ev.target);
  $("a-modelo").onclick = baixarModelo;
  $("a-compartilhar").onclick = compartilharDb;
  $("a-baixar").onclick = baixarDb;
  $("a-excel").onclick = () => exportarExcel();
  $("a-apagar").onclick = apagarTudo;
  // instalação: o convite do navegador é guardado logo no início (index.html)
  $("a-instalar").onclick = async () => {
    const convite = window.conviteInstalar;
    if (!convite) return;
    convite.prompt();
    await convite.userChoice;
    window.conviteInstalar = null;
    estadoInstalacao();
  };
  document.addEventListener("pode-instalar", estadoInstalacao);
  document.addEventListener("app-instalado", () => {
    estadoInstalacao();
    toast("App instalado: procure o ícone “Fluxo de Caixa”.");
  });
  estadoInstalacao();
  faixaIphone();
  db.aoMudar(faixaIphone);
  // o botão "Compartilhar" só aparece onde o aparelho permite enviar arquivos
  $("a-compartilhar").hidden = !podeCompartilhar();
  db.aoMudar(desenharResumo);
  desenharResumo();
}

const instalado = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function estadoInstalacao() {
  const jaInstalado = instalado();
  $("a-instalado").hidden = !jaInstalado;
  $("a-como-instalar").hidden = jaInstalado;
  $("a-instalar").hidden = jaInstalado || !window.conviteInstalar;
}

// ── iPhone/iPad: lá nenhum site pode mostrar "Instalar", então uma faixa ensina o caminho ──
const ICONE_COMPARTILHAR = `<svg class="ico-comp" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
  <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

function aparelhoApple() {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
  return /iPhone|iPod/.test(ua) ? "iPhone" : null;
}

function faixaIphone() {
  const el = $("d-ios"), aparelho = aparelhoApple();
  let adiado = 0;
  try { adiado = Number(localStorage.getItem("fluxo.iosAdiado")) || 0; } catch (_) { /* ignora */ }
  const mostrar = !!aparelho && !instalado() && Date.now() > adiado;
  el.hidden = !mostrar;
  if (!mostrar) return;
  el.innerHTML = `<span><b>📲 Instale o app no ${aparelho}:</b> toque em <b>Compartilhar</b> ${ICONE_COMPARTILHAR}
      (na barra do Safari ou dentro do menu ⋯) e escolha <b>Adicionar à Tela de Início</b>.
      Instalado, ele abre como aplicativo, funciona sem internet e o ${aparelho} não apaga os dados.</span>` +
    (db.registros().length ? `<span class="faixa-obs">Os dados do app instalado ficam separados dos do Safari:
      antes, leve os lançamentos com Arquivo → <b>Compartilhar dados.db</b> (ou Baixar cópia) e, no app
      instalado, use <b>Abrir dados.db</b>.</span>` : "") +
    `<button type="button" data-acao="depois">Depois</button>
     <button type="button" data-acao="nunca">Não mostrar mais</button>`;
  const adiar = (ms) => {
    try { localStorage.setItem("fluxo.iosAdiado", String(Date.now() + ms)); } catch (_) { /* ignora */ }
    el.hidden = true;
  };
  el.querySelector('[data-acao="depois"]').onclick = () => adiar(7 * 86400000);
  el.querySelector('[data-acao="nunca"]').onclick = () => adiar(100 * 365 * 86400000);
}

async function desenharResumo() {
  const r = db.resumo();
  let persistente = "";
  if (navigator.storage && navigator.storage.persisted) {
    try {
      persistente = (await navigator.storage.persisted())
        ? "Protegidos contra limpeza automática do navegador."
        : "O navegador pode apagá-los se faltar espaço: instale o app e faça cópias de vez em quando.";
    } catch (_) { /* ignora */ }
  }
  $("a-resumo").innerHTML = r.total
    ? `<b>${r.total}</b> lançamento${r.total > 1 ? "s" : ""} neste aparelho` +
      (r.de ? `, de <b>${esc(r.de)}</b> a <b>${esc(r.ate)}</b>.` : ".") +
      (persistente ? `<br><small>${persistente}</small>` : "")
    : "Nenhum lançamento neste aparelho ainda.";
}

function nomeArquivo(ext, prefixo = "dados") {
  const n = new Date(), z = (x) => String(x).padStart(2, "0");
  return `${prefixo}_${n.getFullYear()}${z(n.getMonth() + 1)}${z(n.getDate())}_${z(n.getHours())}${z(n.getMinutes())}.${ext}`;
}

function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function podeCompartilhar() {
  const teste = new File([new Uint8Array(1)], "dados.db", { type: "application/octet-stream" });
  return !!(navigator.canShare && navigator.canShare({ files: [teste] }));
}

async function baixarDb() {
  baixar(new Blob([await db.exportarArquivo()], { type: "application/x-sqlite3" }), nomeArquivo("db"));
  registrarCopia();
}

async function compartilharDb() {
  await db.salvarAgora();
  const arq = new File([await db.exportarArquivo()], "dados.db", { type: "application/octet-stream" });
  try {
    await navigator.share({ files: [arq], title: "Fluxo de Caixa — dados.db" });
    registrarCopia();
  } catch (e) {
    if (e.name !== "AbortError") toast("Não foi possível compartilhar. Use “Baixar cópia”.");
  }
}

/** Cópia de segurança: compartilha (celular) ou baixa o dados.db. */
export async function fazerCopia() {
  if (podeCompartilhar()) await compartilharDb();
  else await baixarDb();
}

/** Abre um dados.db escolhido no aparelho. Devolve true se abriu. */
export async function abrirDb(input) {
  const arq = input.files[0];
  input.value = "";
  if (!arq) return false;
  let bytes = new Uint8Array(await arq.arrayBuffer());
  const protegido = cripto.protegido(bytes);
  // confere a "assinatura" do SQLite antes de perguntar qualquer coisa
  const cab = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(16, bytes.byteLength)));
  if (!protegido && cab !== "SQLite format 3\0") {
    alert("Este arquivo não é um banco do Fluxo de Caixa (dados.db).");
    return false;
  }
  const n = db.registros().length;
  const nuvem = nuvemAtiva() ? `\n\nCOM A SINCRONIZAÇÃO LIGADA, isso substitui também os dados do dados.db do ${nomeNuvem()}.` : "";
  if ((n || nuvem) && !confirm(`Isso SUBSTITUI os ${n} lançamentos deste aparelho pelos do arquivo “${arq.name}”. Continuar?${nuvem}\n\nDica: antes, use “Baixar cópia” se quiser guardar os atuais.`)) return false;
  try {
    // com a sincronização ligada, a proteção é a do dados.db de lá; sem ela, a do arquivo aberto
    const segue = !nuvemAtiva();
    if (protegido || segue) bytes = await cripto.abrir(bytes, { motivo: "arquivo", segue });
  } catch (e) {
    alert(e.message);
    return false;
  }
  try {
    db.abrirArquivo(bytes);
    registrarCopia();      // a base veio de um arquivo que existe fora do aparelho
    toast(`Base aberta: ${db.registros().length} lançamentos.`);
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
}

// ── planilhas ─────────────────────────────────────────────────────────
function carregarXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "vendor/xlsx.full.min.js";
    s.onload = () => ok(window.XLSX);
    s.onerror = () => erro(new Error("Não foi possível carregar o leitor de planilhas."));
    document.head.appendChild(s);
  });
}

/** Lê CSV mantendo tudo como texto (datas dd/mm não viram datas americanas). */
function lerCsv(texto) {
  texto = texto.replace(/^﻿/, "");
  const primeira = texto.split(/\r?\n/, 1)[0];
  const sep = [";", ",", "\t"].sort((a, b) => primeira.split(b).length - primeira.split(a).length)[0];
  const linhas = [];
  let campo = "", linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); campo = "";
      if (linha.some((x) => x !== "")) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.some((x) => x !== "")) linhas.push(linha);
  const [cab, ...resto] = linhas;
  return (resto || []).map((l) => Object.fromEntries(cab.map((h, j) => [h, l[j] ?? ""])));
}

async function lerPlanilha(arq) {
  const buf = await arq.arrayBuffer();
  if (/\.(csv|txt)$/i.test(arq.name)) {
    let texto;
    try { texto = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (_) { texto = new TextDecoder("windows-1252").decode(buf); }
    return lerCsv(texto);
  }
  const XLSX = await carregarXlsx();
  const wb = XLSX.read(buf, { type: "array", cellDates: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { raw: true, defval: "" });
}

/** Planilha modelo pronta (gerada pelo programa do computador, com o mesmo conteúdo). */
async function baixarModelo() {
  try {
    const r = await fetch("modelo_importacao.xlsx");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    baixar(await r.blob(), "modelo_importacao.xlsx");
    toast("Planilha modelo baixada: preencha a aba Lançamentos e importe aqui.");
  } catch (_) {
    alert("Não foi possível baixar a planilha modelo. Verifique a internet e tente de novo.");
  }
}

const qtd = (n) => `${n} ${n === 1 ? "lançamento" : "lançamentos"}`;

/** Linha sem nada preenchido (ex.: linha em branco no meio da planilha). */
const linhaVazia = (l) => Object.values(l).every((v) => v == null || String(v).trim() === "");

async function importarPlanilha(input) {
  const arq = input.files[0];
  input.value = "";
  if (!arq) return;
  const modo = document.querySelector('input[name="a-modo"]:checked').value;
  try {
    const linhas = (await lerPlanilha(arq)).filter((l) => !linhaVazia(l));
    if (!linhas.length) { alert("A planilha não tem lançamentos para importar."); return; }
    const aviso = modo === "substituir"
      ? `ATENÇÃO: isso APAGA os ${db.registros().length} lançamentos deste aparelho${nuvemAtiva() ? ` (e do dados.db do ${nomeNuvem()}, porque a sincronização está ligada)` : ""} e também as Categorias, Sub-Categorias e Transações cadastradas, e importa ${linhas.length} de “${arq.name}”. As categorias são criadas de novo a partir da planilha, com a grafia dela. Continuar?`
      : `Acrescentar ${qtd(linhas.length)} de “${arq.name}”?`;
    if (!confirm(aviso)) return;
    const n = db.importarLinhas(linhas, modo);
    limparDesfazer();                 // depois de importar, os passos antigos não valem mais
    toast(`${qtd(n)} ${n === 1 ? "importado" : "importados"}.`);
  } catch (e) {
    alert(`Erro ao importar: ${e.message}`);
  }
}

/** Exporta lançamentos para Excel (todos, ou só a lista filtrada da aba Dados). */
export async function exportarExcel(regs = db.registros(), prefixo = "dados") {
  if (!regs.length) { toast("Não há lançamentos para exportar."); return false; }
  let XLSX;
  try { XLSX = await carregarXlsx(); } catch (e) { alert(e.message); return; }
  const cab = ["id", "Data", "Mês", "Ano", "Categoria", "Sub_Categoria", "Transação", "Descrição", "Valor"];
  const ws = XLSX.utils.aoa_to_sheet([cab, ...regs.map((r) => [
    r.id, r.Data, r.Mes, r.Ano, r.Categoria, r.Sub_Categoria, r.Transacao, r.Descricao, r.Valor])]);
  // Data como data de verdade do Excel (igual à exportação do desktop)
  regs.forEach((r, i) => {
    const p = parseData(r.Data);
    if (!p) return;
    const celula = ws[XLSX.utils.encode_cell({ r: i + 1, c: 1 })];
    celula.t = "n";
    celula.v = Date.UTC(p.a, p.m - 1, p.d, p.h, p.mi, p.s) / 86400000 + 25569;
    celula.z = "dd/mm/yyyy hh:mm";
  });
  ws["!cols"] = [6, 17, 5, 6, 20, 24, 14, 30, 12].map((w) => ({ wch: w }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Dados");
  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  baixar(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeArquivo("xlsx", prefixo));
  return true;
}

/** CSV como o do desktop: separador ";", UTF-8 com BOM, data dd/mm/aaaa hh:mm:ss. */
export function exportarCsv(regs, prefixo = "dados") {
  if (!regs.length) { toast("Não há lançamentos para exportar."); return false; }
  const campo = (v) => {
    const t = v == null ? "" : String(v);
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const z = (x) => String(x).padStart(2, "0");
  const data = (txt) => {
    const p = parseData(txt);
    return p ? `${z(p.d)}/${z(p.m)}/${p.a} ${z(p.h)}:${z(p.mi)}:${z(p.s)}` : txt || "";
  };
  // valor com vírgula decimal, para o Excel em português já abrir como número
  const valor = (v) => (Number.isFinite(v) ? String(v).replace(".", ",") : "");
  const linhas = [["id", "Data", "Mês", "Ano", "Categoria", "Sub-Categoria", "Transação", "Descrição", "Valor"],
    ...regs.map((r) => [r.id, data(r.Data), r.Mes ?? "", r.Ano ?? "", r.Categoria, r.Sub_Categoria,
      r.Transacao, r.Descricao, valor(r.Valor)])];
  const texto = "\ufeff" + linhas.map((l) => l.map(campo).join(";")).join("\r\n") + "\r\n";
  baixar(new Blob([texto], { type: "text/csv;charset=utf-8" }), nomeArquivo("csv", prefixo));
  return true;
}

async function apagarTudo() {
  const n = db.registros().length;
  const nuvem = nuvemAtiva() ? `\n\nA sincronização com o ${nomeNuvem()} será desligada; o arquivo do ${nomeNuvem()} NÃO é apagado.` : "";
  if (!confirm(`Apagar TODOS os ${n} lançamentos deste aparelho? Isso não pode ser desfeito.${nuvem}`)) return;
  if (!confirm("Tem certeza mesmo? Se não tiver uma cópia (dados.db), os dados serão perdidos.")) return;
  await db.apagarTudo();
  toast("Dados deste aparelho apagados.");
}

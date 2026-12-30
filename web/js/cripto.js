// Base protegida com senha: o MESMO formato do programa do computador.
//
//   FLUXOCX1 | tamanho do cabeçalho (4 bytes) | cabeçalho (JSON) |
//   iv (12 bytes) | a base SQLite cifrada com a chave dos dados (AES-256-GCM)
//
// A chave dos dados vai no cabeçalho duas vezes: cifrada pela senha e pela
// chave de recuperação (PBKDF2-SHA256). A proteção é ligada (e a senha é
// trocada) no programa do computador; aqui o app só abre e grava a base
// embaralhada. A proteção segue o arquivo: se o dados.db da sincronização
// está protegido, tudo o que o app guarda e envia também vai embaralhado.

const enc = new TextEncoder();
const MAGICA = enc.encode("FLUXOCX1");
const AAD_CHAVE = enc.encode("FLUXOCX1-chave");
const OBJ_LEMBRADA = "cripto-chave";   // a chave lembrada neste aparelho (CryptoKey que não sai do navegador)

let atual = null;       // { id, cabBytes, cab, chave: CryptoKey, lembrada }
const ouvintes = new Set();

export class ErroSenhaBase extends Error {}

/** O arquivo (bytes) é uma base protegida com senha? */
export function protegido(bytes) {
  if (!bytes || bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== MAGICA[i]) return false;
  return true;
}

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const normalizarRecuperacao = (t) => String(t || "").toUpperCase().replace(/[^0-9A-Z]/g, "");

export function lerCabecalho(arq) {
  if (!protegido(arq)) throw new ErroSenhaBase("Este arquivo não é uma base protegida com senha.");
  const n = new DataView(arq.buffer, arq.byteOffset + 8, 4).getUint32(0, false);
  if (n <= 0 || 12 + n + 12 + 16 > arq.length) throw new ErroSenhaBase("O arquivo da base está danificado (ou incompleto).");
  const cabBytes = arq.slice(12, 12 + n);
  let cab;
  try {
    cab = JSON.parse(new TextDecoder().decode(cabBytes));
    if (!cab || !cab.id || !Array.isArray(cab.chaves)) throw new Error();
  } catch (_) {
    throw new ErroSenhaBase("O arquivo da base está danificado (ou incompleto).");
  }
  if ((cab.formato || 0) > 1) {
    throw new ErroSenhaBase("Esta base foi protegida por uma versão mais nova do programa. Atualize o app.");
  }
  return { cab, cabBytes };
}

async function desembrulhar(item, segredo) {
  try {
    const base = await crypto.subtle.importKey("raw", enc.encode(segredo), "PBKDF2", false, ["deriveKey"]);
    const kek = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: b64(item.sal), iterations: Number(item.iteracoes), hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const bruta = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64(item.iv), additionalData: AAD_CHAVE }, kek, b64(item.chave)));
    if (bruta.length !== 32) return null;
    const chave = await crypto.subtle.importKey("raw", bruta, "AES-GCM", false, ["encrypt", "decrypt"]);
    bruta.fill(0);
    return chave;
  } catch (_) {
    return null;
  }
}

/** A chave dos dados, aberta pela senha ou pela chave de recuperação (ou null). */
export async function chaveDoCabecalho(cab, { senha = null, recuperacao = null } = {}) {
  for (const item of cab.chaves) {
    let k = null;
    if (senha != null && item.tipo === "senha") k = await desembrulhar(item, String(senha).normalize("NFC"));
    else if (recuperacao != null && item.tipo === "recuperacao") k = await desembrulhar(item, normalizarRecuperacao(recuperacao));
    if (k) return k;
  }
  return null;
}

export async function decifrar(arq, chave) {
  const { cabBytes } = lerCabecalho(arq);
  const n = 12 + cabBytes.length;
  try {
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: arq.slice(n, n + 12), additionalData: arq.slice(0, n) }, chave, arq.slice(n + 12)));
  } catch (_) {
    throw new ErroSenhaBase("A chave não abre este arquivo (ou ele está danificado).");
  }
}

export async function cifrar(plano, chave, cabBytes) {
  const pre = new Uint8Array(12 + cabBytes.length);
  pre.set(MAGICA, 0);
  new DataView(pre.buffer).setUint32(8, cabBytes.length, false);
  pre.set(cabBytes, 12);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifra = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: pre }, chave, plano));
  const out = new Uint8Array(pre.length + 12 + cifra.length);
  out.set(pre, 0);
  out.set(iv, pre.length);
  out.set(cifra, pre.length + 12);
  return out;
}

// ── a base protegida em uso neste aparelho ────────────────────────────────
/** O cabeçalho da base em uso (para conferir a senha), ou null. */
export const cabecalhoAtual = () => (atual ? atual.cab : null);

/** A proteção em uso ({ id, lembrada }) ou null. */
export const ativa = () => (atual ? { id: atual.id, lembrada: !!atual.lembrada } : null);
export const aoMudar = (fn) => ouvintes.add(fn);
const avisar = () => { for (const fn of ouvintes) fn(ativa()); };

/** Passa a usar esta chave e este cabeçalho (o do arquivo mais recente). */
const mesmosBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export async function usar(cab, cabBytes, chave, lembrar = null) {
  const mesma = atual && atual.id === cab.id;
  // a senha trocada no computador muda só o cabeçalho: a cópia daqui é regravada com ele
  // (senão, ao abrir, a senha antiga ainda abriria a cópia deste aparelho)
  const mudou = !mesma || !mesmosBytes(atual.cabBytes, cabBytes);
  const lembrada = lembrar === "guardada" ? true : lembrar != null ? lembrar : !!(mesma && atual.lembrada);
  atual = { id: cab.id, cab, cabBytes, chave, lembrada };
  if (lembrar === true) await guardar({ id: cab.id, chave });
  else if (lembrar === false) await apagar();
  if (mudou || lembrar != null) avisar();
}

/** O arquivo deixou de ser protegido (a proteção foi tirada no computador). */
export async function esquecer() {
  if (!atual) return;
  atual = null;
  await apagar();
  avisar();
}

export async function lembrarAqui(sim) {
  if (!atual) return;
  atual.lembrada = !!sim;
  if (sim) await guardar({ id: atual.id, chave: atual.chave });
  else await apagar();
  avisar();
}

// a chave lembrada fica no IndexedDB do app, como CryptoKey "não extraível":
// o navegador a usa, mas nem o próprio app consegue ler o valor dela
let idb = null;   // { guardar, ler, apagar } (vem do db.js, para não haver import circular)
export function ligarArmazenamento(fns) { idb = fns; }
const guardar = (v) => (idb ? idb.guardar(OBJ_LEMBRADA, v) : null);
const apagar = async () => { try { if (idb) await idb.apagar(OBJ_LEMBRADA); } catch (_) { /* ignora */ } };
async function lembrada(id) {
  try {
    const v = idb ? await idb.ler(OBJ_LEMBRADA) : null;
    return v && v.id === id && v.chave ? v.chave : null;
  } catch (_) { return null; }
}

// quem pede a senha na tela (js/cofre.js): (cab, motivo) => Promise<{chave, lembrar}>, ou rejeita
let pedir = null;
export function quemPedeSenha(fn) { pedir = fn; }

/**
 * Abre um arquivo protegido e passa a usá-lo: com a chave em uso, com a
 * lembrada neste aparelho ou pedindo a senha. Devolve a base SQLite (bytes).
 * Arquivo comum: devolve como está (e, se `segue`, tira a proteção daqui).
 */
export async function abrir(arq, { motivo = "abrir", segue = true, pedirSenha = true } = {}) {
  if (!protegido(arq)) {
    if (segue) await esquecer();
    return arq;
  }
  const { cab, cabBytes } = lerCabecalho(arq);
  if (atual && atual.id === cab.id) {
    const plano = await decifrar(arq, atual.chave);
    if (segue) await usar(cab, cabBytes, atual.chave);   // ex.: a senha trocada no computador
    return plano;
  }
  const guardada = await lembrada(cab.id);
  if (guardada) {
    try {
      const plano = await decifrar(arq, guardada);
      if (segue) await usar(cab, cabBytes, guardada, "guardada");
      return plano;
    } catch (_) { /* a chave lembrada não serve mais: pede a senha */ }
  }
  if (!pedir || !pedirSenha) {
    const e = new ErroSenhaBase("O dados.db está protegido com senha. Para usá-lo, digite a senha.");
    e.cancelou = true;
    throw e;
  }
  const r = await pedir(cab, motivo);           // rejeita se a pessoa desistir
  const plano = await decifrar(arq, r.chave);
  if (segue) await usar(cab, cabBytes, r.chave, r.lembrar);
  return plano;
}

/** O que vai para fora (nuvem, computador, arquivo): embaralhado se a base está protegida. */
export async function selar(plano) {
  return atual ? cifrar(plano, atual.chave, atual.cabBytes) : plano;
}

/** Abre uma cópia guardada (só com a chave em uso; null se não der). */
export async function abrirCopia(arq) {
  if (!protegido(arq)) return arq;
  if (!atual) return null;
  try { return await decifrar(arq, atual.chave); } catch (_) { return null; }
}

/** A senha (ou a chave de recuperação) abre a base em uso? */
export async function confere({ senha = null, recuperacao = null }) {
  if (!atual) return false;
  const k = await chaveDoCabecalho(atual.cab, { senha, recuperacao });
  if (!k) return false;
  // a chave aberta precisa ser a mesma: cifra com uma e abre com a outra
  try {
    const teste = await cifrar(new Uint8Array([1, 2, 3]), k, atual.cabBytes);
    await decifrar(teste, atual.chave);
    return true;
  } catch (_) { return false; }
}

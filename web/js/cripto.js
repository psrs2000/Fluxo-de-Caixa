// Base protegida com senha: o MESMO formato do programa do computador.
//
//   FLUXOCX1 | tamanho do cabeçalho (4 bytes) | cabeçalho (JSON) |
//   iv (12 bytes) | a base SQLite cifrada com a chave dos dados (AES-256-GCM)
//
// A chave dos dados vai no cabeçalho duas vezes: cifrada pela senha e pela
// chave de recuperação (PBKDF2-SHA256). A proteção pode ser ligada, trocada e
// tirada aqui ou no programa do computador. A proteção segue o arquivo: se o
// dados.db da sincronização está protegido, tudo o que o app guarda e envia
// também vai embaralhado — menos quando a mudança foi feita AQUI e ainda não
// foi enviada (mudancaAEnviar): aí vale a daqui, até ela chegar lá.

const enc = new TextEncoder();
const MAGICA = enc.encode("FLUXOCX1");
const AAD_CHAVE = enc.encode("FLUXOCX1-chave");
const OBJ_LEMBRADA = "cripto-chave";   // a chave lembrada neste aparelho (CryptoKey que não sai do navegador)
const OBJ_ANTERIOR = "cripto-anterior"; // a chave de antes de tirar a proteção aqui, até o arquivo comum ser enviado
const A_ENVIAR = "fluxo.cripto.aEnviar"; // a proteção mudou aqui e falta enviar o arquivo do jeito novo
const ITERACOES = 600000;               // as mesmas do programa do computador
export const SENHA_MINIMA = 6;
const LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // sem 0/O, 1/I (como no programa)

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
const paraB64 = (b) => { let t = ""; for (const x of b) t += String.fromCharCode(x); return btoa(t); };
const sorteio = (n) => crypto.getRandomValues(new Uint8Array(n));
const nfc = (senha) => String(senha || "").normalize("NFC");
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

async function kekDe(segredo, sal, iteracoes, uso) {
  const base = await crypto.subtle.importKey("raw", enc.encode(segredo), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sal, iterations: iteracoes, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, [uso]);
}

/** A chave dos dados em bytes (só enquanto é preciso: quem chama apaga), ou null. */
async function desembrulharBruta(item, segredo) {
  try {
    const kek = await kekDe(segredo, b64(item.sal), Number(item.iteracoes), "decrypt");
    const bruta = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64(item.iv), additionalData: AAD_CHAVE }, kek, b64(item.chave)));
    if (bruta.length === 32) return bruta;
    bruta.fill(0);
    return null;
  } catch (_) {
    return null;
  }
}

/** A chave para usar: o navegador a guarda, e nem o app consegue ler o valor dela. */
const chaveDeUso = (bruta) => crypto.subtle.importKey("raw", bruta, "AES-GCM", false, ["encrypt", "decrypt"]);

/** A chave dos dados cifrada por um segredo (a senha ou a chave de recuperação). */
async function embrulhar(bruta, tipo, segredo) {
  const sal = sorteio(16), iv = sorteio(12);
  const kek = await kekDe(segredo, sal, ITERACOES, "encrypt");
  const cifra = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD_CHAVE }, kek, bruta));
  return { tipo, kdf: "pbkdf2-sha256", iteracoes: ITERACOES, sal: paraB64(sal), iv: paraB64(iv), chave: paraB64(cifra) };
}

const segredoDe = (item, { senha = null, recuperacao = null }) =>
  (senha != null && item.tipo === "senha" ? nfc(senha)
    : recuperacao != null && item.tipo === "recuperacao" ? normalizarRecuperacao(recuperacao) : null);

async function brutaDoCabecalho(cab, segredos) {
  for (const item of cab.chaves) {
    const s = segredoDe(item, segredos);
    const b = s == null ? null : await desembrulharBruta(item, s);
    if (b) return b;
  }
  return null;
}

/** A chave dos dados, aberta pela senha ou pela chave de recuperação (ou null). */
export async function chaveDoCabecalho(cab, segredos = {}) {
  const bruta = await brutaDoCabecalho(cab, segredos);
  if (!bruta) return null;
  try { return await chaveDeUso(bruta); } finally { bruta.fill(0); }
}

/** O cabeçalho em bytes, escrito como o programa escreve (chaves em ordem, sem espaços). */
function jsonOrdenado(v) {
  if (Array.isArray(v)) return `[${v.map(jsonOrdenado).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${jsonOrdenado(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}
const bytesDoCabecalho = (cab) => enc.encode(jsonOrdenado(cab));

/** 30 letras e números (150 bits), em grupos de 5, como no programa do computador. */
export function novaChaveDeRecuperacao() {
  let c = "";
  for (const x of sorteio(30)) c += LETRAS[x % LETRAS.length];   // 256 é múltiplo de 32: sem viés
  return c.match(/.{5}/g).join("-");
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
  if (!segue) {
    // a proteção foi tirada (ou trocada) aqui e o arquivo de lá ainda é o de antes
    const ant = await anterior(cab.id);
    if (ant) {
      try { return await decifrar(arq, ant); } catch (_) { /* pede a senha */ }
    }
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

/** Abre uma cópia guardada (com a chave em uso ou a de antes de tirar a proteção; null se não der). */
export async function abrirCopia(arq) {
  if (!protegido(arq)) return arq;
  for (const k of [atual && atual.chave, await anterior(lerCabecalhoOuNulo(arq))]) {
    if (!k) continue;
    try { return await decifrar(arq, k); } catch (_) { /* tenta a outra */ }
  }
  return null;
}

function lerCabecalhoOuNulo(arq) {
  try { return lerCabecalho(arq).cab.id; } catch (_) { return null; }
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

// ── ligar, trocar e tirar a proteção aqui ─────────────────────────────────
// Depois de cada uma, a cópia deste aparelho é regravada do jeito novo (aoMudar) e o
// arquivo da sincronização fica marcado para ir do jeito novo (mudancaAEnviar).

/** Marca que a proteção mudou aqui (o arquivo de lá ainda está do jeito antigo). */
function marcarAEnviar() {
  try { localStorage.setItem(A_ENVIAR, String(Date.now())); } catch (_) { /* ignora */ }
}

/** A proteção mudou aqui e falta enviar? Devolve a marca (para mudancaEnviada) ou "". */
export function mudancaAEnviar() {
  try { return localStorage.getItem(A_ENVIAR) || ""; } catch (_) { return ""; }
}

/** O arquivo já foi do jeito novo (ou a mudança perdeu a vez para a do arquivo de lá). */
export async function mudancaEnviada(marca) {
  if (!marca || mudancaAEnviar() !== marca) return;   // mudou de novo durante o envio: fica para o próximo
  try { localStorage.removeItem(A_ENVIAR); } catch (_) { /* ignora */ }
  try { if (idb) await idb.apagar(OBJ_ANTERIOR); } catch (_) { /* ignora */ }
}

async function anterior(id) {
  if (!id || !idb) return null;
  try {
    const v = await idb.ler(OBJ_ANTERIOR);
    return v && v.id === id && v.chave ? v.chave : null;
  } catch (_) { return null; }
}

function conferirSenhaNova(senha) {
  if (String(senha || "").length < SENHA_MINIMA) {
    throw new ErroSenhaBase(`A senha precisa ter pelo menos ${SENHA_MINIMA} letras ou números.`);
  }
}

/** A chave dos dados em bytes, aberta pela senha atual (ou pela chave de recuperação). */
async function brutaAtual(segredos) {
  if (!atual) throw new ErroSenhaBase("A base não está protegida com senha.");
  const bruta = await brutaDoCabecalho(atual.cab, segredos);
  if (!bruta) {
    throw new ErroSenhaBase(segredos.recuperacao != null ? "Chave de recuperação errada." : "A senha atual está errada.");
  }
  return bruta;
}

/** Protege a base com senha: sorteia a chave dos dados e a guarda com a senha e com a chave de recuperação. */
export async function ligar(senha, recuperacao, lembrar = false) {
  if (atual) throw new ErroSenhaBase("A base já está protegida com senha.");
  conferirSenhaNova(senha);
  if (normalizarRecuperacao(recuperacao).length !== 30) throw new ErroSenhaBase("Chave de recuperação inválida.");
  const bruta = sorteio(32);
  try {
    const id = Array.from(sorteio(16), (x) => x.toString(16).padStart(2, "0")).join("");
    const cab = { formato: 1, id, chaves: [
      await embrulhar(bruta, "senha", nfc(senha)),
      await embrulhar(bruta, "recuperacao", normalizarRecuperacao(recuperacao)),
    ] };
    const chave = await chaveDeUso(bruta);
    marcarAEnviar();
    await usar(cab, bytesDoCabecalho(cab), chave, !!lembrar);
  } finally {
    bruta.fill(0);
  }
}

async function trocarNoCabecalho(tipo, segredosAtuais, segredoNovo) {
  const bruta = await brutaAtual(segredosAtuais);
  try {
    const item = await embrulhar(bruta, tipo, segredoNovo);
    const chaves = atual.cab.chaves.filter((c) => c.tipo !== tipo);
    if (tipo === "senha") chaves.unshift(item); else chaves.push(item);   // a senha primeiro, como no programa
    const cab = { ...atual.cab, chaves };
    marcarAEnviar();
    await usar(cab, bytesDoCabecalho(cab), atual.chave);
  } finally {
    bruta.fill(0);
  }
}

/** Troca a senha (a chave de recuperação continua a mesma). */
export async function trocarSenha(segredosAtuais, nova) {
  conferirSenhaNova(nova);
  await trocarNoCabecalho("senha", segredosAtuais, nfc(nova));
}

/** Troca a chave de recuperação (a antiga deixa de abrir a base). */
export async function trocarRecuperacao(senhaAtual, nova) {
  if (normalizarRecuperacao(nova).length !== 30) throw new ErroSenhaBase("Chave de recuperação inválida.");
  await trocarNoCabecalho("recuperacao", { senha: senhaAtual }, normalizarRecuperacao(nova));
}

/** Tira a proteção: a base volta a ser gravada sem embaralhar. */
export async function tirar(senhaAtual) {
  const bruta = await brutaAtual({ senha: senhaAtual });
  bruta.fill(0);
  // a chave fica guardada até o arquivo comum chegar lá (para ainda ler o de lá, embaralhado)
  if (idb) await idb.guardar(OBJ_ANTERIOR, { id: atual.id, chave: atual.chave });
  marcarAEnviar();
  await esquecer();
}

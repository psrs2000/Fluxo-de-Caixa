// Conexão com o OneDrive da própria pessoa, sem servidor nosso no meio: o
// app conversa direto com a Microsoft (login) e com o Microsoft Graph
// (arquivos). O login usa o fluxo "código + PKCE" de apps de página única;
// a Microsoft limita a 24 horas a renovação automática nesse tipo de app,
// depois disso ela pede para entrar de novo (normalmente sem digitar nada).

import { ErroEntrar, ErroRede, ErroConflito, ErroNaoAchado, ErroJaExiste } from "./nuvem-erros.js";

// "ID do aplicativo (cliente)" do cadastro do app no Microsoft Entra.
// Vazio = sincronização com o OneDrive indisponível nesta versão.
export const CLIENT_ID = "";
const AUTORIDADE = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const ESCOPOS = "openid profile offline_access Files.ReadWrite";
const GRAPH = "https://graph.microsoft.com/v1.0";
const CHAVE = "fluxo.onedrive";              // tokens e conta
const CHAVE_LOGIN = "fluxo.onedrive.login";  // login em andamento (ida e volta da Microsoft)
const LIMITE_SIMPLES = 4 * 1024 * 1024;      // acima disso, envio em partes
const PEDACO = 10 * 320 * 1024;              // múltiplo de 320 KiB, como o Graph pede

export const id = "onedrive";
export const nome = "OneDrive";
export const contaNome = "conta Microsoft";
export const navegaPastas = true;        // dá para abrir as pastas do OneDrive e achar o arquivo
export const configurado = () => !!CLIENT_ID;
export const precisaRenovar = () => false; // a renovação é automática (até 24 h)

// ── tokens ──────────────────────────────────────────────────────────────
function lerTokens() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || null; } catch (_) { return null; }
}
function gravarTokens(t) {
  localStorage.setItem(CHAVE, JSON.stringify(t));
}
export const conectado = () => !!(lerTokens() || {}).refresh;
export const conta = () => (lerTokens() || {}).conta || null;
export function sair() {
  localStorage.removeItem(CHAVE);
  localStorage.removeItem(CHAVE_LOGIN);
}

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const aleatorio = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const desafio = async (v) => b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
// o endereço de volta tem de ser exatamente o cadastrado: a pasta do app
const urlRetorno = () => location.origin + location.pathname.replace(/index\.html$/, "");

/** Nome e e-mail da conta, lidos do "id_token" que vem junto no login. */
function lerConta(idToken) {
  try {
    const p = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(p), (c) => c.charCodeAt(0));
    const j = JSON.parse(new TextDecoder().decode(bytes));
    return { nome: j.name || "", email: j.preferred_username || j.email || "" };
  } catch (_) {
    return null;
  }
}

/**
 * Vai para a página de login da Microsoft; ela devolve a pessoa ao app com
 * um código no endereço, que `concluirLogin` troca pelos tokens.
 * `intencao` volta junto, para o app saber o que fazer depois.
 */
export async function entrar(intencao = "conectar") {
  const verificador = aleatorio(48), estado = aleatorio(16);
  localStorage.setItem(CHAVE_LOGIN, JSON.stringify({ verificador, estado, intencao }));
  const p = new URLSearchParams({
    client_id: CLIENT_ID, response_type: "code", response_mode: "fragment",
    redirect_uri: urlRetorno(), scope: ESCOPOS, state: estado,
    code_challenge: await desafio(verificador), code_challenge_method: "S256",
  });
  const c = conta();
  if (intencao === "conectar") p.set("prompt", "select_account");
  else if (c && c.email) p.set("login_hint", c.email);
  location.assign(`${AUTORIDADE}/authorize?${p}`);
}

/**
 * Se o app acabou de voltar do login, troca o código pelos tokens.
 * Devolve null (não era volta de login) ou { intencao, erro? }.
 */
export async function concluirLogin() {
  const h = new URLSearchParams(location.hash.replace(/^#/, ""));
  if (!h.has("code") && !h.has("error")) return null;
  let pedido = null;
  try { pedido = JSON.parse(localStorage.getItem(CHAVE_LOGIN)); } catch (_) { /* ignora */ }
  if (!pedido || h.get("state") !== pedido.estado) return null;          // não é um login deste provedor
  history.replaceState(null, "", location.pathname + location.search);   // limpa o endereço
  localStorage.removeItem(CHAVE_LOGIN);
  if (h.has("error")) {
    const cancelou = h.get("error") === "access_denied";
    return { intencao: pedido.intencao, cancelou, erro: cancelou ? "Login cancelado." : (h.get("error_description") || h.get("error")) };
  }
  try {
    await pedirToken({
      grant_type: "authorization_code", code: h.get("code"),
      redirect_uri: urlRetorno(), code_verifier: pedido.verificador,
    });
  } catch (e) {
    return { intencao: pedido.intencao, erro: e.message };
  }
  return { intencao: pedido.intencao };
}

async function pedirToken(params) {
  let r;
  try {
    r = await fetch(`${AUTORIDADE}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CLIENT_ID, scope: ESCOPOS, ...params }),
    });
  } catch (_) {
    throw new ErroRede();
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    if (r.status >= 500) throw new ErroRede("O login da Microsoft não respondeu. Tente daqui a pouco.");
    throw new ErroEntrar("A Microsoft pede para você entrar de novo na sua conta.");
  }
  const antes = lerTokens() || {};
  gravarTokens({
    access: j.access_token,
    expira: Date.now() + (Number(j.expires_in) || 3600) * 1000,
    refresh: j.refresh_token || antes.refresh,
    conta: (j.id_token && lerConta(j.id_token)) || antes.conta || null,
  });
}

let renovando = null;
async function token() {
  const t = lerTokens();
  if (!t || !t.refresh) throw new ErroEntrar();
  if (t.access && t.expira - Date.now() > 120000) return t.access;
  if (!renovando) {
    renovando = pedirToken({ grant_type: "refresh_token", refresh_token: t.refresh })
      .finally(() => { renovando = null; });
  }
  await renovando;
  return lerTokens().access;
}
function esquecerAcesso() {
  const t = lerTokens();
  if (t) gravarTokens({ ...t, access: "", expira: 0 });
}

// ── Graph ───────────────────────────────────────────────────────────────
async function chamar(caminho, op = {}, tentativa = 0) {
  const tk = await token();
  let r;
  try {
    r = await fetch(caminho.startsWith("http") ? caminho : GRAPH + caminho,
      { ...op, headers: { ...(op.headers || {}), Authorization: `Bearer ${tk}` } });
  } catch (_) {
    throw new ErroRede();
  }
  if (r.status === 401 && tentativa === 0) {     // token recusado: renova e tenta de novo
    esquecerAcesso();
    return chamar(caminho, op, 1);
  }
  if (r.status === 401) throw new ErroEntrar("A Microsoft pede para você entrar de novo na sua conta.");
  if (r.status === 429 || r.status >= 500) throw new ErroRede("O OneDrive está ocupado; tento de novo daqui a pouco.");
  return r;
}

async function erroGraph(r) {
  const j = await r.json().catch(() => ({}));
  const msg = (j.error && j.error.message) || `erro ${r.status}`;
  if (r.status === 507) return new Error("O OneDrive está sem espaço.");
  return new Error(`O OneDrive recusou o pedido: ${msg}`);
}

/** "OneDrive › Documentos › Fluxo de Caixa", a partir do caminho que o Graph informa. */
function caminhoDe(x) {
  const p = x.parentReference && x.parentReference.path;
  if (typeof p !== "string") return undefined;
  try {
    return ["OneDrive", ...decodeURIComponent(p.replace(/^\/drive\/root:?/, "")).split("/").filter(Boolean)].join(" › ");
  } catch (_) {
    return undefined;
  }
}

const item = (x) => ({
  id: x.id, nome: x.name, pasta: !!x.folder, tamanho: x.size || 0,
  modificado: x.lastModifiedDateTime || "", versao: x.eTag || "", cTag: x.cTag || "",
  download: x["@microsoft.graph.downloadUrl"] || "", caminho: caminhoDe(x),
});

/** Pastas e arquivos de uma pasta (null = a raiz do OneDrive). */
export async function listar(pastaId = null) {
  let url = `/me/drive/${pastaId ? `items/${encodeURIComponent(pastaId)}` : "root"}/children` +
    "?$select=id,name,size,folder,file,lastModifiedDateTime&$top=200";
  const itens = [];
  while (url) {
    const r = await chamar(url);
    if (r.status === 404) throw new ErroNaoAchado();
    if (!r.ok) throw await erroGraph(r);
    const j = await r.json();
    itens.push(...j.value.map(item));
    url = j["@odata.nextLink"] || null;
  }
  return itens;
}

/** Versão atual do arquivo (eTag/cTag) e o endereço para baixá-lo. */
export async function meta(id) {
  const r = await chamar(`/me/drive/items/${encodeURIComponent(id)}`);
  if (r.status === 404) throw new ErroNaoAchado();
  if (!r.ok) throw await erroGraph(r);
  return item(await r.json());
}

export async function baixar(m) {
  if (!m.download) m = await meta(m.id);
  let r;
  try {
    r = await fetch(m.download);      // endereço pré-autorizado: sem token
  } catch (_) {
    throw new ErroRede();
  }
  if (!r.ok) throw new ErroRede("Não foi possível baixar o arquivo do OneDrive.");
  return new Uint8Array(await r.arrayBuffer());
}

/**
 * Grava a versão nova por cima do arquivo — só se ele ainda for a versão `m`
 * (o OneDrive confere pelo eTag); se alguém mudou o arquivo, dá ErroConflito.
 */
export async function enviar(id, bytes, m) {
  const eTag = m.versao;
  const alvo = `/me/drive/items/${encodeURIComponent(id)}`;
  if (bytes.length <= LIMITE_SIMPLES) {
    const r = await chamar(`${alvo}/content`, {
      method: "PUT", body: bytes,
      headers: { "Content-Type": "application/octet-stream", "If-Match": eTag },
    });
    if (r.status === 412 || r.status === 409) throw new ErroConflito();
    if (r.status === 404) throw new ErroNaoAchado();
    if (!r.ok) throw await erroGraph(r);
    return item(await r.json());
  }
  const r = await chamar(`${alvo}/createUploadSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "If-Match": eTag },
    body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace" } }),
  });
  if (r.status === 412 || r.status === 409) throw new ErroConflito();
  if (r.status === 404) throw new ErroNaoAchado();
  if (!r.ok) throw await erroGraph(r);
  return enviarEmPartes((await r.json()).uploadUrl, bytes);
}

/** Cria um arquivo novo numa pasta (null = raiz); não sobrescreve um que exista. */
export async function criar(pastaId, nomeArquivo, bytes) {
  const alvo = `/me/drive/${pastaId ? `items/${encodeURIComponent(pastaId)}` : "root"}:/${encodeURIComponent(nomeArquivo)}:`;
  if (bytes.length <= LIMITE_SIMPLES) {
    const r = await chamar(`${alvo}/content?@microsoft.graph.conflictBehavior=fail`, {
      method: "PUT", body: bytes, headers: { "Content-Type": "application/octet-stream" },
    });
    if (r.status === 409) throw new ErroJaExiste(`Já existe um ${nomeArquivo} nesta pasta.`);
    if (!r.ok) throw await erroGraph(r);
    return item(await r.json());
  }
  const r = await chamar(`${alvo}/createUploadSession`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "fail" } }),
  });
  if (r.status === 409) throw new ErroJaExiste(`Já existe um ${nomeArquivo} nesta pasta.`);
  if (!r.ok) throw await erroGraph(r);
  return enviarEmPartes((await r.json()).uploadUrl, bytes);
}

async function enviarEmPartes(url, bytes) {
  const total = bytes.length;
  for (let ini = 0; ini < total; ini += PEDACO) {
    const fim = Math.min(ini + PEDACO, total);
    let r;
    try {
      // o endereço da sessão já é autorizado: o Graph pede para NÃO mandar o token
      r = await fetch(url, {
        method: "PUT", body: bytes.subarray(ini, fim),
        headers: { "Content-Range": `bytes ${ini}-${fim - 1}/${total}` },
      });
    } catch (_) {
      throw new ErroRede();
    }
    if (r.status === 409 || r.status === 412) throw new ErroConflito();
    if (!r.ok) throw new ErroRede("O envio para o OneDrive foi interrompido.");
    if (fim === total) return item(await r.json());
  }
  throw new ErroRede("O envio para o OneDrive foi interrompido.");
}

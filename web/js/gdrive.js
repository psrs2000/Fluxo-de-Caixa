// Conexão com o Google Drive da própria pessoa, sem servidor nosso no meio: o
// app conversa direto com o Google (login) e com a API do Drive (arquivos).
//
// Permissão pedida: só "drive.file" — o app enxerga apenas os arquivos que
// ele mesmo criou (ou que a pessoa abriu com ele), nada mais do Drive. Por
// isso o dados.db é criado por este app, na pasta "Fluxo de Caixa"; depois,
// o programa do computador passa a usar esse arquivo pela pasta do Google
// Drive (ex.: G:\Meu Drive\Fluxo de Caixa\dados.db).
//
// Login: o Google devolve um "token de acesso" que vale 1 hora. Quando ele
// vence, o app vai rapidinho ao Google e volta (sem pedir nada, se a pessoa
// continua com a conta aberta no aparelho) — isso acontece ao abrir o app ou
// ao voltar para ele.
//
// O Drive não tem envio condicional ("só grave se o arquivo ainda for a
// versão X"). Então o app confere a versão logo antes de enviar e, logo
// depois, olha o histórico de versões: se outro aparelho gravou bem no meio,
// `enviar` avisa (campo `intruso`) e a sincronização junta aquela versão.

import { ErroEntrar, ErroRede, ErroConflito, ErroNaoAchado, ErroJaExiste } from "./nuvem-erros.js";

// "ID do cliente" do cadastro do app no Google Cloud (é público, não é senha).
// Vazio = sincronização com o Google Drive indisponível nesta versão.
export const CLIENT_ID = "729897831197-flae2t8fa27irs5uv6m0s4mn8s1iqahk.apps.googleusercontent.com";
const AUTORIZAR = "https://accounts.google.com/o/oauth2/v2/auth";
const ESCOPO = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const PASTA_TIPO = "application/vnd.google-apps.folder";
const NOME_PASTA = "Fluxo de Caixa";
const CHAVE = "fluxo.gdrive";               // token e conta
const CHAVE_LOGIN = "fluxo.gdrive.login";   // login em andamento (ida e volta do Google)
const CHAVE_SILENCIO = "fluxo.gdrive.silencio"; // última renovação silenciosa (evita repetição)
const LIMITE_SIMPLES = globalThis.__limite || 5 * 1024 * 1024;  // acima disso, envio em partes
const PEDACO = globalThis.__pedaco || 8 * 256 * 1024;           // múltiplo de 256 KiB, como o Drive pede
const CAMPOS = "id,name,size,modifiedTime,md5Checksum,headRevisionId,trashed,parents,mimeType";

export const id = "gdrive";
export const nome = "Google Drive";
export const contaNome = "conta Google";
export const navegaPastas = false;   // só os arquivos criados pelo app aparecem: lista direta

export const configurado = () => !!CLIENT_ID;

// ── token ───────────────────────────────────────────────────────────────
function lerTokens() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || null; } catch (_) { return null; }
}
function gravarTokens(t) {
  localStorage.setItem(CHAVE, JSON.stringify(t));
}
export const conectado = () => !!lerTokens();
export const conta = () => (lerTokens() || {}).conta || null;
// (a permissão no Google não é revogada: os outros aparelhos continuam usando)
export function sair() {
  localStorage.removeItem(CHAVE);
  localStorage.removeItem(CHAVE_LOGIN);
  localStorage.removeItem(CHAVE_SILENCIO);
}

/** O token venceu (ou vence nos próximos minutos): é hora de ir ao Google buscar outro. */
export function precisaRenovar() {
  const t = lerTokens();
  return !!t && !(t.access && t.expira - Date.now() > 5 * 60000);
}

const aleatorio = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)),
  (b) => b.toString(16).padStart(2, "0")).join("");
// o endereço de volta tem de ser exatamente o cadastrado: a pasta do app
const urlRetorno = () => location.origin + location.pathname.replace(/index\.html$/, "");

function irAoGoogle(intencao, extra) {
  const estado = aleatorio(16);
  localStorage.setItem(CHAVE_LOGIN, JSON.stringify({ estado, intencao }));
  const p = new URLSearchParams({
    client_id: CLIENT_ID, redirect_uri: urlRetorno(), response_type: "token",
    scope: ESCOPO, state: estado, include_granted_scopes: "true", ...extra,
  });
  location.assign(`${AUTORIZAR}?${p}`);
}

/**
 * Vai para a página de login do Google; ela devolve a pessoa ao app com o
 * token no endereço, que `concluirLogin` guarda. `intencao` volta junto.
 */
export async function entrar(intencao = "conectar") {
  const c = conta();
  if (intencao === "conectar") irAoGoogle(intencao, { prompt: "select_account" });
  else irAoGoogle(intencao, c && c.email ? { login_hint: c.email } : {});
}

/**
 * Renova o token sem mostrar nada (o Google só passa e volta). Devolve false
 * se já tentou há pouco — assim, se o Google não devolver o token, o app não
 * fica indo e voltando sem parar.
 */
export function renovarEmSilencio() {
  const ultima = Number(localStorage.getItem(CHAVE_SILENCIO)) || 0;
  if (Date.now() - ultima < 2 * 60000) return false;
  localStorage.setItem(CHAVE_SILENCIO, String(Date.now()));
  const c = conta();
  irAoGoogle("silencioso", { prompt: "none", ...(c && c.email ? { login_hint: c.email } : {}) });
  return true;
}

/**
 * Se o app acabou de voltar do Google, guarda o token.
 * Devolve null (não era volta de login deste provedor) ou
 * { intencao, erro?, cancelou?, precisaEntrar? }.
 */
export async function concluirLogin() {
  const h = new URLSearchParams(location.hash.replace(/^#/, ""));
  if (!h.has("access_token") && !h.has("error")) return null;
  let pedido = null;
  try { pedido = JSON.parse(localStorage.getItem(CHAVE_LOGIN)); } catch (_) { /* ignora */ }
  if (!pedido || h.get("state") !== pedido.estado) return null;          // não é um login deste provedor
  history.replaceState(null, "", location.pathname + location.search);   // limpa o endereço
  localStorage.removeItem(CHAVE_LOGIN);
  const intencao = pedido.intencao;
  if (h.has("error")) {
    const erro = h.get("error");
    if (intencao === "silencioso") return { intencao, precisaEntrar: true, erro };
    const cancelou = erro === "access_denied";
    return { intencao, cancelou, erro: cancelou ? "Login cancelado." : (h.get("error_description") || erro) };
  }
  // a pessoa pode ter desmarcado a permissão do Drive na tela do Google
  if (!(h.get("scope") || ESCOPO).split(" ").includes(ESCOPO)) {
    return { intencao, erro: "É preciso permitir o acesso aos arquivos do Drive criados por este app." };
  }
  const antes = lerTokens() || {};
  gravarTokens({
    access: h.get("access_token"),
    expira: Date.now() + (Number(h.get("expires_in")) || 3600) * 1000,
    conta: antes.conta || null,
  });
  localStorage.removeItem(CHAVE_SILENCIO);
  if (!antes.conta || intencao === "conectar") {
    try {
      const r = await chamar(`${API}/about?fields=user(displayName,emailAddress)`);
      const u = r.ok ? (await r.json()).user || {} : {};
      gravarTokens({ ...lerTokens(), conta: { nome: u.displayName || "", email: u.emailAddress || "" } });
    } catch (_) { /* sem o nome da conta, tudo bem */ }
  }
  return { intencao };
}

function token() {
  const t = lerTokens();
  if (!t) throw new ErroEntrar("É preciso entrar na sua conta Google.");
  if (t.access && t.expira - Date.now() > 60000) return t.access;
  if (!navigator.onLine) throw new ErroRede();
  const e = new ErroEntrar("O acesso ao Google Drive venceu (vale 1 hora). Toque em Entrar para renovar.");
  e.renovavel = true;
  throw e;
}

// ── API do Drive ────────────────────────────────────────────────────────
async function chamar(url, op = {}) {
  const tk = token();
  let r;
  try {
    r = await fetch(url, { ...op, headers: { ...(op.headers || {}), Authorization: `Bearer ${tk}` } });
  } catch (_) {
    throw new ErroRede();
  }
  if (r.status === 401) {
    gravarTokens({ ...lerTokens(), access: "", expira: 0 });
    const e = new ErroEntrar("O Google pede para você entrar de novo na sua conta.");
    e.renovavel = true;
    throw e;
  }
  if (r.status === 429 || r.status >= 500) throw new ErroRede("O Google Drive está ocupado; tento de novo daqui a pouco.");
  if (r.status === 403) {
    const j = await r.clone().json().catch(() => ({}));
    const motivo = (((j.error || {}).errors || [])[0] || {}).reason || "";
    if (/rateLimitExceeded|userRateLimitExceeded/.test(motivo)) throw new ErroRede("O Google Drive está ocupado; tento de novo daqui a pouco.");
    if (motivo === "storageQuotaExceeded") throw new Error("O Google Drive está sem espaço.");
  }
  return r;
}

async function erroApi(r) {
  const j = await r.json().catch(() => ({}));
  const msg = (j.error && j.error.message) || `erro ${r.status}`;
  return new Error(`O Google Drive recusou o pedido: ${msg}`);
}

const item = (x) => ({
  id: x.id, nome: x.name, pasta: x.mimeType === PASTA_TIPO, tamanho: Number(x.size) || 0,
  modificado: x.modifiedTime || "", versao: x.headRevisionId || "", cTag: x.md5Checksum || "",
  pais: x.parents || [], lixeira: !!x.trashed,
});

async function listarTudo(q) {
  const itens = [];
  let pagina = "";
  do {
    const p = new URLSearchParams({
      q, spaces: "drive", pageSize: "1000",
      fields: `nextPageToken,files(${CAMPOS})`,
      ...(pagina ? { pageToken: pagina } : {}),
    });
    const r = await chamar(`${API}/files?${p}`);
    if (!r.ok) throw await erroApi(r);
    const j = await r.json();
    itens.push(...(j.files || []).map(item));
    pagina = j.nextPageToken || "";
  } while (pagina);
  return itens;
}

let raiz = null;
async function idRaiz() {
  if (raiz) return raiz;
  try {
    const r = await chamar(`${API}/files/root?fields=id`);
    if (r.ok) raiz = (await r.json()).id;
  } catch (e) {
    if (e instanceof ErroEntrar || e instanceof ErroRede) throw e;
  }
  return raiz;
}

/** Caminho legível ("Meu Drive › Fluxo de Caixa") a partir das pastas conhecidas. */
function caminhoDe(x, pastas, raizId) {
  const partes = [];
  let pai = x.pais[0], voltas = 0;
  while (pai && pai !== raizId && voltas++ < 20) {
    const p = pastas.get(pai);
    if (!p) { partes.unshift("…"); break; }
    partes.unshift(p.nome);
    pai = p.pais[0];
  }
  return ["Meu Drive", ...partes].join(" › ");
}

/**
 * Os arquivos .db que este app pode usar (os que ele criou ou que a pessoa
 * abriu com ele), já com o caminho de cada um. O Drive é listado de uma vez:
 * o app não enxerga as outras pastas.
 */
export async function listar() {
  const [itens, raizId] = await Promise.all([listarTudo("trashed = false"), idRaiz()]);
  const pastas = new Map(itens.filter((i) => i.pasta).map((i) => [i.id, i]));
  return itens.filter((i) => !i.pasta).map((i) => ({ ...i, caminho: caminhoDe(i, pastas, raizId) }));
}

/** Versão atual do arquivo (headRevisionId) e a "impressão digital" do conteúdo (md5). */
export async function meta(id) {
  const r = await chamar(`${API}/files/${encodeURIComponent(id)}?fields=${CAMPOS}`);
  if (r.status === 404) throw new ErroNaoAchado();
  if (!r.ok) throw await erroApi(r);
  const m = item(await r.json());
  if (m.lixeira) throw new ErroNaoAchado();
  return m;
}

async function baixarUrl(url) {
  const r = await chamar(url);
  if (r.status === 404) return null;
  if (!r.ok) throw new ErroRede("Não foi possível baixar o arquivo do Google Drive.");
  return new Uint8Array(await r.arrayBuffer());
}

export async function baixar(m) {
  const b = await baixarUrl(`${API}/files/${encodeURIComponent(m.id)}?alt=media`);
  if (!b) throw new ErroNaoAchado();
  return b;
}

/** Conteúdo de uma versão antiga do arquivo (null se ela não existe mais). */
export function baixarRevisao(id, revisao) {
  return baixarUrl(`${API}/files/${encodeURIComponent(id)}/revisions/${encodeURIComponent(revisao)}?alt=media`);
}

async function revisoes(id) {
  const lista = [];
  let pagina = "";
  do {
    const p = new URLSearchParams({
      fields: "nextPageToken,revisions(id,md5Checksum,modifiedTime)", pageSize: "1000",
      ...(pagina ? { pageToken: pagina } : {}),
    });
    const r = await chamar(`${API}/files/${encodeURIComponent(id)}/revisions?${p}`);
    if (!r.ok) return null;
    const j = await r.json();
    lista.push(...(j.revisions || []));
    pagina = j.nextPageToken || "";
  } while (pagina);
  return lista;
}

/**
 * Grava a versão nova por cima do arquivo, se ele ainda for a versão `m`
 * (senão, ErroConflito). Se outra gravação entrou bem no meio, a resposta
 * traz `intruso`: a versão que ficou por baixo e precisa ser juntada.
 */
export async function enviar(id, bytes, m) {
  const agora = await meta(id);
  if (agora.versao !== m.versao && agora.cTag !== m.cTag) throw new ErroConflito();
  const url = `${UPLOAD}/files/${encodeURIComponent(id)}`;
  let novo;
  if (bytes.length <= LIMITE_SIMPLES) {
    const r = await chamar(`${url}?uploadType=media&fields=${CAMPOS}`, {
      method: "PATCH", body: bytes, headers: { "Content-Type": "application/octet-stream" },
    });
    if (r.status === 404) throw new ErroNaoAchado();
    if (!r.ok) throw await erroApi(r);
    novo = item(await r.json());
  } else {
    novo = await enviarEmPartes("PATCH", `${url}?uploadType=resumable&fields=${CAMPOS}`, "{}", bytes);
  }
  // quem ficou logo antes da nossa versão no histórico?
  const lista = await revisoes(id).catch(() => null);
  if (lista) {
    const i = lista.findIndex((v) => v.id === novo.versao);
    const antes = i > 0 ? lista[i - 1] : null;
    if (antes && antes.id !== agora.versao && antes.md5Checksum !== agora.cTag && antes.md5Checksum !== novo.cTag) {
      novo.intruso = antes.id;
    }
  }
  return novo;
}

/** Pasta "Fluxo de Caixa" criada por este app (cria se não houver). */
async function pastaDoApp() {
  const q = `trashed = false and mimeType = '${PASTA_TIPO}' and name = '${NOME_PASTA}'`;
  const ja = await listarTudo(q);
  if (ja.length) return ja[0];
  const r = await chamar(`${API}/files?fields=${CAMPOS}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: NOME_PASTA, mimeType: PASTA_TIPO }),
  });
  if (!r.ok) throw await erroApi(r);
  return item(await r.json());
}

/**
 * Cria o dados.db na pasta "Fluxo de Caixa" do Meu Drive (o `pastaId` é
 * ignorado: o app só enxerga as pastas que ele criou). Não sobrescreve um
 * arquivo com o mesmo nome que o app já enxergue lá.
 */
export async function criar(_pastaId, nomeArquivo, bytes) {
  const pasta = await pastaDoApp();
  const q = `trashed = false and name = '${nomeArquivo.replace(/'/g, "\\'")}' and '${pasta.id}' in parents`;
  if ((await listarTudo(q)).length) {
    throw new ErroJaExiste(`Já existe um ${nomeArquivo} na pasta “${NOME_PASTA}” do Google Drive.`);
  }
  const metaNova = JSON.stringify({ name: nomeArquivo, parents: [pasta.id], mimeType: "application/octet-stream" });
  let novo;
  if (bytes.length <= LIMITE_SIMPLES) {
    const sep = `fluxo${aleatorio(12)}`;
    const cab = new TextEncoder().encode(
      `--${sep}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaNova}\r\n` +
      `--${sep}\r\nContent-Type: application/octet-stream\r\n\r\n`);
    const fim = new TextEncoder().encode(`\r\n--${sep}--`);
    const corpo = new Uint8Array(cab.length + bytes.length + fim.length);
    corpo.set(cab, 0);
    corpo.set(bytes, cab.length);
    corpo.set(fim, cab.length + bytes.length);
    const r = await chamar(`${UPLOAD}/files?uploadType=multipart&fields=${CAMPOS}`, {
      method: "POST", body: corpo, headers: { "Content-Type": `multipart/related; boundary=${sep}` },
    });
    if (!r.ok) throw await erroApi(r);
    novo = item(await r.json());
  } else {
    novo = await enviarEmPartes("POST", `${UPLOAD}/files?uploadType=resumable&fields=${CAMPOS}`, metaNova, bytes);
  }
  return { ...novo, caminho: `Meu Drive › ${NOME_PASTA}` };
}

async function enviarEmPartes(metodo, url, metaJson, bytes) {
  const r = await chamar(url, {
    method: metodo, body: metaJson,
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "application/octet-stream",
      "X-Upload-Content-Length": String(bytes.length),
    },
  });
  if (r.status === 404) throw new ErroNaoAchado();
  if (!r.ok) throw await erroApi(r);
  const sessao = r.headers.get("Location");
  if (!sessao) throw new ErroRede("O Google Drive não abriu o envio em partes.");
  const total = bytes.length;
  for (let ini = 0; ini < total; ini += PEDACO) {
    const fim = Math.min(ini + PEDACO, total);
    const p = await chamar(sessao, {
      method: "PUT", body: bytes.subarray(ini, fim),
      headers: { "Content-Range": `bytes ${ini}-${fim - 1}/${total}` },
    });
    if (p.status === 308 && fim < total) continue;
    if (p.ok && fim === total) return item(await p.json());
    throw new ErroRede("O envio para o Google Drive foi interrompido.");
  }
  throw new ErroRede("O envio para o Google Drive foi interrompido.");
}

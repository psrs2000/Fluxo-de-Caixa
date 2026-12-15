// Sincronização direta com o programa do computador, pelo Tailscale — sem nuvem.
//
// O programa do computador (Configurações → Celular) atende num endereço que
// o Tailscale publica com HTTPS, só para os aparelhos da conta Tailscale da
// pessoa: https://<computador>.<rede>.ts.net. Cada aparelho se apresenta com
// o código de pareamento mostrado lá (vai no cabeçalho Authorization).
//
// Para o motor de sincronização (nuvem.js), o computador é uma "nuvem" com
// um arquivo só: o dados.db que o programa está usando. O envio é
// condicional (If-Match): se o arquivo mudou no computador no meio-tempo,
// ele recusa (412) e o app junta de novo — como no OneDrive.
//
// O que o programa do computador atende:
//   GET /ping      → { ok, app: "fluxo-de-caixa", computador }
//   GET /meta      → { id, nome, versao, cTag, tamanho, modificado, caminho, computador }
//   GET /dados.db  → o arquivo (cabeçalhos X-Versao e X-Banco)
//   PUT /dados.db  → grava (If-Match: versão de partida; X-Banco: id do arquivo)

import { ErroEntrar, ErroRede, ErroConflito, ErroNaoAchado } from "./nuvem-erros.js";

const CHAVE = "fluxo.computador";               // endereço, código e nome do computador
const CHAVE_END = "fluxo.computador.endereco";  // último endereço usado (fica ao desconectar)
const $ = (id) => document.getElementById(id);

export const id = "computador";
export const nome = "computador";
export const rotulo = "computador (Tailscale)";   // no botão de trocar
export const contaNome = "conexão com o computador";
export const navegaPastas = false;
export const semRedirecionar = true;   // conectar = janela de pareamento (não sai do app)
export const umArquivo = true;         // o arquivo é o que o programa do computador está usando
export const podeCriar = false;
export const icone = "🖥️";
export const botao = "🖥️ Conectar ao computador (Tailscale)";
export const descricao = "Sem nuvem: este app conversa direto com o programa do computador pelo " +
  "Tailscale (o programa precisa estar aberto lá).";
export const textos = {
  chipOffline: "Sem conexão", chipAguardando: "Aguardando o computador", chipEntrar: "Código novo",
  botaoEntrar: "Digitar o código", trocar: "📂 Usar o dados.db do computador",
  naoAchado: "O programa do computador passou a usar outro dados.db. Toque em “Usar o dados.db do computador” para continuar.",
  nota: "Se o computador estiver desligado, com o programa fechado ou fora do alcance (Tailscale desligado), " +
    "as alterações ficam guardadas aqui e vão quando ele voltar. Se o mesmo lançamento for alterado aqui e " +
    "no computador ao mesmo tempo, fica a alteração feita aqui.",
  offlinePendente: "As alterações estão guardadas neste aparelho e vão assim que o computador estiver ao alcance.",
  offline: "Assim que o computador estiver ao alcance, o app confere se há novidades.",
  dicaSeletor: "Este é o dados.db que o programa do computador está usando agora (para usar outro, " +
    "troque lá, em <i>Configurações → Banco de Dados</i>).",
};
export const configurado = () => true;
export const precisaRenovar = () => false;

const SEM_CONEXAO = "Sem conexão com o computador: confira se ele está ligado, com o programa aberto, " +
  "e se o Tailscale está ligado neste aparelho.";
const SEM_PROGRAMA = "O computador respondeu, mas o programa Fluxo de Caixa não está atendendo " +
  "(está fechado, ou a opção do celular está desligada em Configurações).";

function ler() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || null; } catch (_) { return null; }
}
export const conectado = () => { const c = ler(); return !!(c && c.endereco && c.codigo); };
export function conta() {
  const c = ler();
  if (!c) return null;
  let host = c.endereco;
  try { host = new URL(c.endereco).host; } catch (_) { /* fica o endereço */ }
  return { nome: c.computador || host, email: c.computador ? host : "" };
}
export function sair() {
  localStorage.removeItem(CHAVE);
}
export const concluirLogin = async () => null;

/** "meu-pc.tail1234.ts.net" → "https://meu-pc.tail1234.ts.net" ("" se não der). */
export function normalizarEndereco(texto) {
  let s = (texto || "").trim().replace(/\s+/g, "");
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : "";
  } catch (_) {
    return "";
  }
}
export const normalizarCodigo = (c) => (c || "").toUpperCase().replace(/[^0-9A-Z]/g, "");

async function erroDe(r) {
  const j = await r.json().catch(() => ({}));
  return new Error(j.erro || `O computador respondeu com erro ${r.status}.`);
}

async function chamar(caminho, op = {}, cfg = ler()) {
  if (!cfg) throw new ErroEntrar("Falta conectar ao computador.");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), op.espera || 20000);
  let r;
  try {
    r = await fetch(cfg.endereco + caminho, {
      method: op.method || "GET", body: op.body, signal: ctl.signal, cache: "no-store",
      headers: { ...(op.headers || {}), Authorization: `Bearer ${cfg.codigo}` },
    });
  } catch (_) {
    throw new ErroRede(SEM_CONEXAO);
  } finally {
    clearTimeout(t);
  }
  if (r.status === 401) {
    throw new ErroEntrar("O computador não aceitou o código de pareamento (ele foi trocado lá?). Digite o código novo.");
  }
  if (r.status === 429) throw new ErroRede("Muitas tentativas com o código errado: o computador bloqueou por alguns minutos.");
  if (r.status === 503) throw new ErroRede("O programa do computador está ocupado; tento de novo daqui a pouco.");
  if (r.status === 502 || r.status === 504) throw new ErroRede(SEM_PROGRAMA);
  return r;
}

/** Versão atual do arquivo. Se o programa trocou de dados.db, avisa (ErroNaoAchado). */
export async function meta(idArquivo) {
  const r = await chamar("/meta");
  if (!r.ok) throw await erroDe(r);
  const m = await r.json();
  if (idArquivo && m.id !== idArquivo) throw new ErroNaoAchado();
  return m;
}

/** Só existe um arquivo: o que o programa do computador está usando. */
export async function listar() {
  return [await meta()];
}

/** Baixa o arquivo; `m` passa a ter a versão do que veio (podia ter mudado desde o meta). */
export async function baixar(m) {
  const r = await chamar("/dados.db", { espera: 90000 });
  if (!r.ok) throw await erroDe(r);
  const banco = r.headers.get("X-Banco");
  if (m && m.id && banco && banco !== m.id) throw new ErroNaoAchado();
  let bytes;
  try {
    bytes = new Uint8Array(await r.arrayBuffer());
  } catch (_) {
    throw new ErroRede(SEM_CONEXAO);
  }
  const v = r.headers.get("X-Versao");
  if (m && v) Object.assign(m, { versao: v, cTag: v, tamanho: bytes.length });
  return bytes;
}

/** Grava por cima — só se o arquivo no computador ainda for a versão `m` (senão, ErroConflito). */
export async function enviar(idArquivo, bytes, m) {
  const r = await chamar("/dados.db", {
    method: "PUT", body: bytes, espera: 180000,
    headers: { "Content-Type": "application/octet-stream", "If-Match": `"${m.versao}"`, "X-Banco": idArquivo },
  });
  if (r.status === 412) throw new ErroConflito();
  if (r.status === 404) throw new ErroNaoAchado();
  if (!r.ok) throw await erroDe(r);
  return r.json();
}

// ── pareamento ──────────────────────────────────────────────────────────
/** Confere endereço e código; devolve o nome do computador ou dá erro com a explicação. */
async function testar(endereco, codigo) {
  let r;
  try {
    r = await chamar("/ping", { espera: 15000 }, { endereco, codigo });
  } catch (e) {
    if (e instanceof ErroEntrar) throw new Error("Código errado. Confira o código no programa do computador, em Configurações → Celular.");
    if (e instanceof ErroRede && e.message === SEM_CONEXAO) {
      throw new Error("Não foi possível chegar ao computador. Confira: o Tailscale está ligado neste aparelho? " +
        "O computador está ligado, com o Tailscale e o programa abertos? O endereço está igual ao do programa (termina em .ts.net)?");
    }
    throw e;
  }
  const j = r.ok ? await r.json().catch(() => ({})) : {};
  if (!r.ok || j.app !== "fluxo-de-caixa") {
    throw new Error("Esse endereço respondeu, mas não é o programa Fluxo de Caixa. Confira o endereço.");
  }
  return j.computador || "";
}

/**
 * Janela para digitar o endereço e o código do computador. Devolve true se
 * conectou (endereço e código conferidos e guardados), false se cancelou.
 */
export function entrar(intencao = "conectar") {
  const dlg = $("dlg-pc"), form = $("pc-form"), msg = $("pc-msg"), ok = $("pc-ok");
  const atual = ler();
  $("pc-end").value = (atual && atual.endereco) || localStorage.getItem(CHAVE_END) || "";
  $("pc-cod").value = "";
  msg.className = "dica";
  msg.textContent = intencao === "reentrar"
    ? "O computador pede o código de pareamento de novo (ele foi trocado lá?)." : "";
  ok.disabled = false;
  dlg.showModal();
  ($("pc-end").value ? $("pc-cod") : $("pc-end")).focus();
  let conectou = false;
  const aviso = (texto, erro = false) => { msg.textContent = texto; msg.className = erro ? "dica neg" : "dica"; };
  const aoEnviar = async (ev) => {
    ev.preventDefault();
    const endereco = normalizarEndereco($("pc-end").value);
    const codigo = normalizarCodigo($("pc-cod").value);
    if (!endereco) { aviso("Digite o endereço que aparece no programa do computador (ex.: https://meu-pc.tail1234.ts.net).", true); return; }
    const host = new URL(endereco).hostname;
    if (!host.includes(".") && host !== "localhost") {
      aviso("Use o endereço completo, como aparece no programa do computador (termina em .ts.net).", true);
      return;
    }
    if (codigo.length < 8) { aviso("Digite o código de pareamento (8 letras e números, ex.: ABCD-EFGH).", true); return; }
    ok.disabled = true;
    aviso("Procurando o computador…");
    try {
      const computador = await testar(endereco, codigo);
      localStorage.setItem(CHAVE, JSON.stringify({ endereco, codigo, computador }));
      localStorage.setItem(CHAVE_END, endereco);
      conectou = true;
      dlg.close();
    } catch (e) {
      aviso(e.message, true);
    } finally {
      ok.disabled = false;
    }
  };
  form.addEventListener("submit", aoEnviar);
  return new Promise((fim) => {
    dlg.addEventListener("close", () => { form.removeEventListener("submit", aoEnviar); fim(conectou); }, { once: true });
  });
}

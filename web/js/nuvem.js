// Sincronização com a nuvem: o MESMO dados.db no computador e no celular.
//
// O arquivo fica no OneDrive da pessoa. O programa do computador grava nele
// pela pasta do OneDrive (o próprio Windows leva cada alteração para a
// nuvem); aqui, cada alteração é enviada na hora, direto para a nuvem. Ao
// abrir o app, ao voltar para ele e de tempos em tempos, ele confere se o
// arquivo mudou lá e traz a versão nova.
//
// Se os dois lados mudaram (ex.: celular sem internet), as alterações daqui
// são aplicadas por cima da versão da nuvem (js/juntar.js). Para isso fica
// guardada a "base": a última versão que este aparelho e a nuvem tinham em
// comum. O envio é condicional: se o arquivo mudou no meio-tempo, a nuvem
// recusa e o app junta de novo — nunca grava por cima do que veio de lá.

import * as db from "./db.js";
import * as od from "./onedrive.js";
import { juntar, acrescentarFaltantes, ehBancoFluxo, iguais, contarLancamentos } from "./juntar.js";
import { lerConfig, gravarConfig, toast, registrarCopia } from "./ui.js";
import { esc } from "./util.js";

const CHAVE = "fluxo.nuvem", OBJ_BASE = "nuvem-base";
const ESPERA_ENVIO = 1500;   // alterações seguidas vão num envio só
const INTERVALO = 45000;     // com o app na tela, confere a nuvem a cada 45 s
const $ = (id) => document.getElementById(id);

const PADRAO = { arquivo: null, eTag: "", cTag: "", pendente: false, ultimo: 0, entrar: false };
const estado = () => lerConfig(CHAVE, PADRAO);
function gravar(m) {
  gravarConfig(CHAVE, { ...estado(), ...m });
  desenhar();
}

/** Sincronização ligada: conectado e com o arquivo escolhido. */
export const ativo = () => od.configurado() && od.conectado() && !!estado().arquivo;

const lerBase = async () => { try { return (await db.lerObjeto(OBJ_BASE)) || null; } catch (_) { return null; } };
const gravarBase = (bytes) => db.guardarObjeto(OBJ_BASE, bytes);

// situação na tela: ok | enviando | offline | entrar | erro
let sit = { tipo: "", msg: "" };
let geracao = 0;             // conta as alterações feitas aqui (para notar as que chegam no meio do envio)
let rodando = null, deNovo = false, timerEnvio = null, timerTentar = null, ultimaConferida = 0;

// ── o ciclo de sincronização ───────────────────────────────────────────
/** Envia o que mudou aqui e traz o que mudou lá. Nunca roda dois ao mesmo tempo. */
export function sincronizar() {
  if (!ativo()) return Promise.resolve(false);
  if (rodando) { deNovo = true; return rodando; }
  clearTimeout(timerEnvio);
  clearTimeout(timerTentar);
  rodando = (async () => {
    if (estado().pendente) situacao("enviando");
    try {
      do { deNovo = false; await umaRodada(); } while (deNovo);
      ultimaConferida = Date.now();
      if (estado().entrar) gravar({ entrar: false });
      situacao("ok");
      if (!estado().pendente) registrarCopia();   // a nuvem tem a versão atual: vale como cópia
      return true;
    } catch (e) {
      tratarErro(e);
      return false;
    } finally {
      rodando = null;
    }
  })();
  return rodando;
}

async function umaRodada() {
  const SQL = db.motor();
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const e = estado();
    const base = await lerBase();
    const m = await od.meta(e.arquivo.id);
    const g0 = geracao;
    let remoto = null;
    if (m.cTag !== e.cTag || !base) {
      remoto = await od.baixar(m);
      if (!ehBancoFluxo(SQL, remoto)) {
        throw new Error("O arquivo no OneDrive não é mais um banco do Fluxo de Caixa (dados.db).");
      }
      if (iguais(base, remoto)) remoto = null;          // só a "etiqueta" da versão mudou
    }
    if (geracao !== g0) continue;                        // mexeram aqui durante o download: recomeça
    atualizarCaminho(m);
    const pendente = estado().pendente;
    if (!remoto && !pendente) {                          // nada mudou, nem aqui nem lá
      gravar({ eTag: m.eTag, cTag: m.cTag, ultimo: Date.now() });
      return;
    }
    if (remoto && !pendente) {                           // só lá mudou: traz
      const antes = db.registros().length;
      db.abrirArquivo(remoto, "nuvem");
      await gravarBase(remoto);
      gravar({ eTag: m.eTag, cTag: m.cTag, ultimo: Date.now() });
      avisarRecebido(antes);
      return;
    }
    // há alterações daqui; se lá também mudou, junta as daqui por cima
    const local = db.exportarBytes();
    let envio = local, r = null;
    if (remoto) {
      r = base ? juntar(SQL, base, local, remoto) : { ...acrescentarFaltantes(SQL, remoto, local), conflitos: 0 };
      envio = r.bytes;
    }
    let novo;
    try {
      novo = await od.enviar(e.arquivo.id, envio, m.eTag);
    } catch (err) {
      if (err instanceof od.ErroConflito) continue;     // mudou lá no meio-tempo: junta de novo
      throw err;
    }
    await gravarBase(envio);
    const antes = db.registros().length;
    if (geracao === g0) {
      if (envio !== local) db.abrirArquivo(envio, "nuvem");
      gravar({ pendente: false, eTag: novo.eTag, cTag: novo.cTag, ultimo: Date.now() });
    } else {
      // houve alteração aqui durante o envio: ela fica pendente, por cima do que foi enviado
      if (envio !== local) db.abrirArquivo(juntar(SQL, local, db.exportarBytes(), envio).bytes, "nuvem");
      gravar({ eTag: novo.eTag, cTag: novo.cTag, ultimo: Date.now() });
      deNovo = true;
    }
    if (remoto) avisarRecebido(antes, r && r.conflitos);
    return;
  }
  throw new od.ErroRede("O arquivo no OneDrive está mudando sem parar; tento de novo daqui a pouco.");
}

function avisarRecebido(antes, conflitos = 0) {
  const dif = db.registros().length - antes;
  let msg = dif > 0 ? `${dif} lançamento${dif > 1 ? "s" : ""} novo${dif > 1 ? "s" : ""} vindo${dif > 1 ? "s" : ""} do OneDrive.`
    : "Dados atualizados com o que mudou no OneDrive.";
  if (conflitos) msg += " Alguns itens foram alterados aqui e no outro aparelho ao mesmo tempo: ficou a alteração feita aqui.";
  toast(msg, null, conflitos ? 8000 : 4000);
}

function tratarErro(e) {
  if (e instanceof od.ErroEntrar) {
    gravar({ entrar: true });
    situacao("entrar", "A Microsoft pede para você entrar de novo na sua conta.");
  } else if (e instanceof od.ErroRede) {
    situacao("offline", e.message);
    clearTimeout(timerTentar);
    timerTentar = setTimeout(sincronizar, 30000);
  } else if (e instanceof od.ErroNaoAchado) {
    situacao("erro", "O dados.db não foi encontrado no OneDrive (foi apagado?). Escolha o arquivo de novo.");
  } else {
    console.error(e);
    situacao("erro", e.message || String(e));
  }
}

function situacao(tipo, msg = "") {
  sit = { tipo, msg };
  desenhar();
}

// ── escolher o arquivo (e a primeira vez) ───────────────────────────────
let trilha = [];          // pastas abertas: [{id, nome}], a primeira é a raiz

async function abrirSeletor() {
  if (!od.conectado()) { await entrar("conectar"); return; }
  if (estado().pendente && ativo()) {
    await sincronizar();
    if (estado().pendente && !confirm("Há alterações deste aparelho que ainda não foram para o OneDrive. " +
      "Escolher outro arquivo mesmo assim? (Na próxima tela dá para juntá-las ao arquivo escolhido.)")) return;
  }
  trilha = [{ id: null, nome: "OneDrive" }];
  $("dlg-nv").showModal();
  await listarPasta();
}

const tamanho = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1).replace(".", ",")} MB`);
const quando = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");
const caminhoTexto = () => trilha.map((p) => p.nome).join(" › ");

async function listarPasta() {
  const atual = trilha[trilha.length - 1];
  $("nv-trilha").innerHTML = trilha.map((p, i) => (i < trilha.length - 1
    ? `<button type="button" data-nivel="${i}">${esc(p.nome)}</button>` : `<b>${esc(p.nome)}</b>`)).join(" › ");
  $("nv-itens").innerHTML = `<li class="nv-info">Carregando…</li>`;
  $("nv-criar").disabled = true;
  let itens;
  try {
    itens = await od.listar(atual.id);
  } catch (e) {
    if (e instanceof od.ErroEntrar) {
      $("nv-itens").innerHTML = `<li class="nv-info">É preciso entrar de novo na conta Microsoft.
        <button type="button" class="botao" data-entrar>Entrar</button></li>`;
    } else {
      $("nv-itens").innerHTML = `<li class="nv-info">${esc(e.message)}
        <button type="button" class="botao" data-recarregar>Tentar de novo</button></li>`;
    }
    return;
  }
  const nome = (a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
  const pastas = itens.filter((i) => i.pasta).sort(nome);
  const bancos = itens.filter((i) => !i.pasta && /\.db$/i.test(i.nome)).sort(nome);
  const outros = itens.length - pastas.length - bancos.length;
  $("nv-itens").innerHTML =
    bancos.map((i) => `<li><button type="button" class="nv-arq" data-id="${esc(i.id)}">
      <span aria-hidden="true">🗄️</span><b>${esc(i.nome)}</b><small>${tamanho(i.tamanho)} · ${quando(i.modificado)}</small></button></li>`).join("") +
    pastas.map((i) => `<li><button type="button" class="nv-pasta" data-id="${esc(i.id)}" data-nome="${esc(i.nome)}">
      <span aria-hidden="true">📁</span><b>${esc(i.nome)}</b><span class="seta" aria-hidden="true">›</span></button></li>`).join("") +
    (!bancos.length && !pastas.length ? `<li class="nv-info">Nenhuma pasta ou arquivo .db aqui.</li>` : "") +
    (outros ? `<li class="nv-info"><small>${outros} outro${outros > 1 ? "s" : ""} arquivo${outros > 1 ? "s" : ""} (não .db) não aparece${outros > 1 ? "m" : ""}.</small></li>` : "");
  $("nv-criar").disabled = false;
}

async function usarArquivo(id) {
  const SQL = db.motor();
  const caminho = caminhoTexto();
  $("nv-itens").innerHTML = `<li class="nv-info">Abrindo o arquivo…</li>`;
  let m, bytes;
  try {
    m = await od.meta(id);
    bytes = await od.baixar(m);
  } catch (e) {
    alert(e.message);
    return listarPasta();
  }
  if (!ehBancoFluxo(SQL, bytes)) {
    alert(`“${m.nome}” não é um banco do Fluxo de Caixa (dados.db).`);
    return listarPasta();
  }
  // a base deste aparelho e a do arquivo não têm passado em comum: o que fazer com o que só existe aqui?
  const local = db.exportarBytes();
  const junto = acrescentarFaltantes(SQL, bytes, local);
  let modo = "nuvem";
  if (junto.novos > 0) {
    modo = await perguntarPrimeiraVez(junto.novos, contarLancamentos(SQL, bytes));
    if (!modo) return listarPasta();
  }
  const final = modo === "juntar" ? junto.bytes : bytes;
  let versao = m;
  if (modo === "juntar") {
    try {
      versao = await od.enviar(m.id, final, m.eTag);
    } catch (e) {
      alert(e instanceof od.ErroConflito ? "O arquivo acabou de mudar no OneDrive. Escolha-o de novo." : e.message);
      return listarPasta();
    }
  }
  db.abrirArquivo(final, "nuvem");
  await gravarBase(final);
  gravar({
    arquivo: { id: m.id, nome: m.nome, caminho },
    eTag: versao.eTag, cTag: versao.cTag, pendente: false, ultimo: Date.now(), entrar: false,
  });
  $("dlg-nv").close();
  situacao("ok");
  registrarCopia();
  toast(modo === "juntar"
    ? `Sincronização ligada. ${junto.novos} lançamento${junto.novos > 1 ? "s" : ""} deste aparelho ${junto.novos > 1 ? "foram acrescentados" : "foi acrescentado"} ao OneDrive.`
    : `Sincronização ligada: ${db.registros().length} lançamentos.`, null, 6000);
}

function perguntarPrimeiraVez(soAqui, naNuvem) {
  const dlg = $("dlg-nv1");
  const s = soAqui > 1;
  $("nv1-texto").innerHTML = `Este aparelho tem <b>${soAqui} lançamento${s ? "s" : ""}</b> que ${s ? "não estão" : "não está"}
    no arquivo do OneDrive (que tem ${naNuvem}). O que fazer com ${s ? "eles" : "ele"}?`;
  $("nv1-juntar-txt").textContent = `${s ? "Os" : "O"} ${soAqui} ${s ? "são acrescentados" : "é acrescentado"} ao arquivo do OneDrive.`;
  $("nv1-nuvem-txt").textContent = `${s ? "Os" : "O"} ${soAqui} ${s ? "são descartados" : "é descartado"} deste aparelho (bom se eram só testes).`;
  dlg.returnValue = "";
  dlg.showModal();
  return new Promise((ok) => {
    dlg.addEventListener("close", () => ok(dlg.returnValue || null), { once: true });
  });
}

async function criarArquivo() {
  const pasta = trilha[trilha.length - 1];
  const n = db.registros().length;
  if (!confirm(`Criar o arquivo “dados.db” na pasta “${pasta.nome}” com os ${n} lançamentos deste aparelho?`)) return;
  const bytes = db.exportarBytes();
  let novo;
  try {
    novo = await od.criar(pasta.id, "dados.db", bytes);
  } catch (e) {
    alert(e instanceof od.ErroJaExiste ? "Já existe um dados.db nesta pasta: toque nele para usá-lo." : e.message);
    return;
  }
  await gravarBase(bytes);
  gravar({
    arquivo: { id: novo.id, nome: novo.nome, caminho: caminhoTexto() },
    eTag: novo.eTag, cTag: novo.cTag, pendente: false, ultimo: Date.now(), entrar: false,
  });
  $("dlg-nv").close();
  situacao("ok");
  registrarCopia();
  toast("Sincronização ligada: dados.db criado no OneDrive.", null, 6000);
}

function atualizarCaminho(m) {
  if (!m.caminho && m.caminho !== "") return;
  let partes;
  try { partes = decodeURIComponent(m.caminho).split("/").filter(Boolean); } catch (_) { return; }
  const caminho = ["OneDrive", ...partes].join(" › ");
  const a = estado().arquivo;
  if (a && (a.caminho !== caminho || a.nome !== m.nome)) gravar({ arquivo: { ...a, caminho, nome: m.nome } });
}

// ── conectar / desconectar ──────────────────────────────────────────────
async function entrar(intencao) {
  await db.salvarAgora();        // a página vai sair para o login da Microsoft
  await od.entrar(intencao);
}

async function desconectar(silencioso = false) {
  if (!silencioso) {
    let msg = "Desconectar do OneDrive?\n\nOs dados continuam neste aparelho, mas as alterações deixam de ir para o OneDrive.";
    if (estado().pendente) msg += "\n\nATENÇÃO: há alterações deste aparelho que ainda não foram enviadas.";
    if (!confirm(msg)) return;
  }
  od.sair();
  gravarConfig(CHAVE, PADRAO);
  situacao("");
  try { await db.apagarObjeto(OBJ_BASE); } catch (_) { /* ignora */ }
  if (!silencioso) toast("Desconectado do OneDrive.");
}

// ── tela ────────────────────────────────────────────────────────────────
const hora = (ms) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

const CHIP = {
  ok: ["Sincronizado", "ok"], enviando: ["Enviando…", "enviando"], offline: ["Sem internet", "alerta"],
  entrar: ["Entrar de novo", "erro"], erro: ["Erro", "erro"],
};

function desenhar() {
  const e = estado();
  const conf = od.configurado(), con = conf && od.conectado(), liga = con && !!e.arquivo;
  $("nv-bloco").hidden = !conf;
  $("nv-desligado").hidden = con;
  $("nv-ligado").hidden = !con;
  $("a-sobre").textContent = liga
    ? "Os dados ficam neste aparelho e no seu OneDrive (sincronização ligada em Configurações)."
    : "Os dados ficam só neste aparelho; nada é enviado para a internet.";

  // indicador no topo
  const chip = $("nv-chip");
  const tipo = liga ? (sit.tipo || (e.entrar ? "entrar" : "")) : "";
  chip.hidden = !tipo;
  if (tipo) {
    let [txt, cls] = CHIP[tipo];
    if (tipo === "offline" && e.pendente) txt = "Aguardando internet";
    chip.textContent = `☁️ ${txt}`;
    chip.className = `nv-chip ${cls}`;
    chip.title = textoStatus(e, tipo);
  }
  // faixa na aba Dados quando é preciso agir
  const faixa = $("d-nuvem");
  faixa.hidden = !(liga && (tipo === "entrar" || tipo === "erro"));
  if (!faixa.hidden) {
    faixa.innerHTML = `<span>☁️ ${esc(textoStatus(e, tipo))}</span>` + (tipo === "entrar"
      ? `<button type="button" class="primario" data-entrar>Entrar</button>`
      : `<button type="button" data-config>Ver</button>`);
  }
  if (!con) return;

  const c = od.conta();
  $("nv-conta").innerHTML = c ? `Conta: <b>${esc(c.nome || c.email)}</b>${c.nome && c.email ? ` (${esc(c.email)})` : ""}` : "";
  $("nv-arquivo").innerHTML = e.arquivo
    ? `Arquivo: <b>${esc(e.arquivo.caminho)} › ${esc(e.arquivo.nome)}</b>`
    : "Falta escolher o arquivo dados.db no OneDrive.";
  $("nv-trocar").textContent = e.arquivo ? "📂 Trocar arquivo" : "📂 Escolher o arquivo";
  $("nv-trocar").classList.toggle("primario", !e.arquivo);
  $("nv-agora").hidden = !e.arquivo;
  $("nv-status").innerHTML = liga ? esc(textoStatus(e, tipo || "ok")) +
    (tipo === "entrar" ? ` <button type="button" class="botao primario" data-entrar>Entrar</button>` : "") : "";
  $("nv-status").className = tipo === "erro" || tipo === "entrar" ? "neg" : "";
}

function textoStatus(e, tipo) {
  switch (tipo) {
    case "enviando": return "Enviando as alterações para o OneDrive…";
    case "offline": return `Sem conexão com o OneDrive. ${e.pendente
      ? "As alterações estão guardadas neste aparelho e vão assim que a internet voltar."
      : "Assim que a internet voltar, o app confere se há novidades."}`;
    case "entrar": return sit.msg || "A Microsoft pede para você entrar de novo na sua conta.";
    case "erro": return sit.msg;
    default: return e.ultimo ? `Sincronizado (conferido às ${hora(e.ultimo)}).` : "Sincronizado.";
  }
}

// ── início ──────────────────────────────────────────────────────────────
/** Se o app acabou de voltar do login da Microsoft, termina o login (antes de tudo). */
export async function voltaDoLogin() {
  if (!od.configurado()) return null;
  try { return await od.concluirLogin(); } catch (e) { return { erro: e.message }; }
}

export function iniciarNuvem() {
  db.aoMudar((origem) => {
    if (origem === "nuvem") return;
    if (origem === "apagar") {
      // apagar os dados deste aparelho não pode apagar os do OneDrive: desliga a sincronização
      if (od.conectado() || estado().arquivo) desconectar(true);
      return;
    }
    if (!ativo()) return;
    geracao++;
    if (!estado().pendente) gravar({ pendente: true });
    clearTimeout(timerEnvio);
    timerEnvio = setTimeout(sincronizar, ESPERA_ENVIO);
  });

  $("nv-conectar").onclick = () => entrar("conectar");
  $("nv-trocar").onclick = abrirSeletor;
  $("nv-agora").onclick = async () => {
    if (estado().entrar) { await entrar("reentrar"); return; }
    if (await sincronizar()) toast("Sincronizado com o OneDrive.");
  };
  $("nv-sair").onclick = () => desconectar(false);
  $("nv-criar").onclick = criarArquivo;
  $("nv-chip").onclick = () => document.dispatchEvent(new CustomEvent("ir-para-aba", { detail: "config" }));
  document.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-entrar]")) { entrar(estado().arquivo ? "reentrar" : "conectar"); return; }
    if (ev.target.closest("#d-nuvem [data-config]")) {
      document.dispatchEvent(new CustomEvent("ir-para-aba", { detail: "config" }));
      return;
    }
    if (ev.target.closest("#nv-itens [data-recarregar]")) { listarPasta(); return; }
    const nivel = ev.target.closest("#nv-trilha [data-nivel]");
    if (nivel) { trilha = trilha.slice(0, Number(nivel.dataset.nivel) + 1); listarPasta(); return; }
    const pasta = ev.target.closest("#nv-itens .nv-pasta");
    if (pasta) { trilha.push({ id: pasta.dataset.id, nome: pasta.dataset.nome }); listarPasta(); return; }
    const arq = ev.target.closest("#nv-itens .nv-arq");
    if (arq) usarArquivo(arq.dataset.id);
  });
  desenhar();
}

/** Depois da senha: termina o que o login começou e liga os gatilhos. */
export function comecarNuvem(retorno) {
  if (retorno) {
    if (retorno.cancelou) toast("Login na Microsoft cancelado.");
    else if (retorno.erro) alert(`Não foi possível entrar na conta Microsoft: ${retorno.erro}`);
    else if (!estado().arquivo) {
      document.dispatchEvent(new CustomEvent("ir-para-aba", { detail: "config" }));
      abrirSeletor();
    }
  }
  if (!estado().entrar || (retorno && !retorno.erro)) sincronizar();

  document.addEventListener("visibilitychange", () => {
    if (!ativo() || estado().entrar) return;
    if (document.visibilityState === "hidden") {
      if (estado().pendente) sincronizar();          // ao sair do app, envia o que faltar
    } else if (Date.now() - ultimaConferida > 10000) {
      sincronizar();                                 // ao voltar, traz as novidades
    }
  });
  window.addEventListener("online", () => { if (!estado().entrar) sincronizar(); });
  setInterval(() => {
    if (document.visibilityState === "visible" && !estado().entrar && !rodando) sincronizar();
  }, INTERVALO);
}

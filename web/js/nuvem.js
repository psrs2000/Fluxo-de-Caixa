// Sincronização: o MESMO dados.db no computador e no celular.
//
// O arquivo fica no Google Drive ou no OneDrive da pessoa. O programa do
// computador grava nele pela pasta da nuvem (o próprio app da nuvem leva
// cada alteração para lá); aqui, cada alteração é enviada na hora, direto
// para a nuvem. Ao abrir o app, ao voltar para ele e de tempos em tempos,
// ele confere se o arquivo mudou lá e traz a versão nova.
//
// Ou, sem nuvem: o app fala direto com o programa do computador, pelo
// Tailscale (js/computador.js). Para o motor abaixo, o computador é só mais
// uma "nuvem", com um arquivo só.
//
// Se os dois lados mudaram (ex.: celular sem internet), as alterações daqui
// são aplicadas por cima da versão da nuvem (js/juntar.js). Para isso fica
// guardada a "base": a última versão que este aparelho e a nuvem tinham em
// comum. Antes de gravar, o app confere se o arquivo ainda é a versão que
// ele juntou; se mudou no meio-tempo, junta de novo — nunca grava por cima
// do que veio de lá. (No Google Drive, que não tem essa conferência na
// própria gravação, o app olha o histórico de versões logo depois: se outra
// gravação entrou bem no meio, ele a junta também.)

import * as db from "./db.js";
import * as gdrive from "./gdrive.js";
import * as onedrive from "./onedrive.js";
import * as computador from "./computador.js";
import { ErroEntrar, ErroRede, ErroConflito, ErroNaoAchado, ErroJaExiste } from "./nuvem-erros.js";
import { juntar, acrescentarFaltantes, ehBancoFluxo, iguais, contarLancamentos } from "./juntar.js";
import { lerConfig, gravarConfig, toast, registrarCopia } from "./ui.js";
import { esc } from "./util.js";
import { limpar as limparDesfazer } from "./desfazer.js";
import * as cripto from "./cripto.js";

const PROVEDORES = [gdrive, onedrive, computador];
const CHAVE = "fluxo.nuvem", OBJ_BASE = "nuvem-base", OBJ_V0 = "nuvem-v0";
const CHAVE_TROCA = "fluxo.nuvem.troca";   // conexão anterior, durante a troca com login fora do app
const CHAVE_INICIO = "fluxo.nuvem.inicio"; // veio da tela de boas-vindas: na volta do login, abre o dados.db sozinho
const ESPERA_ENVIO = 1500;   // alterações seguidas vão num envio só
const INTERVALO = 15000;     // com o app na tela, confere a nuvem a cada 15 s (uma consulta pequena)
const $ = (id) => document.getElementById(id);

// intruso = versão da nuvem que ficou por baixo de um envio nosso (Google Drive) e falta juntar
const PADRAO = { provedor: "", arquivo: null, versao: "", cTag: "", pendente: false, ultimo: 0, entrar: false, intruso: "" };
const estado = () => lerConfig(CHAVE, PADRAO);
function gravar(m) {
  gravarConfig(CHAVE, { ...estado(), ...m });
  desenhar();
}

const configurados = () => PROVEDORES.filter((p) => p.configurado());
/** A nuvem escolhida (null se nenhuma). */
const prov = () => configurados().find((p) => p.id === estado().provedor) || null;
const nomeDe = (p) => (p ? p.nome : "nuvem");
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** Textos que mudam conforme o provedor (o computador não é "internet"). */
const TEXTOS = {
  chipOffline: "Sem internet", chipAguardando: "Aguardando internet", chipEntrar: "Entrar de novo",
  botaoEntrar: "Entrar", trocar: "📂 Trocar arquivo", naoAchado: "",
  nota: "Sem internet, as alterações ficam guardadas aqui e vão quando a conexão voltar. Se o " +
    "mesmo lançamento for alterado aqui e no computador ao mesmo tempo, fica a alteração feita aqui.",
  offlinePendente: "As alterações estão guardadas neste aparelho e vão assim que a internet voltar.",
  offline: "Assim que a internet voltar, o app confere se há novidades.",
};
const txt = (p, k) => ((p && p.textos && p.textos[k]) || TEXTOS[k]);

/** Sincronização ligada: conectado e com o arquivo escolhido. */
export const ativo = () => { const p = prov(); return !!p && p.conectado() && !!estado().arquivo; };
/** Por onde sincroniza ("gdrive", "onedrive", "computador"), ou "" sem sincronização. */
export const provedorEscolhido = () => (prov() ? estado().provedor : "");
/** Nome da nuvem em uso ("Google Drive", "OneDrive"), para os avisos das outras telas. */
export const nomeNuvem = () => nomeDe(prov());

const lerObj = async (k) => { try { return (await db.lerObjeto(k)) || null; } catch (_) { return null; } };
// com a base protegida, o que fica guardado aqui e o que vai para a nuvem vai embaralhado
// (js/cripto.js); o motor abaixo só vê a base aberta
const lerCopia = async (k) => { const b = await lerObj(k); return b ? cripto.abrirCopia(b) : null; };
const guardarCopia = async (k, bytes) => db.guardarObjeto(k, await cripto.selar(bytes));
const lerBase = () => lerCopia(OBJ_BASE);
const gravarBase = (bytes) => guardarCopia(OBJ_BASE, bytes);
/**
 * O arquivo de lá, aberto (pede a senha se ele é protegido e a chave não está aqui).
 * A proteção segue o arquivo de lá — menos se ela mudou aqui e ainda não foi enviada.
 */
const baixarAberto = async (p, m, segue = !cripto.mudancaAEnviar()) => {
  const plano = await cripto.abrir(await p.baixar(m), { motivo: "nuvem", pedirSenha: !semSenha, segue });
  semSenha = false;
  return plano;
};
const enviarSelado = async (p, id, bytes, m) => p.enviar(id, await cripto.selar(bytes), m);

// situação na tela: ok | enviando | offline | entrar | erro | senha
let sit = { tipo: "", msg: "" };
let geracao = 0;             // conta as alterações feitas aqui (para notar as que chegam no meio do envio)
let rodando = null, deNovo = false, timerEnvio = null, timerTentar = null, ultimaConferida = 0;
let avisos = 0;              // quantos avisos de "chegou novidade" já foram mostrados
let semSenha = false;        // a pessoa não digitou a senha do dados.db protegido: não pede sozinho de novo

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
  const SQL = db.motor(), p = prov();
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    await recuperarAtropelo(SQL, p);
    const e = estado();
    const base = await lerBase();
    const m = await p.meta(e.arquivo.id);
    const g0 = geracao;
    let remoto = null, naNuvem = base;                   // naNuvem: o conteúdo que está lá agora
    if (m.cTag !== e.cTag || !base) {
      remoto = await baixarAberto(p, m);
      if (!ehBancoFluxo(SQL, remoto)) {
        throw new Error(`O arquivo no ${p.nome} não é mais um banco do Fluxo de Caixa (dados.db).`);
      }
      naNuvem = remoto;
      if (iguais(base, remoto)) remoto = null;          // só a "etiqueta" da versão mudou
    }
    if (geracao !== g0) continue;                        // mexeram aqui durante o download: recomeça
    atualizarCaminho(m);
    const protecaoNova = cripto.mudancaAEnviar();        // ligada, trocada ou tirada aqui: vai do jeito novo
    const pendente = estado().pendente || !!protecaoNova;
    if (!remoto && !pendente) {                          // nada mudou, nem aqui nem lá
      gravar({ versao: m.versao, cTag: m.cTag, ultimo: Date.now() });
      return;
    }
    if (remoto && !pendente) {                           // só lá mudou: traz
      const antes = db.registros().length;
      db.abrirArquivo(remoto, "nuvem");
      await gravarBase(remoto);
      gravar({ versao: m.versao, cTag: m.cTag, ultimo: Date.now() });
      avisarRecebido(p, antes);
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
      novo = await enviarSelado(p, e.arquivo.id, envio, m);
    } catch (err) {
      if (err instanceof ErroConflito) continue;        // mudou lá no meio-tempo: junta de novo
      throw err;
    }
    await gravarBase(envio);
    await cripto.mudancaEnviada(protecaoNova);
    if (novo.intruso) {
      // outra gravação entrou bem no meio do envio: ela é juntada na próxima rodada
      await guardarCopia(OBJ_V0, naNuvem);
      gravar({ intruso: novo.intruso });
      deNovo = true;
    }
    const antes = db.registros().length;
    if (geracao === g0) {
      if (envio !== local) db.abrirArquivo(envio, "nuvem");
      gravar({ pendente: false, versao: novo.versao, cTag: novo.cTag, ultimo: Date.now() });
    } else {
      // houve alteração aqui durante o envio: ela fica pendente, por cima do que foi enviado
      if (envio !== local) db.abrirArquivo(juntar(SQL, local, db.exportarBytes(), envio).bytes, "nuvem");
      gravar({ versao: novo.versao, cTag: novo.cTag, ultimo: Date.now() });
      deNovo = true;
    }
    if (remoto) avisarRecebido(p, antes, r && r.conflitos);
    return;
  }
  throw new ErroRede(`O arquivo no ${p.nome} está mudando sem parar; tento de novo daqui a pouco.`);
}

/**
 * Um envio nosso cobriu uma versão gravada por outro aparelho no mesmo
 * instante: junta o que aquela versão tinha de novo (em relação à que
 * estava lá antes, "v0") com os dados daqui, e marca para enviar.
 */
async function recuperarAtropelo(SQL, p) {
  const e = estado();
  if (!e.intruso) return;
  const xr = await p.baixarRevisao(e.arquivo.id, e.intruso);   // sem internet: tenta depois
  const x = xr ? await cripto.abrirCopia(xr) : null;
  const v0 = await lerCopia(OBJ_V0);
  if (x && v0 && ehBancoFluxo(SQL, x)) {
    const antes = db.registros().length;
    const r = juntar(SQL, v0, db.exportarBytes(), x);
    db.abrirArquivo(r.bytes, "nuvem");
    gravar({ intruso: "", pendente: true });
    avisarRecebido(p, antes, r.conflitos);
  } else {
    gravar({ intruso: "" });
  }
  try { await db.apagarObjeto(OBJ_V0); } catch (_) { /* ignora */ }
}

function avisarRecebido(p, antes, conflitos = 0) {
  avisos++;
  const dif = db.registros().length - antes;
  let msg = dif > 0 ? `${dif} lançamento${dif > 1 ? "s" : ""} novo${dif > 1 ? "s" : ""} vindo${dif > 1 ? "s" : ""} do ${p.nome}.`
    : `Dados atualizados com o que mudou no ${p.nome}.`;
  if (conflitos) msg += " Alguns itens foram alterados aqui e no outro aparelho ao mesmo tempo: ficou a alteração feita aqui.";
  toast(msg, null, conflitos ? 8000 : 4000);
}

function tratarErro(e) {
  const p = prov();
  if (e instanceof ErroEntrar) {
    // "renovável": só o acesso de 1 hora venceu; ao abrir/voltar ao app ele é renovado sozinho
    if (!e.renovavel) gravar({ entrar: true });
    situacao("entrar", e.message);
  } else if (e instanceof ErroRede) {
    situacao("offline", e.message);
    clearTimeout(timerTentar);
    timerTentar = setTimeout(sincronizar, 30000);
  } else if (e instanceof cripto.ErroSenhaBase && e.cancelou) {
    semSenha = true;                    // só pede de novo quando a pessoa tocar em "Digitar a senha"
    situacao("senha", e.message);
  } else if (e instanceof ErroNaoAchado) {
    situacao("erro", txt(p, "naoAchado") || `O dados.db não foi encontrado no ${nomeDe(p)} (foi apagado?). Escolha o arquivo de novo.`);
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
let mostrados = new Map(); // id → arquivo listado
let usarSozinho = false;   // provedor de um arquivo só: usa direto, sem esperar o toque

/** `op.sozinho`: havendo um dados.db só, usa-o sem esperar o toque (tela de boas-vindas). */
async function abrirSeletor(op = {}) {
  const p = prov();
  if (!p) return;
  if (!p.conectado()) { await entrar("conectar"); return; }
  if (estado().pendente && ativo()) {
    await sincronizar();
    if (estado().pendente && !confirm(`Há alterações deste aparelho que ainda não foram para o ${p.nome}. ` +
      "Escolher outro arquivo mesmo assim? (Na próxima tela dá para juntá-las ao arquivo escolhido.)")) return;
  }
  trilha = [{ id: null, nome: p.nome }];
  usarSozinho = !!p.umArquivo || op.sozinho === true;
  $("nv-criar").hidden = p.podeCriar === false;
  $("nv-dica").innerHTML = p.textos && p.textos.dicaSeletor ? p.textos.dicaSeletor : p.navegaPastas
    ? `Abra as pastas até achar o <b>dados.db</b> que o programa do computador usa
       (o caminho aparece lá em <i>Configurações → Banco de Dados</i>).`
    : `Aqui aparecem só os arquivos criados por este app: o Google não deixa o app ver o resto do seu Drive.
       Na primeira vez, crie o <b>dados.db</b> aqui; depois, no computador, aponte o programa para ele
       (ex.: <i>G:\\Meu Drive\\Fluxo de Caixa\\dados.db</i>).`;
  const comDados = db.registros().length ? " com os dados deste aparelho" : "";   // (aparelho vazio: só "Criar")
  $("nv-criar").textContent = p.navegaPastas
    ? `➕ Criar um dados.db nesta pasta${comDados}`
    : `➕ Criar o dados.db no ${p.nome} (pasta “Fluxo de Caixa”)${comDados}`;
  $("dlg-nv").showModal();
  await listarPasta();
}

const tamanho = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1).replace(".", ",")} MB`);
const quando = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");
const caminhoTexto = () => trilha.map((p) => p.nome).join(" › ");

async function listarPasta() {
  const p = prov();
  const atual = trilha[trilha.length - 1];
  $("nv-trilha").hidden = !p.navegaPastas;
  $("nv-trilha").innerHTML = trilha.map((t, i) => (i < trilha.length - 1
    ? `<button type="button" data-nivel="${i}">${esc(t.nome)}</button>` : `<b>${esc(t.nome)}</b>`)).join(" › ");
  $("nv-itens").innerHTML = `<li class="nv-info">Carregando…</li>`;
  $("nv-criar").disabled = true;
  let itens;
  try {
    itens = await p.listar(atual.id);
  } catch (e) {
    if (e instanceof ErroEntrar) {
      $("nv-itens").innerHTML = `<li class="nv-info">${p.semRedirecionar ? esc(e.message) : `É preciso entrar de novo na sua ${esc(p.contaNome)}.`}
        <button type="button" class="botao" data-entrar>${esc(txt(p, "botaoEntrar"))}</button></li>`;
    } else {
      $("nv-itens").innerHTML = `<li class="nv-info">${esc(e.message)}
        <button type="button" class="botao" data-recarregar>Tentar de novo</button></li>`;
    }
    return;
  }
  const nome = (a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
  const pastas = itens.filter((i) => i.pasta).sort(nome);
  const bancos = itens.filter((i) => !i.pasta && /\.db$/i.test(i.nome))
    .sort((a, b) => nome(a, b) || (a.caminho || "").localeCompare(b.caminho || ""));
  const outros = itens.length - pastas.length - bancos.length;
  mostrados = new Map(bancos.map((i) => [i.id, i]));
  const vazio = p.navegaPastas ? "Nenhuma pasta ou arquivo .db aqui."
    : `Este app ainda não criou nenhum dados.db no seu ${esc(p.nome)}. Use o botão abaixo para criar.`;
  $("nv-itens").innerHTML =
    bancos.map((i) => `<li><button type="button" class="nv-arq" data-id="${esc(i.id)}">
      <span aria-hidden="true">🗄️</span><b>${esc(i.nome)}</b><small>${tamanho(i.tamanho)} · ${quando(i.modificado)}${
        !p.navegaPastas && i.caminho ? ` · ${esc(i.caminho)}` : ""}</small></button></li>`).join("") +
    pastas.map((i) => `<li><button type="button" class="nv-pasta" data-id="${esc(i.id)}" data-nome="${esc(i.nome)}">
      <span aria-hidden="true">📁</span><b>${esc(i.nome)}</b><span class="seta" aria-hidden="true">›</span></button></li>`).join("") +
    (!bancos.length && !pastas.length ? `<li class="nv-info">${vazio}</li>` : "") +
    (outros && p.navegaPastas ? `<li class="nv-info"><small>${outros} outro${outros > 1 ? "s" : ""} arquivo${outros > 1 ? "s" : ""} (não .db) não aparece${outros > 1 ? "m" : ""}.</small></li>` : "");
  $("nv-criar").disabled = false;
  if (usarSozinho && bancos.length === 1) {   // só uma vez: se voltar à lista (ex.: cancelou), espera o toque
    usarSozinho = false;
    usarArquivo(bancos[0].id);
  }
}

async function usarArquivo(id) {
  const SQL = db.motor(), p = prov();
  const caminho = p.navegaPastas ? caminhoTexto() : ((mostrados.get(id) || {}).caminho || p.nome);
  $("nv-itens").innerHTML = `<li class="nv-info">Abrindo o arquivo…</li>`;
  let m, bytes, protecaoNova = cripto.mudancaAEnviar();
  try {
    m = await p.meta(id);
    const bruto = await p.baixar(m);
    // o arquivo de lá protegido: vale a proteção dele. Comum: vale a deste aparelho,
    // menos com o computador (Tailscale), onde a proteção é ligada no programa
    let segue = cripto.protegido(bruto) || !cripto.ativa();
    if (!segue && p.id === "computador") {
      if (!confirm("Este aparelho está protegido com senha, e o dados.db do computador não.\n\n" +
        "Com o computador (Tailscale), a proteção é ligada no programa do computador. Se continuar, " +
        "a proteção deste aparelho é tirada. Continuar?")) return listarPasta();
      segue = true;
    }
    bytes = await cripto.abrir(bruto, { motivo: "nuvem", segue });
    semSenha = false;
    if (segue && protecaoNova) {               // a do arquivo de lá venceu
      await cripto.mudancaEnviada(protecaoNova);
      protecaoNova = "";
    }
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
    modo = await perguntarPrimeiraVez(p, junto.novos, contarLancamentos(SQL, bytes));
    if (!modo) return listarPasta();
  }
  const final = modo === "juntar" ? junto.bytes : bytes;
  let versao = m;
  if (modo === "juntar") {
    try {
      versao = await enviarSelado(p, m.id, final, m);
    } catch (e) {
      alert(e instanceof ErroConflito ? `O arquivo acabou de mudar no ${p.nome}. Escolha-o de novo.` : e.message);
      return listarPasta();
    }
    await cripto.mudancaEnviada(protecaoNova);
    protecaoNova = "";
  }
  db.abrirArquivo(final, "nuvem");
  limparDesfazer();               // outro arquivo: os passos de desfazer do anterior não valem aqui
  await gravarBase(final);
  gravar({
    arquivo: { id: m.id, nome: m.nome, caminho },
    versao: versao.versao, cTag: versao.cTag, pendente: false, ultimo: Date.now(), entrar: false, intruso: "",
  });
  if (versao.intruso) {             // (raríssimo) o computador gravou bem no meio do envio
    await guardarCopia(OBJ_V0, bytes);
    gravar({ intruso: versao.intruso });
  }
  $("dlg-nv").close();
  situacao("ok");
  registrarCopia();
  document.dispatchEvent(new Event("nuvem-ligada"));
  toast((modo === "juntar"
    ? `Sincronização ligada. ${junto.novos} lançamento${junto.novos > 1 ? "s" : ""} deste aparelho ${junto.novos > 1 ? "foram acrescentados" : "foi acrescentado"} ao ${p.nome}.`
    : `Sincronização ligada: ${db.registros().length} lançamentos.`) +
    (protecaoNova ? ` O dados.db do ${p.nome} passa a ficar protegido com a senha deste aparelho.` : ""), null, 7000);
  // o arquivo de lá é comum e este aparelho foi protegido aqui: vai embaralhado na próxima rodada
  if (versao.intruso || protecaoNova) sincronizar();
}

function perguntarPrimeiraVez(p, soAqui, naNuvem) {
  const dlg = $("dlg-nv1");
  const s = soAqui > 1;
  $("nv1-titulo").textContent = `Juntar com o ${p.nome}?`;
  $("nv1-texto").innerHTML = `Este aparelho tem <b>${soAqui} lançamento${s ? "s" : ""}</b> que ${s ? "não estão" : "não está"}
    no arquivo do ${esc(p.nome)} (que tem ${naNuvem}). O que fazer com ${s ? "eles" : "ele"}?`;
  $("nv1-juntar-txt").textContent = `${s ? "Os" : "O"} ${soAqui} ${s ? "são acrescentados" : "é acrescentado"} ao arquivo do ${p.nome}.`;
  $("nv1-nuvem-titulo").textContent = `Ficar só com os do ${p.nome}`;
  $("nv1-nuvem-txt").textContent = `${s ? "Os" : "O"} ${soAqui} ${s ? "são descartados" : "é descartado"} deste aparelho (bom se eram só testes).`;
  dlg.returnValue = "";
  dlg.showModal();
  return new Promise((ok) => {
    dlg.addEventListener("close", () => ok(dlg.returnValue || null), { once: true });
  });
}

async function criarArquivo() {
  const p = prov();
  const pasta = trilha[trilha.length - 1];
  const n = db.registros().length;
  const onde = p.navegaPastas ? `na pasta “${pasta.nome}”` : `no seu ${p.nome} (pasta “Fluxo de Caixa”)`;
  if (!confirm(n ? `Criar o arquivo “dados.db” ${onde} com os ${n} lançamentos deste aparelho?`
    : `Criar o arquivo “dados.db” ${onde}? Os lançamentos que você fizer vão ficar nele.`)) return;
  const bytes = db.exportarBytes();
  let novo;
  $("nv-criar").disabled = true;
  try {
    novo = await p.criar(pasta.id, "dados.db", await cripto.selar(bytes));
  } catch (e) {
    $("nv-criar").disabled = false;
    alert(e instanceof ErroJaExiste ? `${e.message} Toque nele para usá-lo.` : e.message);
    if (e instanceof ErroJaExiste) listarPasta();
    return;
  }
  await gravarBase(bytes);
  await cripto.mudancaEnviada(cripto.mudancaAEnviar());
  gravar({
    arquivo: { id: novo.id, nome: novo.nome, caminho: novo.caminho || caminhoTexto() },
    versao: novo.versao, cTag: novo.cTag, pendente: false, ultimo: Date.now(), entrar: false, intruso: "",
  });
  $("dlg-nv").close();
  situacao("ok");
  registrarCopia();
  document.dispatchEvent(new Event("nuvem-ligada"));
  toast(`Sincronização ligada: dados.db criado no ${p.nome}.`, null, 6000);
}

function atualizarCaminho(m) {
  const a = estado().arquivo;
  if (!a) return;
  const caminho = m.caminho || a.caminho;
  if (a.caminho !== caminho || a.nome !== m.nome) gravar({ arquivo: { ...a, caminho, nome: m.nome } });
}

// ── conectar / desconectar ──────────────────────────────────────────────
async function entrar(intencao) {
  const p = prov();
  if (!p) return;
  if (!p.semRedirecionar) {
    await db.salvarAgora();      // a página vai sair para o login
    await p.entrar(intencao);
    return;
  }
  // computador: a janela de pareamento abre aqui mesmo
  if (!(await p.entrar(intencao))) {
    if (intencao === "conectar" && !p.conectado()) {   // desistiu: volta ao início
      gravarConfig(CHAVE, PADRAO);
      situacao("");
    }
    return;
  }
  if (intencao === "reentrar" && estado().arquivo) {
    situacao("enviando");
    if (await sincronizar()) toast(`Conectado de novo ao ${p.nome}.`);
  } else {
    abrirSeletor();
  }
}

/** Começa do zero com o provedor `id` (jaEntrou: a janela de pareamento dele já foi concluída). */
async function conectar(id, jaEntrou = false) {
  for (const p of PROVEDORES) if (!(jaEntrou && p.id === id)) p.sair();
  localStorage.removeItem(CHAVE_TROCA);
  gravarConfig(CHAVE, { ...PADRAO, provedor: id });
  situacao("");
  try { await db.apagarObjeto(OBJ_BASE); } catch (_) { /* ignora */ }
  try { await db.apagarObjeto(OBJ_V0); } catch (_) { /* ignora */ }
  if (jaEntrou) await abrirSeletor();
  else await entrar("conectar");
}

// ── tela de boas-vindas (js/boasvindas.js) ─────────────────────────────
// Só as nuvens: o computador (Tailscale) fica nas Configurações, para quem já o conhece.
const INICIO = {
  gdrive: ["☁️ Continuar com Google",
    "Os dados ficam no seu Google Drive e aparecem em qualquer celular ou computador em que você entrar com a mesma conta."],
  onedrive: ["☁️ Continuar com Microsoft (OneDrive)",
    "Os dados ficam no seu OneDrive e aparecem em qualquer celular ou computador em que você entrar com a mesma conta."],
};
/** As opções da tela de boas-vindas (a primeira é a principal). */
export const provedoresParaInicio = () => configurados().filter((p) => INICIO[p.id]).map((p, i) => ({
  id: p.id, principal: i === 0, botao: INICIO[p.id][0], texto: INICIO[p.id][1],
}));

/** "Continuar com Google" (ou outro): conecta e, havendo um dados.db só, abre-o sem perguntar. */
export async function conectarDoInicio(id) {
  const novo = configurados().find((q) => q.id === id);
  if (!novo || !INICIO[id]) return;
  const p = prov();
  if (p && p.id === id && p.conectado() && !estado().arquivo) {   // já entrou antes, faltou o arquivo
    await abrirSeletor({ sozinho: true });
    return;
  }
  localStorage.setItem(CHAVE_INICIO, id);   // vale para a volta do login
  await conectar(id);
}

/**
 * Troca a sincronização para outro provedor sem desconectar antes: a conexão
 * atual só é largada quando a nova dá certo. Se a pessoa desistir no meio
 * (cancelar a janela do computador ou o login do Google), fica tudo como estava.
 */
async function trocar(id) {
  const a = prov(), novo = configurados().find((q) => q.id === id);
  if (!a || !novo || a.id === id) return;
  if (estado().pendente && ativo()) await sincronizar();
  const destino = novo.rotulo || novo.nome;
  let msg = `Trocar do ${a.nome} para o ${destino}?\n\nOs dados continuam neste aparelho. O arquivo no ${a.nome} ` +
    "não é apagado, mas as alterações deixam de ir para lá.";
  if (estado().pendente) {
    msg += `\n\nHá alterações deste aparelho que ainda não foram para o ${a.nome}: elas continuam aqui ` +
      `e, na próxima tela, dá para juntá-las ao arquivo do ${novo.nome}.`;
  }
  if (!confirm(msg)) return;
  if (novo.semRedirecionar) {
    if (!(await novo.entrar("conectar"))) return;      // desistiu: continua como estava
    await conectar(id, true);
    return;
  }
  // o login é fora do app (a página sai e volta): guarda a conexão atual,
  // que só é largada se o login der certo (veja concluirTroca)
  localStorage.setItem(CHAVE_TROCA, JSON.stringify(estado()));
  gravarConfig(CHAVE, { ...PADRAO, provedor: id });
  await entrar("conectar");
}

/**
 * Na volta de uma troca com login fora do app: se o login deu certo, larga a
 * conexão anterior; se não (cancelou, deu erro, fechou a página), volta a ela.
 * Devolve true se voltou.
 */
function concluirTroca(retorno) {
  let antes = null;
  try { antes = JSON.parse(localStorage.getItem(CHAVE_TROCA)); } catch (_) { /* ignora */ }
  if (!antes) return false;
  localStorage.removeItem(CHAVE_TROCA);
  const p = prov();
  if (p && p.conectado() && p.id !== antes.provedor) {
    for (const q of PROVEDORES) if (q.id !== p.id) q.sair();
    return false;
  }
  const tentou = p ? `${p.id === "gdrive" ? "no Google" : p.id === "onedrive" ? "na Microsoft" : `no ${p.nome}`}` : "";
  gravarConfig(CHAVE, { ...PADRAO, ...antes });
  desenhar();
  const volta = `Continua a sincronização com o ${nomeDe(prov())}.`;
  if (retorno && retorno.erro && !retorno.cancelou) alert(`Não foi possível entrar ${tentou}: ${retorno.erro}\n\n${volta}`);
  else toast(`Troca cancelada. ${volta}`, null, 6000);
  return true;
}

async function desconectar(silencioso = false) {
  const p = prov();
  if (!silencioso) {
    let msg = `Desconectar do ${nomeDe(p)}?\n\nOs dados continuam neste aparelho, mas as alterações deixam de ir para o ${nomeDe(p)}.`;
    if (estado().pendente) msg += "\n\nATENÇÃO: há alterações deste aparelho que ainda não foram enviadas.";
    if (!confirm(msg)) return;
  }
  for (const q of PROVEDORES) q.sair();
  localStorage.removeItem(CHAVE_TROCA);
  gravarConfig(CHAVE, PADRAO);
  situacao("");
  try { await db.apagarObjeto(OBJ_BASE); } catch (_) { /* ignora */ }
  try { await db.apagarObjeto(OBJ_V0); } catch (_) { /* ignora */ }
  if (!silencioso) toast(`Desconectado do ${nomeDe(p)}.`);
}

/**
 * O acesso ao Google Drive vale 1 hora. Se venceu, vai ao Google e volta
 * sem pedir nada (a página recarrega). Só quando nada está sendo digitado.
 * Devolve true se saiu da página.
 */
function podeRenovar() {
  const p = prov();
  return !!p && !!p.renovarEmSilencio && ativo() && !estado().entrar &&
    navigator.onLine && p.precisaRenovar();
}
async function renovarAgora() {
  if (document.visibilityState !== "visible" || document.querySelector("dialog[open]") || !podeRenovar()) return false;
  await db.salvarAgora();
  return prov().renovarEmSilencio();
}
/** Ao abrir o app (antes da senha e de carregar a base). */
export function renovarNaAbertura() {
  return podeRenovar() && prov().renovarEmSilencio();
}

// ── tela ────────────────────────────────────────────────────────────────
const hora = (ms) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

const CHIP = {
  ok: ["Sincronizado", "ok"], enviando: ["Enviando…", "enviando"], offline: ["Sem internet", "alerta"],
  entrar: ["Entrar de novo", "erro"], erro: ["Erro", "erro"], senha: ["Falta a senha", "erro"],
};

function desenhar() {
  document.dispatchEvent(new Event("nuvem-desenhada"));   // (o quadro da proteção depende de por onde sincroniza)
  const e = estado(), p = prov(), lista = configurados();
  const con = !!p && p.conectado(), liga = con && !!e.arquivo;
  $("nv-bloco").hidden = !lista.length;
  $("nv-desligado").hidden = con;
  $("nv-ligado").hidden = !con;
  $("a-sobre").textContent = liga
    ? `Os dados ficam neste aparelho e no seu ${p.nome} (sincronização ligada em Configurações).`
    : "Os dados ficam só neste aparelho; nada é enviado para a internet.";
  if (!con) {
    const botoes = $("nv-botoes");
    const chave = lista.map((q) => q.id).join();
    if (botoes.dataset.chave !== chave) {
      botoes.dataset.chave = chave;
      botoes.innerHTML = lista.map((q) => `<div class="nv-opcao">
        <button type="button" class="botao" data-conectar="${q.id}">${esc(q.botao || `☁️ Conectar ao ${q.nome}`)}</button>
        <small>${esc(q.descricao || `O arquivo fica no seu ${q.nome}; o programa do computador grava nele pela pasta do ${q.nome}.`)}</small>
      </div>`).join("");
    }
  }

  // indicador no topo
  const chip = $("nv-chip");
  const tipo = liga ? (sit.tipo || (e.entrar ? "entrar" : "")) : "";
  chip.hidden = !tipo;
  if (tipo) {
    let [texto, cls] = CHIP[tipo];
    if (tipo === "offline") texto = txt(p, e.pendente ? "chipAguardando" : "chipOffline");
    if (tipo === "entrar") texto = txt(p, "chipEntrar");
    chip.textContent = `${p.icone || "☁️"} ${texto}`;
    chip.className = `nv-chip ${cls}`;
    chip.title = textoStatus(p, e, tipo);
  }
  // a conta (e-mail do Google/Microsoft; no Tailscale, o nome do computador) embaixo do nome do app
  const c = liga ? p.conta() : null;
  const quem = c ? (p.semRedirecionar ? c.nome : c.email || c.nome) || "" : "";
  $("nv-quem").hidden = !quem;
  $("nv-quem").textContent = quem;
  $("nv-quem").title = quem ? `${maiuscula(p.contaNome)}: ${quem}` : "";
  // faixa na aba Dados quando é preciso agir
  const faixa = $("d-nuvem");
  faixa.hidden = !(liga && (tipo === "entrar" || tipo === "erro" || tipo === "senha"));
  const botaoSenha = '<button type="button" class="botao primario" data-senha>Digitar a senha</button>';
  if (!faixa.hidden) {
    faixa.innerHTML = `<span>${p.icone || "☁️"} ${esc(textoStatus(p, e, tipo))}</span>` + (tipo === "entrar"
      ? `<button type="button" class="primario" data-entrar>${esc(txt(p, "botaoEntrar"))}</button>`
      : tipo === "senha" ? botaoSenha : `<button type="button" data-config>Ver</button>`);
  }
  if (!con) return;

  const ct = p.conta();
  $("nv-conta").innerHTML = (ct && (ct.nome || ct.email))
    ? `${esc(maiuscula(p.nome))}: <b>${esc(ct.nome || ct.email)}</b>${ct.nome && ct.email ? ` (${esc(ct.email)})` : ""}`
    : `Conectado ao ${esc(p.nome)}.`;
  $("nv-arquivo").innerHTML = e.arquivo
    ? `Arquivo: <b>${esc(e.arquivo.caminho)} › ${esc(e.arquivo.nome)}</b>`
    : `Falta escolher o arquivo dados.db no ${esc(p.nome)}.`;
  $("nv-trocar").textContent = p.umArquivo ? txt(p, "trocar") : (e.arquivo ? "📂 Trocar arquivo" : "📂 Escolher o arquivo");
  $("nv-trocar").classList.toggle("primario", !e.arquivo || (p.umArquivo && tipo === "erro"));
  // um arquivo só: o botão só aparece quando é preciso (ainda sem arquivo, ou o programa trocou de arquivo)
  $("nv-trocar").hidden = !!p.umArquivo && !!e.arquivo && tipo !== "erro";
  $("nv-nota").textContent = txt(p, "nota");
  $("nv-agora").hidden = !e.arquivo;
  $("nv-status").innerHTML = liga ? esc(textoStatus(p, e, tipo || "ok")) +
    (tipo === "entrar" ? ` <button type="button" class="botao primario" data-entrar>${esc(txt(p, "botaoEntrar"))}</button>` : "") +
    (tipo === "senha" ? " " + botaoSenha : "") : "";
  $("nv-status").className = tipo === "erro" || tipo === "entrar" || tipo === "senha" ? "neg" : "";
  // trocar para outro provedor sem desconectar antes
  const outros = lista.filter((q) => q.id !== p.id);
  const chaveOutros = outros.map((q) => q.id).join();
  if ($("nv-outros").dataset.chave !== chaveOutros) {
    $("nv-outros").dataset.chave = chaveOutros;
    $("nv-outros").innerHTML = outros.map((q) =>
      `<button type="button" class="b-leve" data-trocar="${q.id}">${esc(`${q.icone || "☁️"} Trocar para o ${q.rotulo || q.nome}`)}</button>`).join("");
  }
  $("nv-sair").textContent = `Desconectar do ${p.nome}`;
}

function textoStatus(p, e, tipo) {
  switch (tipo) {
    case "enviando": return `Enviando as alterações para o ${p.nome}…`;
    case "offline": return `${p.semRedirecionar && sit.msg ? sit.msg : `Sem conexão com o ${p.nome}.`} ${
      txt(p, e.pendente ? "offlinePendente" : "offline")}`;
    case "entrar": return sit.msg || `É preciso entrar de novo na sua ${p.contaNome}.`;
    case "erro": return sit.msg;
    case "senha": return "O dados.db está protegido com senha. Digite a senha (a mesma do programa do computador) para continuar sincronizando; as alterações daqui ficam guardadas.";
    default: return e.ultimo ? `Sincronizado (conferido às ${hora(e.ultimo)}).` : "Sincronizado.";
  }
}

// ── início ──────────────────────────────────────────────────────────────
/** Se o app acabou de voltar do login (Google ou Microsoft), termina o login (antes de tudo). */
export async function voltaDoLogin() {
  for (const p of configurados()) {
    try {
      const r = await p.concluirLogin();
      if (r) return { ...r, provedor: p.id };
    } catch (e) {
      return { erro: e.message, provedor: p.id };
    }
  }
  return null;
}

export function iniciarNuvem() {
  db.aoMudar((origem) => {
    if (origem === "nuvem") return;
    if (origem === "apagar") {
      // apagar os dados deste aparelho não pode apagar os da nuvem: desliga a sincronização
      if (estado().provedor) desconectar(true);
      return;
    }
    if (!ativo()) return;
    geracao++;
    if (!estado().pendente) gravar({ pendente: true });
    clearTimeout(timerEnvio);
    timerEnvio = setTimeout(sincronizar, ESPERA_ENVIO);
  });

  $("nv-trocar").onclick = () => abrirSeletor();
  $("nv-agora").onclick = async () => {
    if (estado().entrar || (sit.tipo === "entrar")) { await entrar("reentrar"); return; }
    semSenha = false;                   // (tocou em "Sincronizar agora": pode pedir a senha)
    const a = avisos;
    // (se chegou novidade, fica o aviso dela, que diz mais)
    if (await sincronizar() && avisos === a) toast(`Sincronizado com o ${nomeNuvem()}.`);
  };
  $("nv-sair").onclick = () => desconectar(false);
  $("nv-criar").onclick = criarArquivo;
  $("nv-chip").onclick = () => document.dispatchEvent(new CustomEvent("ir-para-aba", { detail: "config" }));
  document.addEventListener("click", (ev) => {
    const con = ev.target.closest("[data-conectar]");
    if (con) { conectar(con.dataset.conectar); return; }
    const tro = ev.target.closest("[data-trocar]");
    if (tro) { trocar(tro.dataset.trocar); return; }
    if (ev.target.closest("[data-entrar]")) { entrar(estado().arquivo ? "reentrar" : "conectar"); return; }
    if (ev.target.closest("[data-senha]")) { semSenha = false; sincronizar(); return; }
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
  const inicio = localStorage.getItem(CHAVE_INICIO);   // o login começou na tela de boas-vindas?
  localStorage.removeItem(CHAVE_INICIO);
  if (concluirTroca(retorno)) retorno = null;   // a troca não se completou: voltou à conexão anterior
  if (db.apagadoAoAbrir() && estado().provedor) {
    // apagou os dados daqui por não ter a senha: a nuvem fica como está, e a sincronização é desligada
    desconectar(true);
    retorno = null;
    toast("Dados apagados deste aparelho. A sincronização foi desligada (o dados.db de lá não mudou).", null, 7000);
  }
  const p = prov();
  if (retorno && p && retorno.provedor === p.id) {
    if (retorno.precisaEntrar) {
      // a renovação silenciosa não deu (ex.: saiu da conta Google neste aparelho)
      gravar({ entrar: true });
      situacao("entrar", `É preciso entrar de novo na sua ${p.contaNome}.`);
    } else if (retorno.cancelou) {
      toast(`Login ${p.id === "gdrive" ? "no Google" : "na Microsoft"} cancelado.`);
    } else if (retorno.erro) {
      alert(`Não foi possível entrar na ${p.contaNome}: ${retorno.erro}`);
    } else if (!estado().arquivo) {
      // da tela de boas-vindas: fica na aba Dados e, havendo um dados.db só, já o abre
      const doInicio = inicio === p.id;
      document.dispatchEvent(new CustomEvent("ir-para-aba", { detail: doInicio ? "dados" : "config" }));
      abrirSeletor({ sozinho: doInicio });
    }
  }
  if (!estado().entrar || (retorno && !retorno.erro)) sincronizar();

  document.addEventListener("visibilitychange", async () => {
    if (!ativo() || estado().entrar) return;
    if (document.visibilityState === "hidden") {
      if (estado().pendente) sincronizar();          // ao sair do app, envia o que faltar
    } else if (await renovarAgora()) {
      // foi renovar o acesso: a página volta sozinha
    } else if (Date.now() - ultimaConferida > 3000) {
      sincronizar();                                 // ao voltar, traz as novidades
    }
  });
  // no computador, a janela do navegador pode ficar "visível" atrás de outras:
  // ao clicar nela de novo, confere na hora
  window.addEventListener("focus", async () => {
    if (!ativo() || estado().entrar || rodando || await renovarAgora()) return;
    if (Date.now() - ultimaConferida > 3000) sincronizar();
  });
  window.addEventListener("online", async () => {
    if (estado().entrar || await renovarAgora()) return;
    sincronizar();
  });
  setInterval(() => {
    if (document.visibilityState === "visible" && !estado().entrar && !rodando) sincronizar();
  }, INTERVALO);
}

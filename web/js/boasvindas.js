// Boas-vindas: na primeira vez que o app abre num aparelho sem nenhum
// lançamento e sem sincronização, oferece trazer os dados de onde eles já
// estão. "Continuar com Google" entra na conta e abre sozinho o dados.db do
// Google Drive — em qualquer navegador, como num app com conta, mas os dados
// continuam no Drive da própria pessoa. Quem já usa o app nunca vê esta tela.

import * as db from "./db.js";
import { ativo as nuvemAtiva, provedoresParaInicio, conectarDoInicio } from "./nuvem.js";
import { abrirDb } from "./arquivo.js";
import { lerConfig, gravarConfig, toast } from "./ui.js";
import { esc } from "./util.js";

const CHAVE = "fluxo.boasVindas";
const $ = (id) => document.getElementById(id);

/** Mostrar a tela? (`retorno` = volta de um login, se houve) */
export function deveMostrar(retorno) {
  if (lerConfig(CHAVE, { semConta: false }).semConta) return false;
  if (db.registros().length || nuvemAtiva()) return false;
  // voltando de um login que deu certo: o app já está abrindo o dados.db
  if (retorno && !retorno.erro && !retorno.cancelou && !retorno.precisaEntrar) return false;
  return true;
}

function fechar() {
  $("boas").hidden = true;
  document.body.classList.remove("boas-vindas");
}

export function mostrarBoasVindas() {
  const opcoes = provedoresParaInicio();
  $("bv-opcoes").innerHTML = opcoes.map((p) => `<div class="bv-opcao">
      <button type="button" class="botao${p.principal ? " primario" : ""}" data-inicio="${esc(p.id)}">${esc(p.botao)}</button>
      <small>${esc(p.texto)}</small>
    </div>`).join("");
  $("bv-opcoes").onclick = (ev) => {
    const b = ev.target.closest("[data-inicio]");
    if (b) conectarDoInicio(b.dataset.inicio);
  };
  $("bv-abrir").onchange = async (ev) => { if (await abrirDb(ev.target)) fechar(); };
  $("bv-sem").onclick = () => {
    gravarConfig(CHAVE, { semConta: true });
    fechar();
    toast("Os dados ficam somente neste aparelho. Para sincronizar depois: Configurações.", null, 6000);
  };
  // some sozinha quando os dados chegam (arquivo aberto, sincronização ligada)
  const conferir = () => { if (!$("boas").hidden && (db.registros().length || nuvemAtiva())) fechar(); };
  db.aoMudar(conferir);
  document.addEventListener("nuvem-ligada", conferir);
  $("boas").hidden = false;
  document.body.classList.add("boas-vindas");
}

// Aba Configurações: avisos de data (aba Dados) e lembrete de cópia de segurança.

import * as db from "./db.js";
import { lerConfig, gravarConfig, ultimaCopia } from "./ui.js";
import { fazerCopia } from "./arquivo.js";

export const VERSAO_APP = "0.2.1";
const PADRAO = { avisoPassado: 400, avisoFuturo: 0, lembreteDias: 7 };
const DIA = 86400000;
const $ = (id) => document.getElementById(id);

/** Configurações atuais (usadas também pela aba Dados). */
export function config() {
  return lerConfig("fluxo.config", PADRAO);
}

export function iniciarConfig() {
  // marca o primeiro uso: o lembrete conta a partir daqui até haver uma cópia
  try {
    if (!localStorage.getItem("fluxo.inicio")) localStorage.setItem("fluxo.inicio", String(Date.now()));
  } catch (_) { /* ignora */ }

  const c = config();
  const campos = [["s-pas", "avisoPassado"], ["s-fut", "avisoFuturo"], ["s-lembrete", "lembreteDias"]];
  for (const [id, chave] of campos) {
    $(id).value = c[chave];
    $(id).addEventListener("change", () => {
      const v = Math.max(0, Math.round(Number($(id).value) || 0));
      $(id).value = v;
      gravarConfig("fluxo.config", { ...config(), [chave]: v });
      verificarLembrete();
    });
  }
  $("s-copiar").onclick = fazerCopia;
  $("s-versao").textContent = `Fluxo de Caixa — versão web ${VERSAO_APP} (protótipo).`;
  document.addEventListener("copia-feita", verificarLembrete);
  db.aoMudar(verificarLembrete);
  verificarLembrete();
}

const dataBr = (ms) => new Date(ms).toLocaleDateString("pt-BR");

/** Mostra (ou esconde) o aviso de cópia no topo da aba Dados. */
function verificarLembrete() {
  const ult = ultimaCopia();
  const dias = ult ? Math.floor((Date.now() - ult) / DIA) : null;
  $("s-ultima").innerHTML = ult
    ? `Última cópia: <b>${dataBr(ult)}</b>${dias ? ` (há ${dias} dia${dias > 1 ? "s" : ""})` : " (hoje)"}.`
    : "Nenhuma cópia feita por este aparelho ainda.";

  const el = $("d-lembrete");
  const limite = config().lembreteDias;
  let inicio = null;
  try { inicio = Number(localStorage.getItem("fluxo.inicio")) || null; } catch (_) { /* ignora */ }
  const referencia = ult || inicio || Date.now();
  let adiado = 0;
  try { adiado = Number(localStorage.getItem("fluxo.lembreteAdiado")) || 0; } catch (_) { /* ignora */ }
  const passou = Math.floor((Date.now() - referencia) / DIA);
  const mostrar = limite > 0 && db.registros().length > 0 && passou >= limite && Date.now() - adiado > DIA;
  el.hidden = !mostrar;
  if (!mostrar) return;
  el.innerHTML = `<span>💾 ${ult ? `Faz ${passou} dias que não é feita uma cópia dos dados.`
    : "Ainda não foi feita nenhuma cópia dos dados deste aparelho."}</span>
    <button type="button" class="primario" data-acao="copiar">Fazer cópia</button>
    <button type="button" data-acao="depois">Depois</button>`;
  el.querySelector('[data-acao="copiar"]').onclick = fazerCopia;
  el.querySelector('[data-acao="depois"]').onclick = () => {
    try { localStorage.setItem("fluxo.lembreteAdiado", String(Date.now())); } catch (_) { /* ignora */ }
    el.hidden = true;
  };
}

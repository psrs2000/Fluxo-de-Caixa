// Janela "Mostrar itens" — mesma lógica da versão desktop:
// MARCADO = aparece; desmarcado = escondido. O chamador guarda os itens
// ESCONDIDOS (Set `escondidos`, alterado aqui), assim itens novos já aparecem.

import { esc } from "./util.js";

/**
 * @param {object} o
 *   nome       — título (ex.: "Categoria")
 *   dica       — texto extra (opcional)
 *   visiveis   — itens que podem aparecer com a seleção atual
 *   ocultos    — itens escondidos fora da seleção atual (listados no fim)
 *   escondidos — Set com os itens escondidos (alterado aqui)
 *   aoMudar    — chamado após cada mudança (uma vez só em Marcar/Desmarcar todos)
 *   rotulo     — texto exibido para cada item (opcional)
 *
 * Modo "escolher" (aba Médias): em vez de `escondidos`, passe `marcados`
 * (Set dos itens MARCADOS — itens novos começam desmarcados), além de
 * `titulo` e `dicaBase` para o texto da janela.
 */
export function abrirMostrar(o) {
  const rotulo = o.rotulo || ((s) => (s.trim() ? s : "(em branco)"));
  const dlg = document.getElementById("dlg-mostrar");
  const marcado = (s) => (o.marcados ? o.marcados.has(s) : !o.escondidos.has(s));
  const definir = (s, sim) => {
    if (o.marcados) { if (sim) o.marcados.add(s); else o.marcados.delete(s); }
    else if (sim) o.escondidos.delete(s);
    else o.escondidos.add(s);
  };
  const item = (s) => `
    <label class="item"><input type="checkbox" value="${esc(s)}"${marcado(s) ? " checked" : ""}>
    <span>${esc(rotulo(s))}</span></label>`;

  dlg.innerHTML = `
    <form method="dialog" class="folha">
      <header>
        <h2>${esc(o.titulo || "Mostrar itens")} — ${esc(o.nome)}</h2>
        <button class="fechar" value="ok" aria-label="Fechar">✕</button>
      </header>
      <p class="dica">${o.dicaBase || "Marque o que <b>deve aparecer</b>."}${o.dica ? "<br>" + o.dica : ""}</p>
      <div class="linha-botoes">
        <button type="button" data-acao="todos">Marcar todos</button>
        <button type="button" data-acao="nenhum">Desmarcar todos</button>
      </div>
      <input type="search" class="busca" placeholder="Pesquisar…" aria-label="Pesquisar">
      <div class="lista-itens">
        ${o.visiveis.map(item).join("")}
        ${o.ocultos.length ? `<p class="sep-ocultos">Escondidos, fora da seleção atual:</p>${o.ocultos.map(item).join("")}` : ""}
        ${!o.visiveis.length && !o.ocultos.length ? `<p class="vazio">Nenhum item com os filtros atuais.</p>` : ""}
      </div>
      <footer><button class="primario" value="ok">Pronto</button></footer>
    </form>`;

  const checks = [...dlg.querySelectorAll(".lista-itens input")];
  const sepOcultos = dlg.querySelector(".sep-ocultos");
  const [bTodos, bNenhum] = dlg.querySelectorAll(".linha-botoes button");
  let lote = false;

  for (const c of checks) {
    c.addEventListener("change", () => {
      definir(c.value, c.checked);
      if (!lote) o.aoMudar();
    });
  }

  const marcar = (valor) => {
    // com pesquisa ativa, vale só para os itens encontrados
    lote = true;
    for (const c of checks) {
      if (c.closest(".item").hidden || c.checked === valor) continue;
      c.checked = valor;
      c.dispatchEvent(new Event("change"));
    }
    lote = false;
    o.aoMudar();
  };
  bTodos.onclick = () => marcar(true);
  bNenhum.onclick = () => marcar(false);

  // "Enter" na pesquisa não fecha a janela
  dlg.querySelector(".busca").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); ev.target.blur(); }
  });
  dlg.querySelector(".busca").addEventListener("input", (ev) => {
    const t = ev.target.value.trim().toLowerCase();
    for (const c of checks) {
      const lbl = c.closest(".item");
      lbl.hidden = !!t && !lbl.textContent.toLowerCase().includes(t);
    }
    if (sepOcultos) {
      const nOcultos = o.ocultos.length;
      sepOcultos.hidden = checks.slice(-nOcultos).every((c) => c.closest(".item").hidden);
    }
    bTodos.textContent = t ? "Marcar encontrados" : "Marcar todos";
    bNenhum.textContent = t ? "Desmarcar encontrados" : "Desmarcar todos";
  });

  if (!checks.length) {
    bTodos.disabled = bNenhum.disabled = true;
    dlg.querySelector(".busca").disabled = true;
  }
  dlg.showModal();
}

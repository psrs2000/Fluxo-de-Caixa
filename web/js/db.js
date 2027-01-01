// Banco de dados: o MESMO formato do dados.db da versão desktop (SQLite),
// rodando no navegador (sql.js) e guardado no próprio aparelho (IndexedDB).

import { parseData, normalizarData, parseValor } from "./util.js";
import * as cripto from "./cripto.js";

let SQL = null;
let db = null;
let cache = null;              // lista de lançamentos (sem o registro "fantasma")
let timerSalvar = null;
const ouvintes = new Set();    // telas que redesenham quando os dados mudam

const IDB_NOME = "fluxo-de-caixa", IDB_LOJA = "arquivos", IDB_CHAVE = "dados.db";

// ── IndexedDB (onde o arquivo fica guardado no aparelho) ──────────────
function abrirIDB() {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(IDB_NOME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_LOJA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}
async function idb(modo, fn) {
  const banco = await abrirIDB();
  return new Promise((ok, erro) => {
    const tx = banco.transaction(IDB_LOJA, modo);
    const req = fn(tx.objectStore(IDB_LOJA));
    tx.oncomplete = () => { banco.close(); ok(req && req.result); };
    tx.onerror = () => { banco.close(); erro(tx.error); };
  });
}
const idbLer = () => idb("readonly", (s) => s.get(IDB_CHAVE));
const idbGravar = (bytes) => idb("readwrite", (s) => s.put(bytes, IDB_CHAVE));
const idbApagar = () => idb("readwrite", (s) => s.delete(IDB_CHAVE));

/** Guarda/lê outros objetos no mesmo lugar (ex.: a pasta do backup automático). */
export const guardarObjeto = (chave, valor) => idb("readwrite", (s) => s.put(valor, chave));
export const lerObjeto = (chave) => idb("readonly", (s) => s.get(chave));
export const apagarObjeto = (chave) => idb("readwrite", (s) => s.delete(chave));
let apagouAoAbrir = false;
/** Na abertura, a pessoa apagou os dados daqui (base protegida, sem a senha nem a chave)? */
export const apagadoAoAbrir = () => apagouAoAbrir;
cripto.ligarArmazenamento({ guardar: guardarObjeto, ler: lerObjeto, apagar: apagarObjeto });
// a proteção mudou (ligada no computador, senha nova, tirada): regrava a cópia daqui do jeito novo
cripto.aoMudar(() => { if (db) salvarAgora(); });

// ── início ────────────────────────────────────────────────────────────
export async function iniciar() {
  // eslint-disable-next-line no-undef
  SQL = await initSqlJs({ locateFile: (f) => `vendor/${f}` });
  let bytes = await idbLer();
  if (bytes && cripto.protegido(bytes)) {
    // base protegida com senha: abre com a chave lembrada aqui ou pedindo a senha (js/cofre.js)
    try {
      bytes = await cripto.abrir(bytes, { motivo: "inicio" });
    } catch (e) {
      if (!e || !e.apagar) throw e;
      await idbApagar();          // sem a senha nem a chave: começa vazio (e a sincronização é desligada)
      bytes = null;
      apagouAoAbrir = true;
    }
  }
  db = bytes ? new SQL.Database(bytes) : new SQL.Database();
  criarEsquema();
  migrarCadastros();
  cache = null;
  // pede ao navegador para não apagar os dados quando faltar espaço
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch (_) { /* ignora */ }
  }
}

function criarEsquema() {
  db.run(`CREATE TABLE IF NOT EXISTS registros (
    id INTEGER PRIMARY KEY AUTOINCREMENT, Data TEXT, Mes INTEGER, Ano INTEGER,
    Categoria TEXT, Sub_Categoria TEXT, Transacao TEXT, Descricao TEXT, Valor REAL)`);
  db.run(`CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT UNIQUE NOT NULL)`);
  db.run(`CREATE TABLE IF NOT EXISTS subcategorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL,
    categoria_id INTEGER NOT NULL REFERENCES categorias(id), UNIQUE(nome, categoria_id))`);
  db.run(`CREATE TABLE IF NOT EXISTS transacoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT UNIQUE NOT NULL)`);
}

/** Igual ao desktop: se os cadastros estão vazios, monta a partir dos lançamentos. */
function migrarCadastros() {
  if (escalar("SELECT COUNT(*) FROM categorias") > 0) return;
  const r = new Resolvedor();
  for (const { Categoria, Sub_Categoria } of consulta(
    "SELECT DISTINCT Categoria, Sub_Categoria FROM registros WHERE Ano != 1900 AND Categoria != ''")) {
    const [, cid] = r.categoria(Categoria || "");
    r.subcategoria(Sub_Categoria || "", cid);
  }
  for (const { Transacao } of consulta(
    "SELECT DISTINCT Transacao FROM registros WHERE Ano != 1900 AND Transacao != ''")) {
    r.transacao(Transacao || "");
  }
}

// ── consultas ─────────────────────────────────────────────────────────
function consulta(sql, params = []) {
  const st = db.prepare(sql);
  st.bind(params);
  const out = [];
  while (st.step()) out.push(st.getAsObject());
  st.free();
  return out;
}
function escalar(sql, params = []) {
  const st = db.prepare(sql);
  st.bind(params);
  const v = st.step() ? st.get()[0] : null;
  st.free();
  return v;
}

/** Lançamentos (sem o registro "fantasma" de Ano 1900 que o desktop cria). */
export function registros() {
  if (!cache) {
    cache = consulta(
      "SELECT id, Data, Mes, Ano, Categoria, Sub_Categoria, Transacao, Descricao, Valor " +
      "FROM registros WHERE Ano IS NULL OR Ano != 1900");
    for (const r of cache) {
      r.Valor = Number(r.Valor) || 0;
      // dia como número (aaaammdd) e data/hora em ms — para filtros de período e médias
      const p = parseData(r.Data);
      r._dia = p ? p.a * 10000 + p.m * 100 + p.d : null;
      r._ts = p ? Date.UTC(p.a, p.m - 1, p.d, p.h, p.mi, p.s) : null;
    }
  }
  return cache;
}

export function categorias() {
  return consulta("SELECT nome FROM categorias ORDER BY nome COLLATE NOCASE").map((r) => r.nome);
}
export function subcategorias(categoria) {
  return consulta(
    "SELECT s.nome FROM subcategorias s JOIN categorias c ON c.id = s.categoria_id " +
    "WHERE c.nome = ? ORDER BY s.nome COLLATE NOCASE", [categoria]).map((r) => r.nome);
}
/** Todas as sub-categorias do cadastro, com a categoria de cada uma: [{ cat, sub }]. */
export function todasSubcategorias() {
  return consulta(
    "SELECT c.nome AS cat, s.nome AS sub FROM subcategorias s JOIN categorias c ON c.id = s.categoria_id " +
    "ORDER BY c.nome COLLATE NOCASE, s.nome COLLATE NOCASE");
}
export function transacoes() {
  return consulta("SELECT nome FROM transacoes ORDER BY nome COLLATE NOCASE").map((r) => r.nome);
}
export function ultimoLancamento() {
  return consulta(
    "SELECT Categoria, Sub_Categoria, Transacao FROM registros WHERE Ano != 1900 " +
    "ORDER BY id DESC LIMIT 1")[0] || null;
}

// ── cadastros: reaproveita a grafia já cadastrada (como o desktop) ─────
class Resolvedor {
  constructor() {
    this.cat = new Map(); this.sub = new Map(); this.tran = new Map();
    for (const { id, nome } of consulta("SELECT id, nome FROM categorias"))
      this.cat.set(nome.toLocaleLowerCase("pt-BR"), [id, nome]);
    for (const { nome, categoria_id } of consulta("SELECT nome, categoria_id FROM subcategorias"))
      this.sub.set(`${categoria_id}|${nome.toLocaleLowerCase("pt-BR")}`, nome);
    for (const { nome } of consulta("SELECT nome FROM transacoes"))
      this.tran.set(nome.toLocaleLowerCase("pt-BR"), nome);
  }
  categoria(nome) {
    nome = String(nome).trim();
    if (!nome) return ["", null];
    const k = nome.toLocaleLowerCase("pt-BR");
    if (this.cat.has(k)) { const [id, canon] = this.cat.get(k); return [canon, id]; }
    db.run("INSERT INTO categorias (nome) VALUES (?)", [nome]);
    const id = escalar("SELECT last_insert_rowid()");
    this.cat.set(k, [id, nome]);
    return [nome, id];
  }
  subcategoria(nome, cid) {
    nome = String(nome).trim();
    if (!nome || cid == null) return nome;
    const k = `${cid}|${nome.toLocaleLowerCase("pt-BR")}`;
    if (this.sub.has(k)) return this.sub.get(k);
    db.run("INSERT INTO subcategorias (nome, categoria_id) VALUES (?, ?)", [nome, cid]);
    this.sub.set(k, nome);
    return nome;
  }
  transacao(nome) {
    nome = String(nome).trim();
    if (!nome) return "";
    const k = nome.toLocaleLowerCase("pt-BR");
    if (this.tran.has(k)) return this.tran.get(k);
    db.run("INSERT INTO transacoes (nome) VALUES (?)", [nome]);
    this.tran.set(k, nome);
    return nome;
  }
}

function prepararRegistro(reg, resolvedor) {
  const p = parseData(reg.Data);
  const [cat, cid] = resolvedor.categoria(reg.Categoria || "");
  return [
    reg.Data || "", p ? p.m : null, p ? p.a : null,
    cat, resolvedor.subcategoria(reg.Sub_Categoria || "", cid),
    resolvedor.transacao(reg.Transacao || ""), reg.Descricao || "", Number(reg.Valor) || 0,
  ];
}

// ── alterações ────────────────────────────────────────────────────────
export function inserir(reg, id = null) {
  const vals = prepararRegistro(reg, new Resolvedor());
  if (id != null) {
    db.run("INSERT INTO registros (id,Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor) " +
      "VALUES (?,?,?,?,?,?,?,?,?)", [id, ...vals]);
  } else {
    db.run("INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor) " +
      "VALUES (?,?,?,?,?,?,?,?)", vals);
    id = escalar("SELECT last_insert_rowid()");
  }
  mudou();
  return id;
}

export function atualizar(id, reg) {
  const vals = prepararRegistro(reg, new Resolvedor());
  db.run("UPDATE registros SET Data=?,Mes=?,Ano=?,Categoria=?,Sub_Categoria=?,Transacao=?," +
    "Descricao=?,Valor=? WHERE id=?", [...vals, id]);
  mudou();
}

export function excluir(id) {
  db.run("DELETE FROM registros WHERE id=?", [id]);
  mudou();
}

function emTransacao(fn) {
  db.run("BEGIN");
  try {
    fn();
    db.run("COMMIT");
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
}

const copia = (r) => ({
  id: r.id, Data: r.Data, Mes: r.Mes, Ano: r.Ano, Categoria: r.Categoria, Sub_Categoria: r.Sub_Categoria,
  Transacao: r.Transacao, Descricao: r.Descricao, Valor: r.Valor,
});
// valores exatamente como estavam (para o "Desfazer" não mudar nem a grafia)
const crus = (x) => [x.Data, x.Mes, x.Ano, x.Categoria, x.Sub_Categoria, x.Transacao, x.Descricao, x.Valor];

/** Exclui vários lançamentos; devolve cópias deles (para o "Desfazer"). */
export function excluirVarios(ids) {
  const alvo = new Set(ids);
  const antes = registros().filter((r) => alvo.has(r.id)).map(copia);
  emTransacao(() => { for (const id of alvo) db.run("DELETE FROM registros WHERE id=?", [id]); });
  mudou();
  return antes;
}

/** Recoloca lançamentos excluídos, idênticos e com os mesmos ids. */
export function reinserirVarios(regs) {
  emTransacao(() => {
    for (const x of regs) {
      db.run("INSERT OR REPLACE INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor,id) " +
        "VALUES (?,?,?,?,?,?,?,?,?)", [...crus(x), x.id]);
    }
  });
  mudou();
}

/** Desfaz uma edição: cada lançamento volta a ser exatamente o que era. */
export function restaurarVarios(regs) {
  emTransacao(() => {
    for (const x of regs) {
      db.run("UPDATE registros SET Data=?,Mes=?,Ano=?,Categoria=?,Sub_Categoria=?,Transacao=?," +
        "Descricao=?,Valor=? WHERE id=?", [...crus(x), x.id]);
    }
  });
  mudou();
}

/**
 * Desfaz um passo de uma vez só (js/desfazer.js): apaga os incluídos, recoloca
 * os excluídos (id null = um id novo) e restaura os alterados.
 */
export function desfazerPasso({ apagar = [], recolocar = [], restaurar = [] }) {
  emTransacao(() => {
    for (const id of apagar) db.run("DELETE FROM registros WHERE id=?", [id]);
    for (const x of recolocar) {
      db.run("INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor,id) " +
        "VALUES (?,?,?,?,?,?,?,?,?)", [...crus(x), x.id]);
    }
    for (const x of restaurar) {
      db.run("UPDATE registros SET Data=?,Mes=?,Ano=?,Categoria=?,Sub_Categoria=?,Transacao=?," +
        "Descricao=?,Valor=? WHERE id=?", [...crus(x), x.id]);
    }
  });
  mudou();
}

/**
 * Edição em lote (o "Aplicar a Selecionados" do desktop): `mudar(reg)` devolve
 * o lançamento com os campos novos; os campos não alterados ficam intactos.
 * Devolve cópias de como estavam antes.
 */
export function atualizarVarios(ids, mudar) {
  const alvo = new Set(ids);
  const antes = registros().filter((r) => alvo.has(r.id)).map(copia);
  const r = new Resolvedor();
  const igual = (a, b) => (a || "") === (b || "");
  emTransacao(() => {
    for (const velho of antes) {
      const novo = mudar({ ...velho });
      const mudouCat = !igual(novo.Categoria, velho.Categoria);
      const mudouSub = mudouCat || !igual(novo.Sub_Categoria, velho.Sub_Categoria);
      let cat = novo.Categoria || "", sub = novo.Sub_Categoria || "", tran = novo.Transacao || "";
      if (mudouSub) {
        const [canon, cid] = r.categoria(cat);
        if (mudouCat) cat = canon;
        sub = r.subcategoria(sub, cid);
      }
      if (!igual(novo.Transacao, velho.Transacao)) tran = r.transacao(tran);
      let { Mes: mes, Ano: ano } = velho;
      if (novo.Data !== velho.Data) { const p = parseData(novo.Data); mes = p ? p.m : null; ano = p ? p.a : null; }
      db.run("UPDATE registros SET Data=?,Mes=?,Ano=?,Categoria=?,Sub_Categoria=?,Transacao=?," +
        "Descricao=?,Valor=? WHERE id=?",
        [novo.Data, mes, ano, cat, sub, tran, novo.Descricao || "", Number(novo.Valor) || 0, velho.id]);
    }
  });
  mudou();
  return antes;
}

/** Cadastra um item novo (Categoria/Sub-Categoria/Transação) e devolve a grafia final. */
export function cadastrar(tipo, nome, categoria = "") {
  const r = new Resolvedor();
  let final;
  if (tipo === "categoria") [final] = r.categoria(nome);
  else if (tipo === "transacao") final = r.transacao(nome);
  else { const [, cid] = r.categoria(categoria); final = r.subcategoria(nome, cid); }
  mudou();
  return final;
}

// ── aba Categorias (mesmas regras do desktop) ────────────────────────────
const TABELA = { categoria: "categorias", subcategoria: "subcategorias", transacao: "transacoes" };
const NOME_TIPO = { categoria: "uma categoria", subcategoria: "uma sub-categoria", transacao: "uma transação" };
const minusc = (s) => String(s).trim().toLocaleLowerCase("pt-BR");

/** Cadastros com a quantidade de lançamentos que usam cada um. */
export function cadastros() {
  const uso = (sql) => new Map(consulta(sql).map((r) => [r.k, r.q]));
  const usoCat = uso("SELECT Categoria AS k, COUNT(*) AS q FROM registros GROUP BY Categoria");
  const usoSub = uso("SELECT Categoria || char(31) || Sub_Categoria AS k, COUNT(*) AS q FROM registros GROUP BY Categoria, Sub_Categoria");
  const usoTran = uso("SELECT Transacao AS k, COUNT(*) AS q FROM registros GROUP BY Transacao");
  const cats = consulta("SELECT id, nome FROM categorias ORDER BY nome COLLATE NOCASE")
    .map((c) => ({ ...c, uso: usoCat.get(c.nome) || 0, subs: [] }));
  const porId = new Map(cats.map((c) => [c.id, c]));
  for (const sc of consulta("SELECT id, nome, categoria_id FROM subcategorias ORDER BY nome COLLATE NOCASE")) {
    const c = porId.get(sc.categoria_id);
    if (c) c.subs.push({ id: sc.id, nome: sc.nome, uso: usoSub.get(c.nome + "\u001f" + sc.nome) || 0 });
  }
  const trans = consulta("SELECT id, nome FROM transacoes ORDER BY nome COLLATE NOCASE")
    .map((t) => ({ ...t, uso: usoTran.get(t.nome) || 0 }));
  return { cats, trans };
}

/** Já existe outro item com esse nome (sem diferenciar maiúsculas)? */
function nomeEmUso(tipo, nome, categoriaId, exceto = null) {
  const linhas = tipo === "subcategoria"
    ? consulta("SELECT id, nome FROM subcategorias WHERE categoria_id = ?", [categoriaId])
    : consulta(`SELECT id, nome FROM ${TABELA[tipo]}`);
  return linhas.some((r) => r.id !== exceto && minusc(r.nome) === minusc(nome));
}
function erroDuplicado(tipo) {
  return new Error(`Já existe ${NOME_TIPO[tipo]} com esse nome` +
    (tipo === "subcategoria" ? " nesta categoria." : "."));
}

export function cadastroNovo(tipo, nome, categoriaId = null) {
  nome = String(nome || "").trim();
  if (!nome) return;
  if (nomeEmUso(tipo, nome, categoriaId)) throw erroDuplicado(tipo);
  if (tipo === "subcategoria") db.run("INSERT INTO subcategorias (nome, categoria_id) VALUES (?, ?)", [nome, categoriaId]);
  else db.run(`INSERT INTO ${TABELA[tipo]} (nome) VALUES (?)`, [nome]);
  mudou();
}

/** Renomeia e corrige os lançamentos que usam o nome antigo (igual ao desktop). */
export function cadastroRenomear(tipo, id, novo) {
  novo = String(novo || "").trim();
  if (!novo) return 0;
  const atual = consulta(`SELECT * FROM ${TABELA[tipo]} WHERE id = ?`, [id])[0];
  if (!atual || atual.nome === novo) return 0;
  if (nomeEmUso(tipo, novo, atual.categoria_id, id)) throw erroDuplicado(tipo);
  db.run("BEGIN");
  try {
    db.run(`UPDATE ${TABELA[tipo]} SET nome = ? WHERE id = ?`, [novo, id]);
    if (tipo === "categoria") {
      db.run("UPDATE registros SET Categoria = ? WHERE Categoria = ?", [novo, atual.nome]);
    } else if (tipo === "transacao") {
      db.run("UPDATE registros SET Transacao = ? WHERE Transacao = ?", [novo, atual.nome]);
    } else {
      const cat = escalar("SELECT nome FROM categorias WHERE id = ?", [atual.categoria_id]);
      db.run("UPDATE registros SET Sub_Categoria = ? WHERE Sub_Categoria = ? AND Categoria = ?", [novo, atual.nome, cat]);
    }
    const n = db.getRowsModified();
    db.run("COMMIT");
    mudou();
    return n;
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
}

/** Exclui só se nenhum lançamento usa o item (e, na categoria, sem sub-categorias). */
export function cadastroExcluir(tipo, id) {
  const atual = consulta(`SELECT * FROM ${TABELA[tipo]} WHERE id = ?`, [id])[0];
  if (!atual) return;
  let nUso;
  if (tipo === "categoria") {
    nUso = escalar("SELECT COUNT(*) FROM registros WHERE Categoria = ?", [atual.nome]);
    if (nUso) throw new Error(`Não é possível excluir: ${nUso} lançamento(s) usam esta categoria.`);
    const nSub = escalar("SELECT COUNT(*) FROM subcategorias WHERE categoria_id = ?", [id]);
    if (nSub) throw new Error(`Não é possível excluir: existem ${nSub} sub-categoria(s) nesta categoria. Exclua-as primeiro.`);
  } else if (tipo === "transacao") {
    nUso = escalar("SELECT COUNT(*) FROM registros WHERE Transacao = ?", [atual.nome]);
    if (nUso) throw new Error(`Não é possível excluir: ${nUso} lançamento(s) usam esta transação.`);
  } else {
    const cat = escalar("SELECT nome FROM categorias WHERE id = ?", [atual.categoria_id]);
    nUso = escalar("SELECT COUNT(*) FROM registros WHERE Sub_Categoria = ? AND Categoria = ?", [atual.nome, cat]);
    if (nUso) throw new Error(`Não é possível excluir: ${nUso} lançamento(s) usam esta sub-categoria.`);
  }
  db.run(`DELETE FROM ${TABELA[tipo]} WHERE id = ?`, [id]);
  mudou();
}

/**
 * Importa linhas de planilha (objetos com os nomes das colunas do arquivo).
 * Reconhece as colunas como o desktop: Data, Categoria, Sub_Categoria,
 * Transação, Descrição, Valor (maiúsculas e pequenas variações não importam).
 */
export function importarLinhas(linhas, modo) {
  if (!linhas.length) return 0;
  const colunas = Object.keys(linhas[0]);
  const mapa = new Map(colunas.map((c) => [c.toLowerCase().trim(), c]));
  const achar = (...nomes) => {
    for (const n of nomes) if (mapa.has(n)) return mapa.get(n);
    for (const [k, v] of mapa) if (k.startsWith(nomes[0])) return v;
    return null;
  };
  const cData = achar("data e hora", "data");
  const cCat = achar("categoria");
  const cSub = achar("sub_categoria", "sub-categoria", "subcategoria");
  const cTran = achar("transação", "transacao");
  const cDesc = achar("descrição", "descricao");
  const cVal = achar("valor");

  db.run("BEGIN");
  try {
    if (modo === "substituir") {
      // recomeça do zero: os lançamentos e também as Categorias, Sub-Categorias e
      // Transações cadastradas saem da planilha, com a grafia dela (senão uma grafia
      // antiga, como "ALIMENTAÇÃO", voltaria no lugar da corrigida) — igual ao computador
      for (const t of ["registros", "subcategorias", "categorias", "transacoes"]) db.run(`DELETE FROM ${t}`);
    }
    const r = new Resolvedor();
    const txt = (l, c) => (c && l[c] != null ? String(l[c]).trim() : "");
    for (const l of linhas) {
      let valor = 0;
      if (cVal && l[cVal] != null && l[cVal] !== "") {
        try { valor = typeof l[cVal] === "number" ? l[cVal] : parseValor(l[cVal]); }
        catch (_) { valor = 0; }
      }
      const reg = {
        Data: cData ? normalizarData(l[cData]) : "",
        Categoria: txt(l, cCat), Sub_Categoria: txt(l, cSub), Transacao: txt(l, cTran),
        Descricao: txt(l, cDesc), Valor: valor,
      };
      db.run("INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor) " +
        "VALUES (?,?,?,?,?,?,?,?)", prepararRegistro(reg, r));
    }
    db.run("COMMIT");
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
  mudou();
  return linhas.length;
}

// ── arquivo inteiro (levar/trazer do computador) ──────────────────────
/**
 * Substitui a base deste aparelho por um dados.db (da versão desktop ou daqui).
 * `origem` vai para quem acompanha as mudanças ("nuvem" = veio da sincronização).
 */
export function abrirArquivo(bytes, origem = "arquivo") {
  let novo;
  try {
    novo = new SQL.Database(new Uint8Array(bytes));
    const ok = novo.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='registros'");
    if (!ok.length) throw new Error("sem tabela");
  } catch (_) {
    if (novo) novo.close();
    throw new Error("Este arquivo não é um banco do Fluxo de Caixa (dados.db).");
  }
  db.close();
  db = novo;
  criarEsquema();
  migrarCadastros();
  mudou(true, origem);
}

/** O sql.js já carregado (para abrir outras cópias do arquivo, como na sincronização). */
export const motor = () => SQL;

export function exportarBytes() {
  return db.export();
}

/** O dados.db para guardar fora do app (cópia, backup): embaralhado se a base é protegida. */
export function exportarArquivo() {
  return cripto.selar(db.export());
}

/** Uma cópia antiga (bytes), embaralhada com a proteção em uso. */
export const selarCopia = (bytes) => cripto.selar(bytes);

export async function apagarTudo() {
  db.close();
  db = new SQL.Database();
  criarEsquema();
  await idbApagar();
  await cripto.esquecer();
  await cripto.mudancaEnviada(cripto.mudancaAEnviar());   // nada mais a enviar daqui
  mudou(true, "apagar");
}

export function resumo() {
  const regs = registros();
  let min = null, max = null;
  for (const r of regs) {
    const p = parseData(r.Data);
    if (!p) continue;
    const k = p.a * 10000 + p.m * 100 + p.d;
    if (min == null || k < min[0]) min = [k, r.Data];
    if (max == null || k > max[0]) max = [k, r.Data];
  }
  return { total: regs.length, de: min && min[1].slice(0, 10), ate: max && max[1].slice(0, 10) };
}

// ── gravação automática ───────────────────────────────────────────────
// origem: undefined = alteração feita aqui; "arquivo" = abriu um dados.db;
// "nuvem" = chegou pela sincronização; "apagar" = apagou os dados do aparelho
function mudou(imediato = false, origem = undefined) {
  cache = null;
  clearTimeout(timerSalvar);
  if (imediato) salvarAgora();
  else timerSalvar = setTimeout(salvarAgora, 300);
  for (const fn of ouvintes) fn(origem);
}

export async function salvarAgora() {
  clearTimeout(timerSalvar);
  timerSalvar = null;
  await idbGravar(await cripto.selar(db.export()));
}

export function haAlteracaoPendente() {
  return timerSalvar != null;
}

export function aoMudar(fn) {
  ouvintes.add(fn);
}

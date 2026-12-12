// Banco de dados: o MESMO formato do dados.db da versão desktop (SQLite),
// rodando no navegador (sql.js) e guardado no próprio aparelho (IndexedDB).

import { parseData, normalizarData, parseValor } from "./util.js";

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

// ── início ────────────────────────────────────────────────────────────
export async function iniciar() {
  // eslint-disable-next-line no-undef
  SQL = await initSqlJs({ locateFile: (f) => `vendor/${f}` });
  const bytes = await idbLer();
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
    for (const r of cache) r.Valor = Number(r.Valor) || 0;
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
    if (modo === "substituir") db.run("DELETE FROM registros");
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
/** Substitui a base deste aparelho por um dados.db (da versão desktop ou daqui). */
export function abrirArquivo(bytes) {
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
  mudou(true);
}

export function exportarBytes() {
  return db.export();
}

export async function apagarTudo() {
  db.close();
  db = new SQL.Database();
  criarEsquema();
  await idbApagar();
  mudou(true);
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
function mudou(imediato = false) {
  cache = null;
  clearTimeout(timerSalvar);
  if (imediato) salvarAgora();
  else timerSalvar = setTimeout(salvarAgora, 300);
  for (const fn of ouvintes) fn();
}

export async function salvarAgora() {
  clearTimeout(timerSalvar);
  timerSalvar = null;
  await idbGravar(db.export());
}

export function haAlteracaoPendente() {
  return timerSalvar != null;
}

export function aoMudar(fn) {
  ouvintes.add(fn);
}

// Sincronização: junta as alterações feitas neste aparelho com as que
// chegaram do outro lado (o programa do computador, outro celular…).
//
//   base   = a última versão que os dois lados tinham em comum;
//   local  = a base + o que foi feito aqui e ainda não foi enviado;
//   remoto = a versão que está agora na nuvem.
//
// O resultado é o remoto com as alterações daqui aplicadas por cima. Os ids
// valem nos três arquivos: o local e o remoto saíram da mesma base e o
// SQLite nunca reaproveita um id (AUTOINCREMENT). Quando os dois lados
// mudaram o mesmo campo do mesmo lançamento, fica o que foi feito aqui; um
// lançamento excluído de um lado é excluído do outro.
//
// Sem nada de tela: dá para testar fora do navegador.

const CAMPOS = ["Data", "Mes", "Ano", "Categoria", "Sub_Categoria", "Transacao", "Descricao", "Valor"];
const SEL = `SELECT id, ${CAMPOS.join(", ")} FROM registros`;
const INS = `INSERT INTO registros (${CAMPOS.join(", ")}) VALUES (${CAMPOS.map(() => "?").join(", ")})`;

// o mesmo esquema do programa do computador (e de db.js)
const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS registros (
    id INTEGER PRIMARY KEY AUTOINCREMENT, Data TEXT, Mes INTEGER, Ano INTEGER,
    Categoria TEXT, Sub_Categoria TEXT, Transacao TEXT, Descricao TEXT, Valor REAL)`,
  `CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT UNIQUE NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS subcategorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL,
    categoria_id INTEGER NOT NULL REFERENCES categorias(id), UNIQUE(nome, categoria_id))`,
  `CREATE TABLE IF NOT EXISTS transacoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT UNIQUE NOT NULL)`,
];

const txt = (v) => (v == null ? "" : String(v));
const mesmo = (a, b) => txt(a) === txt(b);
const min = (s) => txt(s).trim().toLocaleLowerCase("pt-BR");
const fantasma = (r) => Number(r.Ano) === 1900;    // registro "vazio" que o desktop cria

function abrir(SQL, bytes) {
  const d = new SQL.Database(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  for (const s of ESQUEMA) d.run(s);
  return d;
}
function linhas(d, sql, params = []) {
  const st = d.prepare(sql);
  st.bind(params);
  const out = [];
  while (st.step()) out.push(st.getAsObject());
  st.free();
  return out;
}
function escalar(d, sql, params = []) {
  const st = d.prepare(sql);
  st.bind(params);
  const v = st.step() ? st.get()[0] : null;
  st.free();
  return v;
}
const novoId = (d) => escalar(d, "SELECT last_insert_rowid()");

/** Os bytes são de um banco do Fluxo de Caixa (SQLite com a tabela registros)? */
export function ehBancoFluxo(SQL, bytes) {
  const b = new Uint8Array(bytes);
  if (new TextDecoder("latin1").decode(b.subarray(0, 16)) !== "SQLite format 3\0") return false;
  let d;
  try {
    d = new SQL.Database(b);
    return !!escalar(d, "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='registros'");
  } catch (_) {
    return false;
  } finally {
    if (d) d.close();
  }
}

/** Mesmo conteúdo, byte a byte? */
export function iguais(a, b) {
  if (!a || !b) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** Cadastros do arquivo, sem diferenciar maiúsculas (como o desktop): acha ou cria. */
class Cadastros {
  constructor(d) {
    this.d = d;
    this.cat = new Map(linhas(d, "SELECT id, nome FROM categorias").map((x) => [min(x.nome), x]));
    this.sub = new Map(linhas(d, "SELECT nome, categoria_id FROM subcategorias")
      .map((x) => [`${x.categoria_id}|${min(x.nome)}`, x.nome]));
    this.tran = new Map(linhas(d, "SELECT nome FROM transacoes").map((x) => [min(x.nome), x.nome]));
  }
  categoria(nome) {
    nome = txt(nome).trim();
    if (!nome) return ["", null];
    const k = min(nome);
    if (!this.cat.has(k)) {
      this.d.run("INSERT INTO categorias (nome) VALUES (?)", [nome]);
      this.cat.set(k, { id: novoId(this.d), nome });
    }
    const x = this.cat.get(k);
    return [x.nome, x.id];
  }
  subcategoria(nome, cid) {
    nome = txt(nome).trim();
    if (!nome || cid == null) return nome;
    const k = `${cid}|${min(nome)}`;
    if (!this.sub.has(k)) {
      this.d.run("INSERT INTO subcategorias (nome, categoria_id) VALUES (?, ?)", [nome, cid]);
      this.sub.set(k, nome);
    }
    return this.sub.get(k);
  }
  transacao(nome) {
    nome = txt(nome).trim();
    if (!nome) return "";
    const k = min(nome);
    if (!this.tran.has(k)) {
      this.d.run("INSERT INTO transacoes (nome) VALUES (?)", [nome]);
      this.tran.set(k, nome);
    }
    return this.tran.get(k);
  }
}

// ── junção de três vias ─────────────────────────────────────────────────
/**
 * Aplica sobre o `remoto` o que mudou de `base` para `local`.
 * Devolve { bytes, novos, alterados, excluidos, conflitos }.
 */
export function juntar(SQL, baseBytes, localBytes, remotoBytes) {
  const B = abrir(SQL, baseBytes), L = abrir(SQL, localBytes), R = abrir(SQL, remotoBytes);
  const st = { novos: 0, alterados: 0, excluidos: 0, conflitos: 0 };
  try {
    R.run("BEGIN");
    cadastrosNovosERenomeados(B, L, R, st);
    const tocados = registros(B, L, R, st);
    cadastrosExcluidos(B, L, R);
    // garante no cadastro as categorias/sub/transações dos lançamentos que vieram daqui
    const cad = new Cadastros(R);
    for (const r of tocados) {
      if (fantasma(r)) continue;
      const [, cid] = cad.categoria(r.Categoria);
      cad.subcategoria(r.Sub_Categoria, cid);
      cad.transacao(r.Transacao);
    }
    R.run("COMMIT");
    return { bytes: R.export(), ...st };
  } finally {
    B.close(); L.close(); R.close();
  }
}

const porId = (d, sql) => new Map(linhas(d, sql).map((x) => [x.id, x]));

/** Outro item (que não `exceto`) já usa esse nome? */
function nomeOcupado(R, tabela, nome, exceto, cid = null) {
  const rows = tabela === "subcategorias"
    ? linhas(R, "SELECT id, nome FROM subcategorias WHERE categoria_id = ?", [cid])
    : linhas(R, `SELECT id, nome FROM ${tabela}`);
  return rows.some((x) => x.id !== exceto && min(x.nome) === min(nome));
}
function acharPorNome(R, tabela, nome, cid = null) {
  const rows = tabela === "subcategorias"
    ? linhas(R, "SELECT id, nome FROM subcategorias WHERE categoria_id = ?", [cid])
    : linhas(R, `SELECT id, nome FROM ${tabela}`);
  const x = rows.find((y) => min(y.nome) === min(nome));
  return x ? x.id : null;
}

/** Categorias, sub-categorias e transações criadas ou renomeadas aqui. */
function cadastrosNovosERenomeados(B, L, R, st) {
  const coluna = { categorias: "Categoria", transacoes: "Transacao" };
  const idCat = new Map();     // id da categoria aqui → id no remoto
  for (const tabela of ["categorias", "transacoes"]) {
    const b = porId(B, `SELECT id, nome FROM ${tabela}`);
    const l = porId(L, `SELECT id, nome FROM ${tabela}`);
    const r = porId(R, `SELECT id, nome FROM ${tabela}`);
    for (const [id, { nome }] of l) {
      const antes = b.get(id);
      let rid;
      if (!antes) {                                       // criado aqui
        rid = acharPorNome(R, tabela, nome);
        if (rid == null) {
          R.run(`INSERT INTO ${tabela} (nome) VALUES (?)`, [nome]);
          rid = novoId(R);
        }
      } else {
        const atual = r.get(id);
        rid = atual ? id : acharPorNome(R, tabela, nome);   // sumiu do outro lado?
        if (antes.nome !== nome) {                          // renomeado aqui
          if (atual && atual.nome === antes.nome && !nomeOcupado(R, tabela, nome, id)) {
            R.run(`UPDATE ${tabela} SET nome = ? WHERE id = ?`, [nome, id]);
            // como o desktop: os lançamentos com o nome antigo passam a usar o novo
            R.run(`UPDATE registros SET ${coluna[tabela]} = ? WHERE ${coluna[tabela]} = ?`, [nome, antes.nome]);
          } else if (!atual || atual.nome !== nome) {
            st.conflitos++;
          }
        }
      }
      if (tabela === "categorias") idCat.set(id, rid);
    }
  }

  const b = porId(B, "SELECT id, nome, categoria_id FROM subcategorias");
  const l = porId(L, "SELECT id, nome, categoria_id FROM subcategorias");
  const r = porId(R, "SELECT id, nome, categoria_id FROM subcategorias");
  for (const [id, s] of l) {
    const cid = idCat.get(s.categoria_id);
    const antes = b.get(id);
    if (!antes) {                                         // criada aqui
      if (cid != null && acharPorNome(R, "subcategorias", s.nome, cid) == null) {
        R.run("INSERT INTO subcategorias (nome, categoria_id) VALUES (?, ?)", [s.nome, cid]);
      }
    } else if (antes.nome !== s.nome) {                   // renomeada aqui
      const atual = r.get(id);
      if (atual && atual.nome === antes.nome && atual.categoria_id === cid &&
          !nomeOcupado(R, "subcategorias", s.nome, id, cid)) {
        const cat = escalar(R, "SELECT nome FROM categorias WHERE id = ?", [cid]);
        R.run("UPDATE subcategorias SET nome = ? WHERE id = ?", [s.nome, id]);
        R.run("UPDATE registros SET Sub_Categoria = ? WHERE Sub_Categoria = ? AND Categoria = ?",
          [s.nome, antes.nome, cat]);
      } else if (!atual || atual.nome !== s.nome) {
        st.conflitos++;
      }
    }
  }
  return idCat;
}

/** Itens excluídos aqui: só saem do remoto se lá também não estiverem em uso. */
function cadastrosExcluidos(B, L, R) {
  const subB = porId(B, "SELECT id, nome, categoria_id FROM subcategorias");
  const subL = porId(L, "SELECT id FROM subcategorias");
  const subR = porId(R, "SELECT id, nome, categoria_id FROM subcategorias");
  for (const [id, s] of subB) {
    const atual = subR.get(id);
    if (subL.has(id) || !atual || atual.nome !== s.nome) continue;
    const cat = escalar(R, "SELECT nome FROM categorias WHERE id = ?", [atual.categoria_id]);
    if (escalar(R, "SELECT COUNT(*) FROM registros WHERE Sub_Categoria = ? AND Categoria = ?", [s.nome, cat])) continue;
    R.run("DELETE FROM subcategorias WHERE id = ?", [id]);
  }
  for (const [tabela, coluna] of [["categorias", "Categoria"], ["transacoes", "Transacao"]]) {
    const b = porId(B, `SELECT id, nome FROM ${tabela}`);
    const l = porId(L, `SELECT id FROM ${tabela}`);
    const r = porId(R, `SELECT id, nome FROM ${tabela}`);
    for (const [id, { nome }] of b) {
      const atual = r.get(id);
      if (l.has(id) || !atual || atual.nome !== nome) continue;
      if (escalar(R, `SELECT COUNT(*) FROM registros WHERE ${coluna} = ?`, [nome])) continue;
      if (tabela === "categorias" && escalar(R, "SELECT COUNT(*) FROM subcategorias WHERE categoria_id = ?", [id])) continue;
      R.run(`DELETE FROM ${tabela} WHERE id = ?`, [id]);
    }
  }
}

/** Lançamentos novos, alterados e excluídos aqui. Devolve os que foram gravados no remoto. */
function registros(B, L, R, st) {
  const b = porId(B, SEL), l = porId(L, SEL), r = porId(R, SEL);
  const tocados = [];
  for (const [id, x] of l) {
    const antes = b.get(id);
    if (!antes) {                                     // novo aqui: ganha um id novo lá
      R.run(INS, CAMPOS.map((c) => x[c]));
      tocados.push(x);
      st.novos++;
      continue;
    }
    const mudou = CAMPOS.filter((c) => !mesmo(x[c], antes[c]));
    if (!mudou.length) continue;
    const atual = r.get(id);
    if (!atual) { st.conflitos++; continue; }         // excluído do outro lado: a exclusão vale
    if (mudou.some((c) => !mesmo(atual[c], antes[c]) && !mesmo(atual[c], x[c]))) st.conflitos++;
    R.run(`UPDATE registros SET ${mudou.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
      [...mudou.map((c) => x[c]), id]);
    tocados.push({ ...atual, ...Object.fromEntries(mudou.map((c) => [c, x[c]])) });
    st.alterados++;
  }
  for (const id of b.keys()) {
    if (l.has(id) || !r.has(id)) continue;
    R.run("DELETE FROM registros WHERE id = ?", [id]);
    st.excluidos++;
  }
  return tocados;
}

// ── primeira conexão: as duas bases não têm passado em comum ─────────────
const chave = (r) => [
  txt(r.Data).trim(), min(r.Categoria), min(r.Sub_Categoria), min(r.Transacao),
  txt(r.Descricao).trim(), Math.round((Number(r.Valor) || 0) * 100),
].join("\u001f");

/**
 * Acrescenta ao `remoto` os lançamentos do `local` que ainda não estão lá
 * (mesma data, categoria, sub, transação, descrição e valor contam como o
 * mesmo lançamento; repetidos contam quantas vezes aparecem). Os cadastros
 * que só existem aqui também vão. Devolve { bytes, novos }.
 */
export function acrescentarFaltantes(SQL, remotoBytes, localBytes) {
  const R = abrir(SQL, remotoBytes), L = abrir(SQL, localBytes);
  try {
    const conta = new Map();
    for (const r of linhas(R, SEL)) {
      if (fantasma(r)) continue;
      const k = chave(r);
      conta.set(k, (conta.get(k) || 0) + 1);
    }
    R.run("BEGIN");
    const cad = new Cadastros(R);
    let novos = 0;
    for (const r of linhas(L, `${SEL} ORDER BY id`)) {
      if (fantasma(r)) continue;
      const k = chave(r), n = conta.get(k) || 0;
      if (n) { conta.set(k, n - 1); continue; }
      const [cat, cid] = cad.categoria(r.Categoria);
      R.run(INS, [r.Data, r.Mes, r.Ano, cat, cad.subcategoria(r.Sub_Categoria, cid),
        cad.transacao(r.Transacao), r.Descricao, r.Valor]);
      novos++;
    }
    for (const { nome } of linhas(L, "SELECT nome FROM categorias")) cad.categoria(nome);
    for (const { nome, cat } of linhas(L,
      "SELECT s.nome, c.nome AS cat FROM subcategorias s JOIN categorias c ON c.id = s.categoria_id")) {
      cad.subcategoria(nome, cad.categoria(cat)[1]);
    }
    for (const { nome } of linhas(L, "SELECT nome FROM transacoes")) cad.transacao(nome);
    R.run("COMMIT");
    return { bytes: R.export(), novos };
  } finally {
    R.close(); L.close();
  }
}

/** Quantos lançamentos o arquivo tem (sem o registro "fantasma"). */
export function contarLancamentos(SQL, bytes) {
  const d = abrir(SQL, bytes);
  try {
    return escalar(d, "SELECT COUNT(*) FROM registros WHERE Ano IS NULL OR Ano != 1900");
  } finally {
    d.close();
  }
}

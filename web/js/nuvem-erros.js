// Erros comuns às nuvens (Google Drive, OneDrive). A sincronização reage a
// cada tipo de um jeito: pedir login, tentar de novo depois, juntar de novo…

export class ErroEntrar extends Error {
  constructor(msg = "É preciso entrar de novo na sua conta.") { super(msg); }
}
export class ErroRede extends Error {
  constructor(msg = "Sem conexão com a nuvem.") { super(msg); }
}
export class ErroConflito extends Error {
  constructor() { super("O arquivo mudou na nuvem."); }
}
export class ErroNaoAchado extends Error {
  constructor() { super("O arquivo não foi encontrado na nuvem (foi apagado?)."); }
}
export class ErroJaExiste extends Error {
  constructor(msg = "Já existe um arquivo com esse nome nesta pasta.") { super(msg); }
}

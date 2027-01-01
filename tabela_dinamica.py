import sys
import os
import sqlite3
import datetime
import re
import hashlib
import shutil
import platform
import json
import secrets
import math
import getpass
import subprocess
import threading
import http.server
import tempfile
import time
import base64
import calendar
import unicodedata
import urllib.request
import urllib.parse
import urllib.error
from html import escape as html_escape
from collections import Counter

try:
    import pandas as pd
    PANDAS_OK = True
except ImportError:
    PANDAS_OK = False

try:
    import openpyxl
    OPENPYXL_OK = True
except ImportError:
    OPENPYXL_OK = False

from PyQt5.QtWidgets import (
    QApplication, QMainWindow, QWidget, QTabWidget,
    QVBoxLayout, QHBoxLayout, QGridLayout, QFormLayout,
    QLabel, QLineEdit, QPushButton, QComboBox, QCheckBox, QSpinBox,
    QDoubleSpinBox,
    QRadioButton, QButtonGroup, QGroupBox, QFileDialog,
    QMessageBox, QTableWidget, QTableWidgetItem,
    QTreeWidget, QTreeWidgetItem, QHeaderView, QSplitter,
    QAbstractItemView, QStatusBar, QFrame,
    QMenu, QWidgetAction, QDateEdit, QListWidget, QListWidgetItem,
    QScrollArea,
    QInputDialog, QDialog, QDialogButtonBox, QShortcut, QPlainTextEdit,
    QStyle, QStyleOptionComboBox, QStyleOptionSpinBox,
)
from PyQt5.QtCore import (Qt, QSize, QSortFilterProxyModel, QDate, QTimer, QObject, pyqtSignal,
                          QUrl, QPointF, QEvent)
from PyQt5.QtGui import (QColor, QBrush, QFont, QKeySequence, QDesktopServices,
                         QPalette, QImage, QPainter, QPen)

def _app_dir() -> str:
    """Retorna a pasta do .exe (quando compilado) ou do .py (em desenvolvimento)."""
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))

DB_PATH  = os.path.join(_app_dir(), "dados.db")
CFG_PATH = os.path.join(_app_dir(), "config.json")


def cfg_load() -> dict:
    try:
        import json
        with open(CFG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def cfg_save(data: dict):
    import json
    try:
        existing = cfg_load()
        existing.update(data)
        with open(CFG_PATH, "w", encoding="utf-8") as f:
            json.dump(existing, f, indent=2)
    except Exception:
        pass

NOMES_MESES = {
    1: "Janeiro", 2: "Fevereiro", 3: "Março", 4: "Abril",
    5: "Maio",    6: "Junho",     7: "Julho", 8: "Agosto",
    9: "Setembro",10: "Outubro",  11: "Novembro", 12: "Dezembro",
}

COLOR_NEG   = QColor("#c62828")   # vermelho escuro
COLOR_POS   = QColor("#1b5e20")   # verde escuro
COLOR_ZERO  = QColor("#424242")   # cinza
BG_GRUPO    = QColor("#dce8f5")   # azul claro
BG_TOTAL    = QColor("#c8e6c9")   # verde claro
BG_ALT      = QColor("#f9f9f9")   # alternado

# ═══════════════════════════════════════════════════════════
#  AUTENTICAÇÃO (senha de acesso ao programa)
# ═══════════════════════════════════════════════════════════

def _hash_senha(senha: str, salt: str) -> str:
    return hashlib.sha256((salt + senha).encode("utf-8")).hexdigest()


class LoginDialog(QDialog):
    def __init__(self, erro=""):
        super().__init__()
        self.setWindowTitle("Acesso ao Programa")
        self.setModal(True)
        lay = QVBoxLayout(self)
        lay.addWidget(QLabel("Digite a senha para continuar:"))
        self._ed = QLineEdit()
        self._ed.setEchoMode(QLineEdit.Password)
        self._ed.returnPressed.connect(self.accept)
        lay.addWidget(self._ed)
        self._lbl_erro = QLabel(erro)
        self._lbl_erro.setStyleSheet("color:#c62828;")
        lay.addWidget(self._lbl_erro)
        botoes = QDialogButtonBox(QDialogButtonBox.Ok | QDialogButtonBox.Cancel)
        botoes.accepted.connect(self.accept)
        botoes.rejected.connect(self.reject)
        lay.addWidget(botoes)
        self._ed.setFocus()

    def senha(self) -> str:
        return self._ed.text()


def _verificar_login() -> bool:
    """Retorna True se o acesso é permitido (sem senha configurada ou senha correta)."""
    cfg = cfg_load()
    auth = cfg.get("auth")
    if not auth:
        return True
    erro = ""
    while True:
        dlg = LoginDialog(erro)
        if dlg.exec_() != QDialog.Accepted:
            return False
        if _hash_senha(dlg.senha(), auth.get("salt", "")) == auth.get("hash", ""):
            return True
        erro = "Senha incorreta. Tente novamente."


# ═══════════════════════════════════════════════════════════
#  BANCO DE DADOS
# ═══════════════════════════════════════════════════════════

# ── o arquivo pode mudar "por fora" ───────────────────────
# Com o dados.db numa pasta da nuvem (Google Drive, OneDrive), o app da nuvem
# troca o arquivo quando o celular (versão web) grava nele. O programa abre o
# banco a cada operação e o fecha logo em seguida (assim a nuvem consegue trocar o
# arquivo) e anota como o arquivo ficou depois de cada gravação sua: se ele
# mudar sem ter sido o programa, a janela recarrega os dados
# (MainWindow._vigiar_arquivo).

_assinatura_propria = None   # (modificação, tamanho) depois da última gravação daqui
_mudanca_de_fora = False     # notada ao abrir o banco para gravar


def _assinatura_db():
    try:
        st = os.stat(DB_PATH)
        return (st.st_mtime_ns, st.st_size)
    except OSError:
        return None


def _anotar_gravacao_propria():
    global _assinatura_propria
    _assinatura_propria = _assinatura_db()


def _marcar_arquivo_visto():
    """O que está no arquivo agora já está na tela."""
    global _mudanca_de_fora
    _anotar_gravacao_propria()
    _mudanca_de_fora = False


class _Conexao(sqlite3.Connection):
    """Conexão que, depois de gravar, anota a assinatura do arquivo."""

    def commit(self):
        super().commit()
        if self.total_changes:
            _anotar_gravacao_propria()

    def close(self):
        gravou = self.total_changes
        super().close()
        if gravou:
            _anotar_gravacao_propria()


class ErroBaseProtegidaDeFora(sqlite3.DatabaseError):
    """O dados.db foi protegido com senha em outro aparelho enquanto o programa estava aberto
    (é um sqlite3.Error: quem já trata erro do banco mostra esta mensagem)."""


def conectar():
    """Abre o dados.db. Use sempre esta função (e feche a conexão logo depois)."""
    global _mudanca_de_fora
    if _BASE is not None:
        return _BASE.emprestar()
    if _assinatura_propria is not None and _assinatura_db() != _assinatura_propria:
        _mudanca_de_fora = True     # mudou por fora desde a última vez: a tela precisa recarregar
        if arquivo_protegido(DB_PATH):
            # (o celular protegeu a base, pelo Google Drive): a janela pede a senha (_vigiar_arquivo)
            raise ErroBaseProtegidaDeFora(
                "A base foi protegida com senha em outro aparelho. Digite a senha na janela que "
                "o programa vai mostrar e tente de novo.")
    return sqlite3.connect(DB_PATH, factory=_Conexao)


# ═══════════════════════════════════════════════════════════
#  PROTEÇÃO COM SENHA (o dados.db embaralhado)
# ═══════════════════════════════════════════════════════════
# Com a proteção ligada, o dados.db é gravado embaralhado (AES-256-GCM): sem a
# senha ou a chave de recuperação, o arquivo não serve para nada, mesmo numa pasta
# da nuvem. O programa abre a base na memória (nunca fica uma cópia aberta no
# disco) e refaz o arquivo embaralhado a cada gravação.
#
# O arquivo:  FLUXOCX1 | tamanho do cabeçalho (4 bytes) | cabeçalho (JSON) |
#             iv (12 bytes) | a base SQLite cifrada com a chave dos dados (+16)
# A chave dos dados é sorteada uma vez e vai no cabeçalho duas vezes: cifrada pela
# senha e pela chave de recuperação (PBKDF2-SHA256). Trocar a senha só refaz o
# cabeçalho. A versão web lê e grava o mesmo formato (web/js/cripto.js).

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.exceptions import InvalidTag
except Exception:               # sem o pacote, a proteção fica indisponível
    AESGCM = None

    class InvalidTag(Exception):
        pass

CRIPTO_MAGICA = b"FLUXOCX1"
CRIPTO_ITERACOES = 600_000
_AAD_CHAVE = b"FLUXOCX1-chave"
_AAD_PLUGGY = b"FLUXOCX1-pluggy"
SENHA_MINIMA = 6
_BASE = None                    # a base protegida aberta (_BaseProtegida), ou None


class ErroSenha(Exception):
    """Erro da proteção já explicado em português, para mostrar na tela."""


def cripto_indisponivel() -> str:
    """"" se dá para usar a proteção com senha; senão, o porquê."""
    if AESGCM is None:
        return ("Para usar a proteção com senha, o programa precisa do pacote "
                "cryptography (no terminal: pip install cryptography).")
    if not hasattr(sqlite3.Connection, "serialize"):
        return "Para usar a proteção com senha, o programa precisa do Python 3.11 ou mais novo."
    return ""


def arquivo_protegido(caminho) -> bool:
    try:
        with open(caminho, "rb") as f:
            return f.read(len(CRIPTO_MAGICA)) == CRIPTO_MAGICA
    except OSError:
        return False


def base_protegida() -> bool:
    return _BASE is not None


def _b64(b) -> str:
    return base64.b64encode(b).decode("ascii")


def _senha_nfc(senha) -> str:
    return unicodedata.normalize("NFC", senha or "")


def nova_chave_de_recuperacao() -> str:
    """30 letras e números (150 bits), em grupos de 5: fácil de copiar à mão."""
    c = "".join(secrets.choice(_LETRAS_CODIGO) for _ in range(30))
    return "-".join(c[i:i + 5] for i in range(0, 30, 5))


def _chave_derivada(segredo, sal, iteracoes):
    return hashlib.pbkdf2_hmac("sha256", segredo.encode("utf-8"), sal, iteracoes, 32)


def _embrulhar(chave, tipo, segredo) -> dict:
    sal, iv = secrets.token_bytes(16), secrets.token_bytes(12)
    kek = _chave_derivada(segredo, sal, CRIPTO_ITERACOES)
    return {"tipo": tipo, "kdf": "pbkdf2-sha256", "iteracoes": CRIPTO_ITERACOES,
            "sal": _b64(sal), "iv": _b64(iv), "chave": _b64(AESGCM(kek).encrypt(iv, chave, _AAD_CHAVE))}


def _desembrulhar(item, segredo):
    try:
        kek = _chave_derivada(segredo, base64.b64decode(item["sal"]), int(item["iteracoes"]))
        chave = AESGCM(kek).decrypt(base64.b64decode(item["iv"]), base64.b64decode(item["chave"]),
                                    _AAD_CHAVE)
        return chave if len(chave) == 32 else None
    except (InvalidTag, KeyError, ValueError, TypeError):
        return None


def _cabecalho_bytes(cab) -> bytes:
    return json.dumps(cab, separators=(",", ":"), sort_keys=True).encode("utf-8")


def novo_cabecalho(chave, senha, recuperacao, ident=None) -> dict:
    return {"formato": 1, "id": ident or secrets.token_hex(16),
            "chaves": [_embrulhar(chave, "senha", _senha_nfc(senha)),
                       _embrulhar(chave, "recuperacao", _normalizar_codigo(recuperacao))]}


def ler_cabecalho(arq: bytes):
    """(cabeçalho, bytes do cabeçalho) de um arquivo protegido."""
    if arq[:8] != CRIPTO_MAGICA:
        raise ErroSenha("Este arquivo não é uma base protegida com senha.")
    n = int.from_bytes(arq[8:12], "big")
    if n <= 0 or 12 + n + 12 + 16 > len(arq):
        raise ErroSenha("O arquivo da base está danificado (ou incompleto).")
    cab_bytes = bytes(arq[12:12 + n])
    try:
        cab = json.loads(cab_bytes.decode("utf-8"))
        if not isinstance(cab, dict) or not cab.get("id") or not isinstance(cab.get("chaves"), list):
            raise ValueError
    except ValueError:
        raise ErroSenha("O arquivo da base está danificado (ou incompleto).")
    if int(cab.get("formato") or 0) > 1:
        raise ErroSenha("Esta base foi protegida por uma versão mais nova do programa. "
                        "Atualize o programa para abri-la.")
    return cab, cab_bytes


def montar_arquivo(dados: bytes, chave: bytes, cab_bytes: bytes) -> bytes:
    pre = CRIPTO_MAGICA + len(cab_bytes).to_bytes(4, "big") + cab_bytes
    iv = secrets.token_bytes(12)
    return pre + iv + AESGCM(chave).encrypt(iv, bytes(dados), pre)


def decifrar_arquivo(arq: bytes, chave: bytes) -> bytes:
    _, cab_bytes = ler_cabecalho(arq)
    n = 12 + len(cab_bytes)
    try:
        return AESGCM(chave).decrypt(bytes(arq[n:n + 12]), bytes(arq[n + 12:]), bytes(arq[:n]))
    except InvalidTag:
        raise ErroSenha("A chave não abre este arquivo (ou ele está danificado).")


def chave_do_cabecalho(cab, senha=None, recuperacao=None):
    """A chave dos dados, aberta pela senha ou pela chave de recuperação (ou None)."""
    for item in cab.get("chaves", []):
        if senha is not None and item.get("tipo") == "senha":
            k = _desembrulhar(item, _senha_nfc(senha))
        elif recuperacao is not None and item.get("tipo") == "recuperacao":
            k = _desembrulhar(item, _normalizar_codigo(recuperacao))
        else:
            continue
        if k:
            return k
    return None


def _sqlite_utilizavel(dados) -> bytes:
    b = bytearray(dados)
    if len(b) < 100 or bytes(b[:16]) != b"SQLite format 3\x00":
        raise ErroSenha("O conteúdo da base não é um banco de dados SQLite.")
    if b[18] == 2 or b[19] == 2:          # modo WAL: na memória, o modo normal
        b[18] = b[19] = 1
    return bytes(b)


class _ConexaoProtegida(sqlite3.Connection):
    """A base protegida, aberta na memória: uma só conexão para o programa todo.
    "Fechar" só a devolve; ao gravar (commit), o arquivo embaralhado é refeito."""

    def commit(self):
        super().commit()
        if _BASE is not None and _BASE.con is self:
            _BASE.gravar_se_mudou()

    def close(self):
        b = _BASE
        if b is None or b.con is not self:
            super().close()
            return
        b.abertas = max(0, b.abertas - 1)
        if b.abertas == 0:
            if self.in_transaction:
                super().rollback()          # como fechar sem gravar, num arquivo
            b.gravar_se_mudou()

    def fechar_de_vez(self):
        super().close()


class _BaseProtegida:
    def __init__(self, caminho, chave, cab, cab_bytes, dados):
        self.caminho = os.path.abspath(caminho)
        self.chave, self.cab, self.cab_bytes = chave, cab, cab_bytes
        self.abertas = 0
        self.pendente = False               # não conseguiu gravar o arquivo: tenta de novo
        self.con = sqlite3.connect(":memory:", factory=_ConexaoProtegida)
        self._carregar(dados)

    @property
    def id(self):
        return self.cab["id"]

    def _estado(self):
        return (self.con.total_changes,
                self.con.execute("PRAGMA schema_version").fetchone()[0])

    def _carregar(self, dados):
        self.con.deserialize(_sqlite_utilizavel(dados))
        self._resumo = hashlib.sha256(self.con.serialize()).digest()
        self._marca = self._estado()

    def emprestar(self):
        """(conectar) A conexão da base; antes, traz o que mudou por fora (a nuvem)."""
        global _mudanca_de_fora
        if (not self.con.in_transaction and not self.pendente and _assinatura_propria is not None
                and _assinatura_db() not in (None, _assinatura_propria)):
            if self.recarregar_de_fora():
                _mudanca_de_fora = True
        if _BASE is not self:               # a proteção foi desligada em outro aparelho
            return conectar()
        self.abertas += 1
        return self.con

    def recarregar_de_fora(self) -> bool:
        """O arquivo mudou sem ter sido o programa (o celular, pela nuvem): lê de novo."""
        global _BASE
        ultimo = None
        for tentativa in range(4):
            try:
                with open(self.caminho, "rb") as f:
                    arq = f.read()
                if not arq.startswith(CRIPTO_MAGICA):
                    # desligaram a proteção em outro aparelho: segue com o arquivo comum
                    _sqlite_utilizavel(arq)
                    if self.abertas:
                        return False        # alguém ainda está usando a base: na próxima
                    _pluggy_tirar_protecao(self)
                    self.con.fechar_de_vez()
                    _BASE = None
                    _anotar_gravacao_propria()
                    return True
                cab, cab_bytes = ler_cabecalho(arq)
                if cab["id"] != self.id:
                    raise ErroSenha("A base foi protegida de novo em outro aparelho, com outra senha. "
                                    "Feche o programa e abra de novo.")
                dados = decifrar_arquivo(arq, self.chave)
                try:
                    self._carregar(dados)
                except sqlite3.OperationalError:
                    return False            # uma consulta ainda aberta: na próxima vez
                self.cab, self.cab_bytes = cab, cab_bytes   # ex.: a senha trocada em outro aparelho
                _anotar_gravacao_propria()
                return True
            except (OSError, ErroSenha) as e:
                ultimo = e
                if isinstance(e, ErroSenha) and "outra senha" in str(e):
                    raise
                time.sleep(0.3)             # a nuvem ainda está trocando o arquivo
        raise ErroSenha("Não consegui ler o dados.db, que acabou de mudar (a nuvem pode estar "
                        f"trocando o arquivo). Tente de novo daqui a pouco.\n\n{ultimo}")

    def gravar_se_mudou(self, forcar=False):
        if not forcar and not self.pendente and self._estado() == self._marca:
            return
        dados = self.con.serialize()
        resumo = hashlib.sha256(dados).digest()
        self._marca = self._estado()
        if resumo == self._resumo and not forcar and not self.pendente:
            return
        self.escrever(dados)
        self._resumo = resumo

    def escrever(self, dados):
        arq = montar_arquivo(dados, self.chave, self.cab_bytes)
        tmp = self.caminho + ".tmp"
        try:
            with open(tmp, "wb") as f:
                f.write(arq)
                f.flush()
                os.fsync(f.fileno())
            for tentativa in range(10):
                try:
                    os.replace(tmp, self.caminho)
                    break
                except PermissionError:     # a nuvem está com o arquivo aberto
                    if tentativa == 9:
                        raise
                    time.sleep(0.2)
        except OSError as e:
            self.pendente = True
            try:
                os.remove(tmp)
            except OSError:
                pass
            raise ErroSenha(f"Não consegui gravar o dados.db protegido: {e}")
        self.pendente = False
        _anotar_gravacao_propria()

    def bytes_do_arquivo(self) -> bytes:
        with open(self.caminho, "rb") as f:
            return f.read()

    def fechar(self):
        try:
            if self.con.in_transaction:
                self.con.rollback()
            self.gravar_se_mudou()
        finally:
            self.con.fechar_de_vez()


def abrir_base_protegida(caminho, senha=None, recuperacao=None, chave=None, descartar_atual=False):
    """Abre a base protegida (passa a ser a base do programa). Dá ErroSenha se a
    senha (ou a chave) não abre o arquivo. `descartar_atual`: o arquivo foi protegido
    de novo em outro aparelho; a base em uso (a de antes) sai sem ser gravada."""
    global _BASE
    erro = cripto_indisponivel()
    if erro:
        raise ErroSenha(erro)
    with open(caminho, "rb") as f:
        arq = f.read()
    cab, cab_bytes = ler_cabecalho(arq)
    if chave is None:
        chave = chave_do_cabecalho(cab, senha, recuperacao)
        if chave is None:
            raise ErroSenha("Chave de recuperação errada." if recuperacao is not None
                            else "Senha errada.")
    dados = decifrar_arquivo(arq, chave)
    nova = _BaseProtegida(caminho, chave, cab, cab_bytes, dados)
    if descartar_atual:
        antiga, _BASE = _BASE, None
        if antiga is not None:
            antiga.con.fechar_de_vez()
    else:
        fechar_base_protegida()
    _BASE = nova
    _anotar_gravacao_propria()
    return nova


def fechar_base_protegida():
    global _BASE
    b, _BASE = _BASE, None
    if b is not None:
        b.fechar()


def _pode_lembrar() -> bool:
    return os.name == "nt"          # a chave lembrada fica com a proteção do Windows


def _lembradas() -> dict:
    d = cfg_load().get("bases_lembradas")
    return d if isinstance(d, dict) else {}


def lembrar_chave_aqui(sim=True):
    """Lembra (ou esquece) a chave da base aberta neste computador e usuário do Windows."""
    if _BASE is None:
        return
    d = _lembradas()
    if sim and _pode_lembrar():
        d[_BASE.id] = proteger_segredo(_b64(_BASE.chave))
    else:
        d.pop(_BASE.id, None)
    cfg_save({"bases_lembradas": d})


def chave_lembrada_aqui() -> bool:
    return _BASE is not None and _BASE.id in _lembradas()


def abrir_com_chave_lembrada(caminho) -> bool:
    """Abre a base protegida com a chave lembrada neste computador, se houver."""
    try:
        with open(caminho, "rb") as f:
            cab, _ = ler_cabecalho(f.read(4096 + 64))
        guardada = _lembradas().get(cab["id"])
        if not guardada:
            return False
        abrir_base_protegida(caminho, chave=base64.b64decode(abrir_segredo(guardada)))
        return True
    except Exception:
        return False


def _copias_de_backup():
    pasta = os.path.join(os.path.dirname(os.path.abspath(DB_PATH)), "backups")
    try:
        return [os.path.join(pasta, n) for n in sorted(os.listdir(pasta))
                if n.lower().endswith(".db")]
    except OSError:
        return []


def _proteger_copias(chave, cab_bytes):
    """Embaralha, com a mesma chave, as cópias desta base na pasta backups."""
    feitas = 0
    for caminho in _copias_de_backup():
        try:
            with open(caminho, "rb") as f:
                if f.read(16) != b"SQLite format 3\x00":
                    continue                # já protegida (ou não é uma base)
                f.seek(0)
                dados = f.read()
            tmp = caminho + ".tmp"
            with open(tmp, "wb") as f:
                f.write(montar_arquivo(dados, chave, cab_bytes))
            os.replace(tmp, caminho)
            feitas += 1
        except OSError:
            pass
    return feitas


def _pluggy_comum():
    """O pluggy.json, se ainda está sem embaralhar (ou None)."""
    d = _pluggy_cru()
    return None if (not d or d.get("protegido")) else d


def adotar_protecao(estado_pluggy=None):
    """A base protegida acabou de ser aberta (a proteção pode ter sido ligada em outro
    aparelho, como a versão web): embaralha também o que ainda está sem proteção aqui
    — o pluggy.json e as cópias da pasta backups —, como ligar_protecao faz. Devolve
    quantas cópias de backup foram protegidas."""
    if _BASE is None:
        return 0
    if estado_pluggy is None:
        estado_pluggy = _pluggy_comum()
    if estado_pluggy:
        try:
            pluggy_save(estado_pluggy, mesma_base=True)
        except (OSError, ErroPluggy, TypeError, ValueError):
            pass
    copias = _proteger_copias(_BASE.chave, _BASE.cab_bytes)
    cfg = cfg_load()
    if cfg.get("auth"):                     # a senha antiga, só de acesso, não é mais preciso
        cfg.pop("auth", None)
        try:
            with open(CFG_PATH, "w", encoding="utf-8") as f:
                json.dump(cfg, f, indent=2)
        except OSError:
            pass
    return copias


def ligar_protecao(senha, recuperacao, lembrar=False):
    """Passa a gravar o dados.db embaralhado. Devolve quantas cópias de backup
    também foram protegidas."""
    global _BASE
    erro = cripto_indisponivel()
    if erro:
        raise ErroSenha(erro)
    if _BASE is not None:
        raise ErroSenha("A base já está protegida com senha.")
    if len(senha or "") < SENHA_MINIMA:
        raise ErroSenha(f"A senha precisa ter pelo menos {SENHA_MINIMA} letras ou números.")
    estado_pluggy = pluggy_load()
    src = sqlite3.connect(DB_PATH, timeout=10)
    mem = sqlite3.connect(":memory:")
    try:
        src.backup(mem)
        dados = mem.serialize()
    finally:
        mem.close()
        src.close()
    chave = secrets.token_bytes(32)
    cab = novo_cabecalho(chave, senha, recuperacao)
    cab_bytes = _cabecalho_bytes(cab)
    nova = _BaseProtegida(DB_PATH, chave, cab, cab_bytes, dados)
    nova.escrever(dados)
    _BASE = nova
    copias = _proteger_copias(chave, cab_bytes)
    if estado_pluggy:
        pluggy_save(estado_pluggy)          # agora embaralhado
    lembrar_chave_aqui(lembrar)
    cfg = cfg_load()
    if cfg.get("auth"):                     # a senha antiga, só de acesso, não é mais preciso
        cfg.pop("auth", None)
        try:
            with open(CFG_PATH, "w", encoding="utf-8") as f:
                json.dump(cfg, f, indent=2)
        except OSError:
            pass
    return copias


def _trocar_chave_no_cabecalho(tipo, segredo):
    b = _BASE
    chaves = [c for c in b.cab["chaves"] if c.get("tipo") != tipo]
    chaves.append(_embrulhar(b.chave, tipo, segredo))
    cab = dict(b.cab, chaves=sorted(chaves, key=lambda c: c.get("tipo") != "senha"))
    b.cab, b.cab_bytes = cab, _cabecalho_bytes(cab)
    b.gravar_se_mudou(forcar=True)


def trocar_senha(nova):
    if _BASE is None:
        raise ErroSenha("A base não está protegida com senha.")
    if len(nova or "") < SENHA_MINIMA:
        raise ErroSenha(f"A senha precisa ter pelo menos {SENHA_MINIMA} letras ou números.")
    _trocar_chave_no_cabecalho("senha", _senha_nfc(nova))


def trocar_chave_de_recuperacao(nova):
    if _BASE is None:
        raise ErroSenha("A base não está protegida com senha.")
    _trocar_chave_no_cabecalho("recuperacao", _normalizar_codigo(nova))


def confere_senha(senha) -> bool:
    return _BASE is not None and chave_do_cabecalho(_BASE.cab, senha=senha) == _BASE.chave


def desligar_protecao():
    """Volta a gravar o dados.db comum (sem senha)."""
    global _BASE
    b = _BASE
    if b is None:
        return
    if b.con.in_transaction:
        b.con.rollback()
    estado_pluggy = pluggy_load()
    dados = b.con.serialize()
    tmp = b.caminho + ".tmp"
    with open(tmp, "wb") as f:
        f.write(dados)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, b.caminho)
    lembrar_chave_aqui(False)
    _BASE = None
    b.con.fechar_de_vez()
    _anotar_gravacao_propria()
    if estado_pluggy:
        _gravar_json(_pluggy_path(), estado_pluggy)     # sem embaralhar


def _pluggy_tirar_protecao(base):
    """(a proteção foi desligada em outro aparelho) Deixa o pluggy.json comum."""
    try:
        with open(_pluggy_path(), "r", encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict) and (d.get("protegido") or {}).get("base") == base.id:
            estado = _pluggy_decifrar(d["protegido"], base)
            _gravar_json(_pluggy_path(), estado)
    except Exception:
        pass


# ── cópias de conflito da nuvem ───────────────────────────
# Se o arquivo mudou aqui e na nuvem ao mesmo tempo (ex.: computador sem
# internet enquanto o celular lançava), a nuvem guarda as duas versões: a
# da nuvem fica como dados.db e a daqui ganha outro nome, ao lado dele.
#   OneDrive:      "dados-NOMEDOPC.db" (ou "dados-NOMEDOPC-2.db")
#   Google Drive:  "dados (1).db" ou um nome com "conflict"/"conflito"

def _copias_de_conflito():
    pasta = os.path.dirname(DB_PATH)
    raiz, ext = os.path.splitext(os.path.basename(DB_PATH))
    r, e = re.escape(raiz), re.escape(ext)
    padroes = [
        rf"^{r} \(\d+\){e}$",                         # dados (1).db
        rf"^{r}.*confli(ct|t).*{e}$",                # dados (Conflict ...).db, dados_conflito.db
    ]
    pc = os.environ.get("COMPUTERNAME") or platform.node()
    if pc:
        padroes.append(rf"^{r}-{re.escape(pc)}(-\d+)?{e}$")
    padrao = re.compile("|".join(f"(?:{p})" for p in padroes), re.IGNORECASE)
    try:
        nomes = os.listdir(pasta)
    except OSError:
        return []
    principal = os.path.basename(DB_PATH).casefold()
    return sorted(os.path.join(pasta, n) for n in nomes
                  if n.casefold() != principal and padrao.match(n))


def _chave_lancamento(r):
    """Mesma data, categoria, sub, transação, descrição e valor = mesmo lançamento."""
    data, cat, sub, tran, desc, valor = r
    return ((data or "").strip(), (cat or "").strip().casefold(), (sub or "").strip().casefold(),
            (tran or "").strip().casefold(), (desc or "").strip(), round((valor or 0) * 100))


def lancamentos_so_na_copia(caminho_copia):
    """Lançamentos da cópia que não estão no dados.db (repetidos contam quantas vezes aparecem)."""
    sel = ("SELECT Data, Categoria, Sub_Categoria, Transacao, Descricao, Valor FROM registros"
           " WHERE Ano IS NULL OR Ano != 1900 ORDER BY id")
    con = conectar()
    no_principal = Counter(_chave_lancamento(r) for r in con.execute(sel))
    con.close()
    copia = abrir_copia(caminho_copia)
    try:
        linhas = copia.execute(sel).fetchall()
    finally:
        copia.close()
    extras = []
    for r in linhas:
        k = _chave_lancamento(r)
        if no_principal[k]:
            no_principal[k] -= 1
        else:
            extras.append(r)
    return extras


def trazer_lancamentos(linhas):
    """Acrescenta lançamentos (Data, Categoria, Sub, Transação, Descrição, Valor) ao dados.db."""
    con = conectar()
    res = _ResolvedorCadastros(con)
    for data, cat, sub, tran, desc, valor in linhas:
        cat, cid = res.categoria(cat or "")
        sub = res.subcategoria(sub or "", cid)
        tran = res.transacao(tran or "")
        mes, ano = _mes_ano(data or "")
        con.execute(
            "INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor)"
            " VALUES (?,?,?,?,?,?,?,?)", (data, mes, ano, cat, sub, tran, desc or "", valor or 0.0))
    con.commit()
    con.close()


def guardar_copia_de_conflito(caminho_copia):
    """Tira a cópia da pasta (vai para "backups"), para não ser oferecida de novo."""
    pasta = os.path.join(os.path.dirname(DB_PATH), "backups")
    os.makedirs(pasta, exist_ok=True)
    destino = os.path.join(pasta, f"conflito_{datetime.datetime.now():%Y%m%d_%H%M%S}_"
                                  f"{os.path.basename(caminho_copia)}")
    shutil.move(caminho_copia, destino)
    return destino


# ═══════════════════════════════════════════════════════════
#  CELULAR: SINCRONIZAÇÃO PELO TAILSCALE (sem nuvem no meio)
# ═══════════════════════════════════════════════════════════
# O celular (versão web, no navegador) usa o MESMO dados.db deste computador.
# O programa atende em 127.0.0.1:8765 (só este computador alcança) e o
# Tailscale ("tailscale serve") publica esse endereço com HTTPS, apenas para
# os aparelhos da conta Tailscale da pessoa: https://<computador>.<rede>.ts.net
#
# O celular baixa o arquivo, junta as alterações dele (igual faz com o Google
# Drive) e devolve — só se o arquivo aqui ainda for a versão que ele juntou
# (If-Match); se mudou no meio-tempo, recebe 412 e junta de novo. Cada
# aparelho precisa do código de pareamento mostrado em Configurações.

PORTA_CELULAR = 8765
_LETRAS_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"     # sem 0/O, 1/I: fácil de digitar
_TABELAS_FLUXO = ("registros", "categorias", "subcategorias", "transacoes")
_MAX_RECEBIDO = 200 * 1024 * 1024


def _novo_codigo_celular():
    c = "".join(secrets.choice(_LETRAS_CODIGO) for _ in range(8))
    return f"{c[:4]}-{c[4:]}"


def _normalizar_codigo(c):
    return re.sub(r"[^0-9A-Z]", "", (c or "").upper())


def _nome_do_computador():
    return os.environ.get("COMPUTERNAME") or platform.node() or "computador"


def _id_do_banco():
    """Identifica o arquivo em uso: se o programa trocar de dados.db, o celular percebe."""
    caminho = os.path.normcase(os.path.abspath(DB_PATH))
    return "pc-" + hashlib.sha1(caminho.encode("utf-8")).hexdigest()[:12]


def _versao_bytes(dados):
    return hashlib.sha256(dados).hexdigest()[:32]


def _ler_banco():
    """Bytes do dados.db, lidos com o banco travado para leitura (nenhuma gravação no meio)."""
    if _BASE is not None:               # protegida: o arquivo embaralhado, como está no disco
        _BASE.gravar_se_mudou()
        return _BASE.bytes_do_arquivo()
    con = sqlite3.connect(DB_PATH, timeout=10)
    try:
        con.execute("BEGIN")
        con.execute("SELECT COUNT(*) FROM sqlite_master").fetchone()
        with open(DB_PATH, "rb") as f:
            dados = f.read()
        con.rollback()
    finally:
        con.close()
    return dados


def _meta_banco(dados):
    """O que o celular precisa saber do arquivo (no mesmo formato das nuvens)."""
    v = _versao_bytes(dados)
    try:
        modificado = datetime.datetime.fromtimestamp(
            os.path.getmtime(DB_PATH), datetime.timezone.utc).isoformat()
    except OSError:
        modificado = ""
    pc = _nome_do_computador()
    return {"id": _id_do_banco(), "nome": os.path.basename(DB_PATH), "pasta": False,
            "versao": v, "cTag": v, "tamanho": len(dados), "modificado": modificado,
            "computador": pc, "caminho": f"{pc} › {os.path.dirname(os.path.abspath(DB_PATH))}"}


def _ler_com_meta():
    dados = _ler_banco()
    return dados, _meta_banco(dados)


def _copia_antes_do_celular(n_novo):
    """Guarda o dados.db atual em backups/ antes de o celular trocá-lo: uma vez
    por dia, e sempre que a troca levaria muitos lançamentos embora."""
    pasta = os.path.join(os.path.dirname(os.path.abspath(DB_PATH)), "backups")
    try:
        con = conectar() if _BASE is not None else sqlite3.connect(DB_PATH, timeout=5)
        n_atual = con.execute("SELECT COUNT(*) FROM registros").fetchone()[0]
        con.close()
    except sqlite3.Error:
        n_atual = 0
    try:
        existentes = sorted(f for f in os.listdir(pasta)
                            if f.startswith("antes_do_celular_") and f.endswith(".db"))
    except OSError:
        existentes = []
    recente = bool(existentes) and (
        time.time() - os.path.getmtime(os.path.join(pasta, existentes[-1])) < 24 * 3600)
    caiu = n_atual - n_novo > max(10, n_atual // 5)
    if recente and not caiu:
        return
    os.makedirs(pasta, exist_ok=True)
    destino = os.path.join(pasta, f"antes_do_celular_{datetime.datetime.now():%Y%m%d_%H%M%S}.db")
    n = 2
    while os.path.exists(destino):
        destino = os.path.join(pasta, f"antes_do_celular_{datetime.datetime.now():%Y%m%d_%H%M%S}_{n}.db")
        n += 1
    if _BASE is not None:               # protegida: a cópia também vai embaralhada
        shutil.copy2(DB_PATH, destino)
        src = None
    else:
        src = sqlite3.connect(DB_PATH, timeout=5)
    if src is not None:
        _copiar_sqlite(src, destino)
    existentes = sorted(f for f in os.listdir(pasta)
                        if f.startswith("antes_do_celular_") and f.endswith(".db"))
    for antigo in existentes[:-5]:
        try:
            os.remove(os.path.join(pasta, antigo))
        except OSError:
            pass


def _copiar_sqlite(src, destino):
    dst = sqlite3.connect(destino)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()


def abrir_copia(caminho):
    """Abre uma cópia do dados.db (ex.: a de conflito da nuvem) só para ler. Se ela
    está protegida, é aberta na memória com a chave da base aberta."""
    if not arquivo_protegido(caminho):
        return sqlite3.connect(caminho)
    with open(caminho, "rb") as f:
        arq = f.read()
    cab, _ = ler_cabecalho(arq)
    if _BASE is None or cab["id"] != _BASE.id:
        raise ErroSenha("Esta cópia está protegida com a senha de outra base.")
    con = sqlite3.connect(":memory:")
    con.deserialize(_sqlite_utilizavel(decifrar_arquivo(arq, _BASE.chave)))
    return con


def _conferir_tabelas(src):
    if src.execute("PRAGMA quick_check").fetchone()[0] != "ok":
        raise ValueError("o arquivo recebido está danificado.")
    tabelas = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    faltam = [t for t in _TABELAS_FLUXO if t not in tabelas]
    if faltam:
        raise ValueError("o arquivo recebido não é um dados.db do Fluxo de Caixa "
                         f"(faltam as tabelas {', '.join(faltam)}).")
    return src.execute("SELECT COUNT(*) FROM registros").fetchone()[0]


def _gravar_protegido_recebido(dados):
    """(base protegida) O celular manda o arquivo embaralhado com a mesma chave."""
    b = _BASE
    if not bytes(dados[:8]) == CRIPTO_MAGICA:
        raise ValueError("a base deste computador está protegida com senha, e o arquivo "
                         "veio sem a proteção. Atualize a versão web e tente de novo.")
    try:
        cab, cab_bytes = ler_cabecalho(dados)
        if cab["id"] != b.id:
            raise ErroSenha("outra base")
        plano = decifrar_arquivo(dados, b.chave)
    except ErroSenha:
        raise ValueError("o arquivo recebido foi protegido com outra senha.")
    teste = sqlite3.connect(":memory:")
    try:
        teste.deserialize(_sqlite_utilizavel(plano))
        n_novo = _conferir_tabelas(teste)
    except (sqlite3.Error, ErroSenha):
        raise ValueError("o arquivo recebido está danificado.")
    finally:
        teste.close()
    try:
        _copia_antes_do_celular(n_novo)
    except (OSError, sqlite3.Error):
        pass
    if b.con.in_transaction:
        raise TimeoutError("o programa está gravando")
    b._carregar(plano)
    b.cab, b.cab_bytes = cab, cab_bytes
    b.escrever(plano)


def _gravar_banco_recebido(dados):
    """Troca o conteúdo do dados.db pelo que veio do celular, depois de conferir
    que é um banco do Fluxo de Caixa inteiro. Grava pelo próprio SQLite (com
    diário): se o computador desligar no meio, o arquivo antigo é recuperado."""
    if _BASE is not None:
        _gravar_protegido_recebido(dados)
        return
    if bytes(dados[:8]) == CRIPTO_MAGICA:
        raise ValueError("o arquivo veio protegido com senha, e a base deste computador não está. "
                         "Ligue a proteção no programa do computador.")
    b = bytearray(dados)
    if len(b) < 100 or bytes(b[:16]) != b"SQLite format 3\x00":
        raise ValueError("o arquivo recebido não é um banco de dados SQLite.")
    if b[18] == 2 or b[19] == 2:          # modo WAL: aqui o banco usa o modo normal
        b[18] = b[19] = 1
    fd, tmp = tempfile.mkstemp(prefix="fluxo_celular_", suffix=".db")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(b)
        src = sqlite3.connect(tmp)
        try:
            n_novo = _conferir_tabelas(src)
            try:
                _copia_antes_do_celular(n_novo)
            except (OSError, sqlite3.Error):
                pass
            dst = sqlite3.connect(DB_PATH, timeout=5)
            try:
                src.backup(dst)
            finally:
                dst.close()
        finally:
            src.close()
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass


def _aparelho(user_agent):
    ua = user_agent or ""
    for chave, nome in (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"),
                        ("Windows", "Windows"), ("Macintosh", "Mac"), ("Linux", "Linux")):
        if chave in ua:
            return nome
    return "um aparelho"


class _AtendeCelular(http.server.BaseHTTPRequestHandler):
    """Os pedidos do celular. Cada um roda num fio próprio; o que mexe no banco
    é feito no fio da tela (como tudo o mais do programa), um de cada vez."""
    servidor = None                 # o _ServidorCelular dono deste atendente
    server_version = "FluxoDeCaixa"
    sys_version = ""

    def log_message(self, fmt, *args):
        pass

    def _cors(self):
        origem = self.headers.get("Origin")
        if origem:
            self.send_header("Access-Control-Allow-Origin", origem)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, PUT, OPTIONS")
        self.send_header("Access-Control-Allow-Headers",
                         "authorization, content-type, if-match, x-banco")
        self.send_header("Access-Control-Expose-Headers", "ETag, X-Versao, X-Banco")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "600")

    def _responder(self, status, corpo=None, tipo="application/json; charset=utf-8", extra=None):
        if corpo is None:
            dados = b""
        elif isinstance(corpo, (bytes, bytearray)):
            dados = bytes(corpo)
        elif isinstance(corpo, str):
            dados = corpo.encode("utf-8")
        else:
            dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Cache-Control", "no-store")
        if dados:
            self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(dados)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if dados:
            self.wfile.write(dados)

    def _autorizado(self):
        s = self.servidor
        agora = time.monotonic()
        with s.trava:
            s.falhas = [t for t in s.falhas if agora - t < 600]
            if len(s.falhas) >= 20:
                self._responder(429, {"erro": "Muitas tentativas com o código errado. "
                                              "Espere alguns minutos."})
                return False
        dado = self.headers.get("Authorization") or ""
        tk = _normalizar_codigo(dado[7:] if dado[:7].lower() == "bearer " else "")
        if s.codigo and secrets.compare_digest(tk, s.codigo):
            s.contato.emit(_aparelho(self.headers.get("User-Agent")))
            return True
        with s.trava:
            s.falhas.append(agora)
        self._responder(401, {"erro": "Código de pareamento errado."})
        return False

    def _erro_interno(self, e):
        if isinstance(e, TimeoutError) or (isinstance(e, sqlite3.OperationalError)
                                           and "locked" in str(e)):
            self._responder(503, {"erro": "O programa do computador está ocupado; "
                                          "tente de novo daqui a pouco."})
        else:
            self._responder(500, {"erro": f"Erro no computador: {e}"})

    def do_OPTIONS(self):
        self._responder(204)

    def do_GET(self):
        caminho = self.path.split("?")[0]
        if caminho in ("/", "/index.html"):
            self._responder(200, _PAGINA_CELULAR, "text/html; charset=utf-8")
            return
        if caminho not in ("/ping", "/meta", "/dados.db"):
            self._responder(404, {"erro": "Endereço desconhecido."})
            return
        if not self._autorizado():
            return
        if caminho == "/ping":
            self._responder(200, {"ok": True, "app": "fluxo-de-caixa", "api": 1,
                                  "computador": _nome_do_computador()})
            return
        try:
            dados, meta = self.servidor.na_tela(_ler_com_meta)
        except Exception as e:
            self._erro_interno(e)
            return
        if caminho == "/meta":
            self._responder(200, meta)
        else:
            self._responder(200, dados, "application/octet-stream",
                            {"ETag": f'"{meta["versao"]}"', "X-Versao": meta["versao"],
                             "X-Banco": meta["id"]})

    def do_PUT(self):
        if self.path.split("?")[0] != "/dados.db":
            self._responder(404, {"erro": "Endereço desconhecido."})
            return
        if not self._autorizado():
            return
        try:
            n = int(self.headers.get("Content-Length") or -1)
        except ValueError:
            n = -1
        if n <= 0 or n > _MAX_RECEBIDO:
            self._responder(413 if n > 0 else 411, {"erro": "Tamanho do arquivo inválido."})
            return
        dados = self.rfile.read(n)
        if len(dados) != n:
            self._responder(400, {"erro": "O envio foi interrompido."})
            return
        esperado = (self.headers.get("If-Match") or "").strip()
        if esperado.startswith("W/"):
            esperado = esperado[2:]
        esperado = esperado.strip('"')
        if not esperado:
            self._responder(428, {"erro": "Falta a versão (If-Match)."})
            return
        banco = (self.headers.get("X-Banco") or "").strip()
        s = self.servidor
        try:
            status, corpo = s.na_tela(lambda: s.receber(dados, esperado, banco), espera=60)
        except ValueError as e:
            self._responder(400, {"erro": f"O computador recusou o arquivo: {e}"})
            return
        except Exception as e:
            self._erro_interno(e)
            return
        extra = {"ETag": f'"{corpo["versao"]}"'} if status == 200 else None
        self._responder(status, corpo, extra=extra)


_PAGINA_CELULAR = """<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fluxo de Caixa</title>
<body style="font-family:system-ui,sans-serif;max-width:32em;margin:2em auto;padding:0 1em;line-height:1.5">
<h1 style="font-size:1.3em">🖥️ Fluxo de Caixa — este computador</h1>
<p>✅ O celular chegou ao computador pelo Tailscale.</p>
<p>Este endereço é usado pela versão web do Fluxo de Caixa: no app, vá em
<b>Configurações → Sincronização → Conectar ao computador</b> e digite este endereço
e o código de pareamento que aparece no programa do computador
(<i>Configurações → Celular</i>).</p>
</body></html>"""


class _ServidorHTTP(http.server.ThreadingHTTPServer):
    daemon_threads = True
    # no Windows, "reuse" deixaria dois programas abertos dividirem a mesma porta
    allow_reuse_address = os.name != "nt"


class _ServidorCelular(QObject):
    """Atende o celular (pelo Tailscale) em 127.0.0.1:PORTA_CELULAR."""
    _pedido = pyqtSignal(object)
    contato = pyqtSignal(str)     # aparelho que acabou de falar com o computador ("iPhone")
    gravou = pyqtSignal()         # o celular trocou o dados.db

    def __init__(self, parent=None):
        super().__init__(parent)
        self._pedido.connect(self._executar, Qt.QueuedConnection)
        self._srv = None
        self.codigo = ""
        self.falhas = []          # horários das tentativas com código errado
        self.trava = threading.Lock()

    @property
    def rodando(self):
        return self._srv is not None

    def _executar(self, pedido):
        fn, pronto, caixa = pedido
        try:
            caixa["r"] = fn()
        except Exception as e:
            caixa["e"] = e
        pronto.set()

    def na_tela(self, fn, espera=30):
        """Roda fn no fio da tela (onde o programa mexe no banco) e espera o resultado."""
        pronto, caixa = threading.Event(), {}
        self._pedido.emit((fn, pronto, caixa))
        if not pronto.wait(espera):
            raise TimeoutError("o programa está ocupado")
        if "e" in caixa:
            raise caixa["e"]
        return caixa["r"]

    def receber(self, dados, esperado, banco):
        """(no fio da tela) Grava o arquivo do celular, se ele partiu da versão atual."""
        if banco and banco != _id_do_banco():
            return 404, {"erro": "O programa do computador agora usa outro dados.db.",
                         "banco": _id_do_banco()}
        atual, meta = _ler_com_meta()
        if esperado != meta["versao"]:
            return 412, {"erro": "O dados.db mudou no computador.", **meta}
        _gravar_banco_recebido(dados)
        _, meta = _ler_com_meta()
        QTimer.singleShot(0, self.gravou.emit)   # a tela recarrega depois da resposta
        return 200, meta

    def iniciar(self, codigo):
        """Começa a atender. Dá OSError se a porta estiver ocupada."""
        self.codigo = _normalizar_codigo(codigo)
        if self._srv:
            return
        atendente = type("Atende", (_AtendeCelular,), {"servidor": self})
        srv = _ServidorHTTP(("127.0.0.1", PORTA_CELULAR), atendente)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self._srv = srv

    def parar(self):
        srv, self._srv = self._srv, None
        if srv:
            srv.shutdown()
            srv.server_close()


def _achar_tailscale():
    for c in (shutil.which("tailscale"), r"C:\Program Files\Tailscale\tailscale.exe",
              "/Applications/Tailscale.app/Contents/MacOS/Tailscale"):
        if c and os.path.exists(c):
            return c
    return None


class _Tailscale(QObject):
    """Roda a linha de comando do Tailscale sem travar a tela."""
    publicado = pyqtSignal(str)   # endereço https:// publicado
    link = pyqtSignal(str)        # falta ligar o HTTPS na conta: abrir este link
    falhou = pyqtSignal(str, str) # tipo ("nao-instalado", "desligado", "sem-nome", "erro"), detalhe

    def __init__(self, parent=None):
        super().__init__(parent)
        self._proc = None

    @staticmethod
    def _flags():
        return 0x08000000 if os.name == "nt" else 0     # CREATE_NO_WINDOW: sem janela preta

    def _rodar(self, ts, *args, timeout=20):
        return subprocess.run([ts, *args], capture_output=True, text=True, encoding="utf-8",
                              errors="replace", timeout=timeout, creationflags=self._flags())

    def publicar(self):
        threading.Thread(target=self._publicar, daemon=True).start()

    def despublicar(self):
        self.cancelar()
        ts = _achar_tailscale()
        if ts:
            threading.Thread(target=lambda: self._tentar(
                lambda: self._rodar(ts, "serve", "--https=443", "off")), daemon=True).start()

    def cancelar(self):
        p, self._proc = self._proc, None
        if p and p.poll() is None:
            try:
                p.kill()
            except OSError:
                pass

    @staticmethod
    def _tentar(fn):
        try:
            fn()
        except Exception:
            pass

    def _publicar(self):
        ts = _achar_tailscale()
        if not ts:
            self.falhou.emit("nao-instalado", "")
            return
        try:
            st = json.loads(self._rodar(ts, "status", "--json").stdout or "{}")
        except Exception as e:
            self.falhou.emit("erro", str(e))
            return
        if st.get("BackendState") != "Running":
            self.falhou.emit("desligado", st.get("BackendState") or "")
            return
        nome = ((st.get("Self") or {}).get("DNSName") or "").rstrip(".")
        if not nome:
            self.falhou.emit("sem-nome", "")
            return
        self.cancelar()
        try:
            p = subprocess.Popen([ts, "serve", "--bg", str(PORTA_CELULAR)],
                                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                 encoding="utf-8", errors="replace", creationflags=self._flags())
        except OSError as e:
            self.falhou.emit("erro", str(e))
            return
        self._proc = p
        saida, avisou = [], False
        for linha in p.stdout:
            saida.append(linha)
            m = re.search(r"https://login\.tailscale\.com/\S+", linha)
            if m and not avisou:
                avisou = True
                self.link.emit(m.group(0))      # espera a pessoa ligar o HTTPS
        p.wait()
        if self._proc is not p:
            return                               # cancelado
        self._proc = None
        if p.returncode == 0:
            self.publicado.emit(f"https://{nome}")
        else:
            self.falhou.emit("erro", "".join(saida).strip()[-500:] or f"código {p.returncode}")


def init_db():
    con = conectar()
    con.execute("""
        CREATE TABLE IF NOT EXISTS registros (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            Data          TEXT,
            Mes           INTEGER,
            Ano           INTEGER,
            Categoria     TEXT,
            Sub_Categoria TEXT,
            Transacao     TEXT,
            Descricao     TEXT,
            Valor         REAL
        )
    """)
    con.execute("""
        CREATE TABLE IF NOT EXISTS categorias (
            id   INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT UNIQUE NOT NULL
        )
    """)
    con.execute("""
        CREATE TABLE IF NOT EXISTS subcategorias (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            nome         TEXT NOT NULL,
            categoria_id INTEGER NOT NULL REFERENCES categorias(id),
            UNIQUE(nome, categoria_id)
        )
    """)
    con.execute("""
        CREATE TABLE IF NOT EXISTS transacoes (
            id   INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT UNIQUE NOT NULL
        )
    """)
    con.commit()
    # garante que o banco nunca fica vazio (evita crash no pandas/Qt)
    cur = con.execute("SELECT COUNT(*) FROM registros")
    if cur.fetchone()[0] == 0:
        con.execute(
            "INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor)"
            " VALUES (?,?,?,?,?,?,?,?)",
            ("01/01/1900", 1, 1900, "", "", "", "", 0.0)
        )
        con.commit()
    con.close()
    _migrar_cadastros_do_historico()


def _migrar_cadastros_do_historico():
    """Na 1ª vez que as tabelas de cadastro existirem vazias, recria os vínculos
    Categoria/Sub-Categoria/Transação a partir do que já foi usado nos lançamentos."""
    con = conectar()
    n_cat = con.execute("SELECT COUNT(*) FROM categorias").fetchone()[0]
    if n_cat > 0:
        con.close()
        return
    pares = con.execute(
        "SELECT DISTINCT Categoria, Sub_Categoria FROM registros"
        " WHERE Ano != 1900 AND Categoria != ''"
    ).fetchall()
    transacoes = con.execute(
        "SELECT DISTINCT Transacao FROM registros"
        " WHERE Ano != 1900 AND Transacao != ''"
    ).fetchall()
    cat_ids = {}
    for cat, sub in pares:
        if cat not in cat_ids:
            con.execute("INSERT OR IGNORE INTO categorias (nome) VALUES (?)", (cat,))
            cat_ids[cat] = con.execute(
                "SELECT id FROM categorias WHERE nome=?", (cat,)).fetchone()[0]
        if sub:
            con.execute(
                "INSERT OR IGNORE INTO subcategorias (nome, categoria_id) VALUES (?,?)",
                (sub, cat_ids[cat])
            )
    for (tr,) in transacoes:
        if tr:
            con.execute("INSERT OR IGNORE INTO transacoes (nome) VALUES (?)", (tr,))
    con.commit()
    con.close()


# ═══════════════════════════════════════════════════════════
#  CADASTROS: CATEGORIAS / SUB-CATEGORIAS / TRANSAÇÕES
# ═══════════════════════════════════════════════════════════

def listar_categorias():
    con = conectar()
    rows = con.execute("SELECT id, nome FROM categorias ORDER BY nome").fetchall()
    con.close()
    return rows


def id_categoria_por_nome(nome):
    con = conectar()
    row = con.execute("SELECT id FROM categorias WHERE nome=?", (nome,)).fetchone()
    con.close()
    return row[0] if row else None


def inserir_categoria(nome: str):
    con = conectar()
    try:
        con.execute("INSERT INTO categorias (nome) VALUES (?)", (nome.strip(),))
        con.commit()
        return True, ""
    except sqlite3.IntegrityError:
        return False, "Já existe uma categoria com esse nome."
    finally:
        con.close()


def renomear_categoria(cid: int, novo_nome: str):
    novo_nome = novo_nome.strip()
    con = conectar()
    old = con.execute("SELECT nome FROM categorias WHERE id=?", (cid,)).fetchone()[0]
    try:
        con.execute("UPDATE categorias SET nome=? WHERE id=?", (novo_nome, cid))
        con.execute("UPDATE registros SET Categoria=? WHERE Categoria=?", (novo_nome, old))
        con.commit()
        return True, ""
    except sqlite3.IntegrityError:
        con.rollback()
        return False, "Já existe uma categoria com esse nome."
    finally:
        con.close()


def excluir_categoria(cid: int):
    con = conectar()
    nome = con.execute("SELECT nome FROM categorias WHERE id=?", (cid,)).fetchone()[0]
    n_uso = con.execute(
        "SELECT COUNT(*) FROM registros WHERE Categoria=?", (nome,)).fetchone()[0]
    n_sub = con.execute(
        "SELECT COUNT(*) FROM subcategorias WHERE categoria_id=?", (cid,)).fetchone()[0]
    if n_uso:
        con.close()
        return False, f"Não é possível excluir: {n_uso} registro(s) usam esta categoria."
    if n_sub:
        con.close()
        return False, (f"Não é possível excluir: existem {n_sub} sub-categoria(s) "
                        f"cadastradas nesta categoria. Exclua-as primeiro.")
    con.execute("DELETE FROM categorias WHERE id=?", (cid,))
    con.commit()
    con.close()
    return True, ""


def listar_subcategorias(categoria_id: int):
    con = conectar()
    rows = con.execute(
        "SELECT id, nome FROM subcategorias WHERE categoria_id=? ORDER BY nome",
        (categoria_id,)).fetchall()
    con.close()
    return rows


def inserir_subcategoria(nome: str, categoria_id: int):
    con = conectar()
    try:
        con.execute(
            "INSERT INTO subcategorias (nome, categoria_id) VALUES (?,?)",
            (nome.strip(), categoria_id))
        con.commit()
        return True, ""
    except sqlite3.IntegrityError:
        return False, "Já existe uma sub-categoria com esse nome nesta categoria."
    finally:
        con.close()


def renomear_subcategoria(sid: int, novo_nome: str):
    novo_nome = novo_nome.strip()
    con = conectar()
    old, categoria_id = con.execute(
        "SELECT nome, categoria_id FROM subcategorias WHERE id=?", (sid,)).fetchone()
    cat_nome = con.execute(
        "SELECT nome FROM categorias WHERE id=?", (categoria_id,)).fetchone()[0]
    try:
        con.execute("UPDATE subcategorias SET nome=? WHERE id=?", (novo_nome, sid))
        con.execute(
            "UPDATE registros SET Sub_Categoria=? WHERE Sub_Categoria=? AND Categoria=?",
            (novo_nome, old, cat_nome))
        con.commit()
        return True, ""
    except sqlite3.IntegrityError:
        con.rollback()
        return False, "Já existe uma sub-categoria com esse nome nesta categoria."
    finally:
        con.close()


def excluir_subcategoria(sid: int):
    con = conectar()
    nome, categoria_id = con.execute(
        "SELECT nome, categoria_id FROM subcategorias WHERE id=?", (sid,)).fetchone()
    cat_nome = con.execute(
        "SELECT nome FROM categorias WHERE id=?", (categoria_id,)).fetchone()[0]
    n_uso = con.execute(
        "SELECT COUNT(*) FROM registros WHERE Sub_Categoria=? AND Categoria=?",
        (nome, cat_nome)).fetchone()[0]
    if n_uso:
        con.close()
        return False, f"Não é possível excluir: {n_uso} registro(s) usam esta sub-categoria."
    con.execute("DELETE FROM subcategorias WHERE id=?", (sid,))
    con.commit()
    con.close()
    return True, ""


def listar_transacoes():
    con = conectar()
    rows = con.execute("SELECT id, nome FROM transacoes ORDER BY nome").fetchall()
    con.close()
    return rows


def inserir_transacao(nome: str):
    con = conectar()
    try:
        con.execute("INSERT INTO transacoes (nome) VALUES (?)", (nome.strip(),))
        con.commit()
        return True, ""
    except sqlite3.IntegrityError:
        return False, "Já existe uma transação com esse nome."
    finally:
        con.close()


def renomear_transacao(tid: int, novo_nome: str):
    novo_nome = novo_nome.strip()
    con = conectar()
    old = con.execute("SELECT nome FROM transacoes WHERE id=?", (tid,)).fetchone()[0]
    try:
        con.execute("UPDATE transacoes SET nome=? WHERE id=?", (novo_nome, tid))
        con.execute("UPDATE registros SET Transacao=? WHERE Transacao=?", (novo_nome, old))
        con.commit()
        return True, ""
    except sqlite3.IntegrityError:
        con.rollback()
        return False, "Já existe uma transação com esse nome."
    finally:
        con.close()


def excluir_transacao(tid: int):
    con = conectar()
    nome = con.execute("SELECT nome FROM transacoes WHERE id=?", (tid,)).fetchone()[0]
    n_uso = con.execute(
        "SELECT COUNT(*) FROM registros WHERE Transacao=?", (nome,)).fetchone()[0]
    if n_uso:
        con.close()
        return False, f"Não é possível excluir: {n_uso} registro(s) usam esta transação."
    con.execute("DELETE FROM transacoes WHERE id=?", (tid,))
    con.commit()
    con.close()
    return True, ""


def _mes_ano(data_str: str):
    for fmt in ("%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y",
                "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
        try:
            d = datetime.datetime.strptime(data_str.strip(), fmt)
            return d.month, d.year
        except ValueError:
            pass
    return None, None


def _parse_data(data_str: str):
    """Converte a string de data para datetime; None se não reconhecer."""
    for fmt in ("%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y",
                "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
        try:
            return datetime.datetime.strptime(str(data_str).strip(), fmt)
        except ValueError:
            pass
    return None


def _normalizar_data(raw) -> str:
    """Padroniza a data importada para dd/mm/aaaa [hh:mm[:ss]].
    Planilhas Excel trazem datas como 2026-11-03 19:47:00; convertemos para
    o mesmo formato dos lançamentos digitados. Se não reconhecer, mantém."""
    txt = str(raw).strip()
    if txt.lower() in ("nan", "nat", "none"):
        return ""
    d = _parse_data(txt)
    if d is None:
        return txt
    if d.hour == d.minute == d.second == 0:
        return d.strftime("%d/%m/%Y")
    if d.second:
        return d.strftime("%d/%m/%Y %H:%M:%S")
    return d.strftime("%d/%m/%Y %H:%M")


def _parse_valor(raw) -> float:
    """Converte texto em número, aceitando tanto ',' quanto '.' como separador decimal."""
    s = re.sub(r"[R$\s]", "", str(raw).strip())
    if not s:
        return 0.0
    if "," in s and "." in s:
        if s.rindex(",") > s.rindex("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    else:
        s = s.replace(",", ".")
    return float(s)


def inserir(row: dict):
    mes, ano = _mes_ano(row.get("Data", ""))
    con = conectar()
    cur = con.execute(
        "INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor)"
        " VALUES (?,?,?,?,?,?,?,?)",
        (row["Data"], mes, ano, row["Categoria"], row["Sub_Categoria"],
         row["Transacao"], row["Descricao"], _parse_valor(row["Valor"]) if row["Valor"] else 0.0)
    )
    new_id = cur.lastrowid
    con.commit()
    con.close()
    return new_id


def atualizar(rid, row: dict):
    mes, ano = _mes_ano(row.get("Data", ""))
    con = conectar()
    con.execute(
        "UPDATE registros SET Data=?,Mes=?,Ano=?,Categoria=?,Sub_Categoria=?,"
        "Transacao=?,Descricao=?,Valor=? WHERE id=?",
        (row["Data"], mes, ano, row["Categoria"], row["Sub_Categoria"],
         row["Transacao"], row["Descricao"], _parse_valor(row["Valor"]) if row["Valor"] else 0.0, rid)
    )
    con.commit()
    con.close()


def _inserir_dummy(con):
    con.execute(
        "INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor)"
        " VALUES (?,?,?,?,?,?,?,?)",
        ("01/01/1900", 1, 1900, "", "", "", "", 0.0)
    )


def deletar(rid):
    con = conectar()
    con.execute("DELETE FROM registros WHERE id=?", (rid,))
    con.commit()
    cur = con.execute("SELECT COUNT(*) FROM registros")
    if cur.fetchone()[0] == 0:
        _inserir_dummy(con)
        con.commit()
    con.close()


def inserir_registro(tup):
    """Reinsere um registro completo preservando o id (usado no 'Desfazer' de
    uma exclusão). tup = (id, Data, Mes, Ano, Categoria, Sub_Categoria,
    Transacao, Descricao, Valor)."""
    con = conectar()
    con.execute(
        "INSERT OR REPLACE INTO registros "
        "(id,Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor)"
        " VALUES (?,?,?,?,?,?,?,?,?)", tup)
    con.commit()
    con.close()


def restaurar_registro(tup):
    """Restaura todos os campos de um registro existente (usado no 'Desfazer'
    de uma edição). Mesma ordem de tupla de inserir_registro."""
    con = conectar()
    con.execute(
        "UPDATE registros SET Data=?,Mes=?,Ano=?,Categoria=?,Sub_Categoria=?,"
        "Transacao=?,Descricao=?,Valor=? WHERE id=?",
        (tup[1], tup[2], tup[3], tup[4], tup[5], tup[6], tup[7], tup[8], tup[0]))
    con.commit()
    con.close()


def buscar_todos():
    con = conectar()
    cur = con.execute("SELECT * FROM registros ORDER BY Data")
    rows = cur.fetchall()
    cols = [d[0] for d in cur.description]
    con.close()
    return cols, rows


def buscar_ultimo_registro():
    """Retorna o registro real (não dummy) mais recentemente inserido, ou None."""
    con = conectar()
    cur = con.execute(
        "SELECT Data,Categoria,Sub_Categoria,Transacao FROM registros"
        " WHERE Ano != 1900 ORDER BY id DESC LIMIT 1")
    row = cur.fetchone()
    con.close()
    if not row:
        return None
    return {"Data": row[0], "Categoria": row[1], "Sub_Categoria": row[2], "Transacao": row[3]}


def apagar_banco():
    con = conectar()
    con.execute("DELETE FROM registros")
    _inserir_dummy(con)
    con.commit()
    con.close()


def fazer_backup_automatico():
    """Copia o banco para a pasta de backups automáticos (se ligado nas
    Configurações), mantendo apenas os 10 arquivos mais recentes. É silencioso
    e nunca lança exceção — não pode impedir o fechamento do programa."""
    try:
        cfg = cfg_load()
        if not cfg.get("backup_auto"):
            return
        if not os.path.isfile(DB_PATH):
            return
        pasta = cfg.get("backup_auto_dir") or os.path.join(
            os.path.dirname(DB_PATH), "backups")
        os.makedirs(pasta, exist_ok=True)
        base = f"backup_auto_{datetime.datetime.now():%Y%m%d_%H%M%S}"
        destino = os.path.join(pasta, base + ".db")
        # garante nome único: se já houver um backup no mesmo segundo, acrescenta
        # um sufixo (_2, _3...) em vez de sobrescrever
        n = 2
        while os.path.exists(destino):
            destino = os.path.join(pasta, f"{base}_{n}.db")
            n += 1
        shutil.copy2(DB_PATH, destino)
        # rotação: mantém só os 10 mais recentes. Ordena pelo NOME (que contém
        # a data/hora), e não pela data de modificação do arquivo — copy2 copia
        # a data do banco de origem, deixando os backups com datas iguais, o que
        # tornaria a ordenação por data não-confiável.
        arquivos = sorted(
            (f for f in os.listdir(pasta)
             if f.startswith("backup_auto_") and f.endswith(".db")),
            reverse=True)
        for antigo in arquivos[10:]:
            try:
                os.remove(os.path.join(pasta, antigo))
            except OSError:
                pass
    except Exception:
        pass


class _ResolvedorCadastros:
    """Resolve Categoria/Sub-Categoria/Transação durante a importação:
    se já existir um cadastro com a mesma grafia (ignorando maiúsculas/minúsculas
    e acentuação via casefold), reaproveita a grafia já cadastrada; caso contrário,
    cria um novo cadastro com o texto exatamente como veio na importação."""

    def __init__(self, con):
        self.con = con
        self._cat_cf = {}      # casefold(nome) -> (id, nome canônico)
        self._sub_cf = {}      # (categoria_id, casefold(nome)) -> nome canônico
        self._tran_cf = {}     # casefold(nome) -> nome canônico
        for cid, nome in con.execute("SELECT id, nome FROM categorias"):
            self._cat_cf[nome.casefold()] = (cid, nome)
        for nome, cid in con.execute("SELECT nome, categoria_id FROM subcategorias"):
            self._sub_cf[(cid, nome.casefold())] = nome
        for (nome,) in con.execute("SELECT nome FROM transacoes"):
            self._tran_cf[nome.casefold()] = nome

    def categoria(self, nome: str):
        nome = nome.strip()
        if not nome:
            return "", None
        key = nome.casefold()
        if key in self._cat_cf:
            cid, canonico = self._cat_cf[key]
            return canonico, cid
        cur = self.con.execute("INSERT INTO categorias (nome) VALUES (?)", (nome,))
        cid = cur.lastrowid
        self._cat_cf[key] = (cid, nome)
        return nome, cid

    def subcategoria(self, nome: str, categoria_id):
        nome = nome.strip()
        if not nome or categoria_id is None:
            return nome
        key = (categoria_id, nome.casefold())
        if key in self._sub_cf:
            return self._sub_cf[key]
        self.con.execute(
            "INSERT INTO subcategorias (nome, categoria_id) VALUES (?,?)",
            (nome, categoria_id))
        self._sub_cf[key] = nome
        return nome

    def transacao(self, nome: str):
        nome = nome.strip()
        if not nome:
            return ""
        key = nome.casefold()
        if key in self._tran_cf:
            return self._tran_cf[key]
        self.con.execute("INSERT INTO transacoes (nome) VALUES (?)", (nome,))
        self._tran_cf[key] = nome
        return nome


def _celula(v) -> str:
    """Texto de uma célula da planilha. Célula vazia (o pandas entrega NaN
    ou None) vira "", e não o texto "nan"."""
    if v is None or (isinstance(v, float) and v != v):
        return ""
    return str(v).strip()


def importar_df(df, modo: str) -> int:
    """Grava os lançamentos da planilha e devolve quantos entraram. Linhas
    em branco são puladas; planilha sem nenhum lançamento dá ValueError
    (antes de apagar qualquer coisa no modo "sobrescrever")."""
    col_map = {str(c).lower().strip(): c for c in df.columns}

    def get(*names):
        for name in names:
            key = name.lower().strip()
            if key in col_map:
                return col_map[key]
        prefix = names[0].lower().strip()
        for k, v in col_map.items():
            if k.startswith(prefix):
                return v
        return None

    col_data  = get("data e hora", "data")
    col_cat   = get("categoria")
    col_sub   = get("sub_categoria", "sub-categoria", "subcategoria")
    col_tran  = get("transação", "transacao", "transação")
    col_desc  = get("descrição", "descricao", "descrição")
    col_valor = get("valor")
    cols = (col_data, col_cat, col_sub, col_tran, col_desc, col_valor)

    linhas = []
    for _, r in df.iterrows():
        data_raw, cat_raw, sub_raw, tran_raw, desc, valor_raw = (
            _celula(r[c]) if c is not None else "" for c in cols)
        if not any((data_raw, cat_raw, sub_raw, tran_raw, desc, valor_raw)):
            continue                      # linha em branco
        try:
            valor = _parse_valor(valor_raw) if valor_raw else 0.0
        except ValueError:
            valor = 0.0
        data_val = _normalizar_data(data_raw) if data_raw else ""
        linhas.append((data_val, cat_raw, sub_raw, tran_raw, desc, valor))
    if not linhas:
        raise ValueError("A planilha não tem lançamentos para importar.")

    con = conectar()
    try:
        if modo == "sobrescrever":
            # recomeça do zero: os lançamentos e também as Categorias, Sub-Categorias e
            # Transações cadastradas saem da planilha, com a grafia dela (senão uma
            # grafia antiga, como "ALIMENTAÇÃO", voltaria no lugar da corrigida)
            for tabela in ("registros", "subcategorias", "categorias", "transacoes"):
                con.execute(f"DELETE FROM {tabela}")
            _inserir_dummy(con)
        resolvedor = _ResolvedorCadastros(con)
        for data_val, cat_raw, sub_raw, tran_raw, desc, valor in linhas:
            mes, ano = _mes_ano(data_val)
            cat_final, cat_id = resolvedor.categoria(cat_raw)
            sub_final = resolvedor.subcategoria(sub_raw, cat_id)
            tran_final = resolvedor.transacao(tran_raw)
            con.execute(
                "INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (data_val, mes, ano, cat_final, sub_final, tran_final, desc, valor)
            )
        con.commit()        # tudo de uma vez: se der erro no meio, a base fica como estava
    finally:
        con.close()
    return len(linhas)


# Planilha modelo para importação (botão "Baixar planilha modelo" da aba
# Importar). A versão web usa uma cópia pronta, web/modelo_importacao.xlsx,
# gerada por esta mesma função.
MODELO_COLUNAS = ["Data", "Categoria", "Sub-Categoria", "Transação", "Descrição", "Valor"]
MODELO_LARGURAS = [18, 16, 18, 13, 28, 13]
MODELO_EXEMPLOS = [
    (datetime.datetime(2026, 12, 5), "Renda", "Salário", "Pix", "Salário de dezembro", 5000.00),
    (datetime.datetime(2026, 12, 6, 8, 15), "Alimentação", "Padaria", "Débito", "Pão e leite", -18.50),
    (datetime.datetime(2026, 12, 8), "Casa", "Condomínio", "Boleto", "Condomínio de dezembro", -650.00),
    (datetime.datetime(2026, 12, 10), "Transporte", "", "Crédito", "Combustível", -200.00),
]
MODELO_INSTRUCOES = [
    "1. Digite (ou cole) os lançamentos na aba Lançamentos, um por linha, a partir da linha 2.",
    "    Não mude os nomes das colunas.",
    "2. Data: dd/mm/aaaa (ex.: 05/12/2026). Com a hora: dd/mm/aaaa hh:mm (ex.: 06/12/2026 08:15).",
    "3. Valor: negativo para saída (ex.: -350,90) e positivo para entrada (ex.: 5000).",
    "4. Categoria, Sub-Categoria, Transação e Descrição podem ficar em branco.",
    "    Nomes que ainda não existem são cadastrados sozinhos.",
    "5. Só a aba Lançamentos é importada: os exemplos abaixo não entram.",
    "6. Para importar: no programa do computador, aba Importar; na versão web, aba Arquivo.",
]


def gerar_modelo_importacao(path: str):
    """Salva a planilha modelo: aba "Lançamentos" só com o cabeçalho (é a
    que a importação lê, por ser a primeira) e aba "Como preencher" com as
    instruções e alguns exemplos."""
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter

    def cabecalho(ws, linha):
        for c, h in enumerate(MODELO_COLUNAS, 1):
            cell = ws.cell(row=linha, column=c, value=h)
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="4472C4")
            cell.alignment = Alignment(horizontal="center")

    def larguras(ws):
        for i, w in enumerate(MODELO_LARGURAS):
            ws.column_dimensions[get_column_letter(i + 1)].width = w
        # impressão: paisagem, cabendo na largura da folha
        ws.page_setup.orientation = "landscape"
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0

    wb = openpyxl.Workbook()
    wb.properties.creator = "Fluxo de Caixa"
    ws = wb.active
    ws.title = "Lançamentos"
    cabecalho(ws, 1)
    larguras(ws)
    ws.freeze_panes = "A2"

    ins = wb.create_sheet("Como preencher")
    ins.cell(row=1, column=1, value="Como preencher a planilha de importação do Fluxo de Caixa").font = Font(bold=True, size=14)
    for i, texto in enumerate(MODELO_INSTRUCOES, 3):
        ins.cell(row=i, column=1, value=texto)
    lin = 3 + len(MODELO_INSTRUCOES) + 1
    ins.cell(row=lin, column=1, value="Exemplos:").font = Font(bold=True)
    cabecalho(ins, lin + 1)
    for r, ex in enumerate(MODELO_EXEMPLOS, lin + 2):
        for c, val in enumerate(ex, 1):
            cell = ins.cell(row=r, column=c, value=val if val != "" else None)
            if c == 1:
                cell.number_format = "dd/mm/yyyy hh:mm" if val.hour or val.minute else "dd/mm/yyyy"
                cell.alignment = Alignment(horizontal="left")
            elif c == 6:
                cell.number_format = "#,##0.00"
    larguras(ins)
    wb.save(path)


# ═══════════════════════════════════════════════════════════
#  BUSCAR NO BANCO (Open Finance pelo Pluggy)
#  O Pluggy Passport é grátis para a pessoa ler as PRÓPRIAS contas. Lá, em
#  "Acesso via API", ela cria um acesso e cola aqui o Client ID, o Client
#  Secret e o Item ID de cada banco. O programa fala direto com o Pluggy:
#  os extratos não passam por nenhum outro lugar.
# ═══════════════════════════════════════════════════════════

# endereço da API (FLUXO_PLUGGY_URL só nos testes, com um Pluggy simulado)
PLUGGY_URL = os.environ.get("FLUXO_PLUGGY_URL", "https://api.pluggy.ai").rstrip("/")
PLUGGY_PASSPORT = "https://passport.pluggy.ai/acesso-api"
# códigos do acesso, o que já foi trazido e o que a pessoa ensinou ao conferir
PLUGGY_PATH = None      # None: na pasta do programa (veja _pluggy_path)


def _pluggy_path() -> str:
    """O pluggy.json fica na pasta do programa, separado da base: se o dados.db vai
    para a nuvem, os códigos do banco não vão junto (a não ser que você ponha o
    programa na mesma pasta)."""
    if PLUGGY_PATH:
        return PLUGGY_PATH
    return os.path.join(_app_dir(), "pluggy.json")


def _mesmo_arquivo(a, b) -> bool:
    return os.path.normcase(os.path.abspath(a)) == os.path.normcase(os.path.abspath(b))


def _tem_programa(pasta) -> bool:
    try:
        return any(f.lower().endswith(".exe") or f.lower() == "tabela_dinamica.py"
                   for f in os.listdir(pasta))
    except OSError:
        return True


def _pluggy_junto_da_base():
    """O pluggy.json que uma versão de teste levou para a pasta do dados.db, ou None.
    Se naquela pasta também há um programa, o arquivo é dele: não se mexe."""
    if PLUGGY_PATH:
        return None
    pasta = os.path.dirname(os.path.abspath(DB_PATH))
    caminho = os.path.join(pasta, "pluggy.json")
    if (_mesmo_arquivo(caminho, _pluggy_path()) or not os.path.isfile(caminho)
            or _tem_programa(pasta)):
        return None
    return caminho


def trazer_pluggy_de_volta_para_o_programa():
    """Traz de volta para a pasta do programa (uma vez) o pluggy.json que estava
    junto do dados.db."""
    junto = _pluggy_junto_da_base()
    if not junto or os.path.exists(_pluggy_path()):
        return
    try:
        shutil.move(junto, _pluggy_path())
    except OSError:
        pass                    # pluggy_load continua lendo de lá; a gravação vem para cá
_PLUGGY_GUARDA_DIAS = 550       # depois disso, esquece quais lançamentos já trouxe


def _pluggy_decifrar(protegido, base) -> dict:
    bruto = base64.b64decode(protegido["dados"])
    d = json.loads(AESGCM(base.chave).decrypt(bruto[:12], bruto[12:], _AAD_PLUGGY).decode("utf-8"))
    return d if isinstance(d, dict) else {}


def _pluggy_cru():
    """O conteúdo do pluggy.json como está no disco (ou {})."""
    try:
        caminho = _pluggy_path()
        if not os.path.exists(caminho):
            caminho = _pluggy_junto_da_base() or caminho
        with open(caminho, "r", encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def pluggy_de_outra_base() -> bool:
    """O pluggy.json está embaralhado com a chave de outra base protegida."""
    p = _pluggy_cru().get("protegido")
    return bool(p) and (_BASE is None or p.get("base") != _BASE.id)


def pluggy_load() -> dict:
    d = _pluggy_cru()
    p = d.get("protegido")
    if not p:
        return d
    if _BASE is None or p.get("base") != _BASE.id:
        return {}                   # é de outra base protegida (veja pluggy_de_outra_base)
    try:
        return _pluggy_decifrar(p, _BASE)
    except Exception:
        return {}


def _gravar_json(caminho, conteudo):
    tmp = caminho + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(conteudo, f, ensure_ascii=False, indent=1)
    os.replace(tmp, caminho)


def pluggy_save(estado: dict, mesma_base=False):
    """`mesma_base`: a base foi protegida de novo em outro aparelho (outra chave, o mesmo
    dados.db): o pluggy.json passa para a chave nova."""
    if not mesma_base and pluggy_de_outra_base():
        raise ErroPluggy("O Buscar no banco deste programa está guardado com a senha de outra "
                         "base protegida. Abra aquela base para usá-lo.")
    caminho = _pluggy_path()
    existia = os.path.exists(caminho)
    conteudo = estado
    if _BASE is not None:           # com a base protegida, o pluggy.json vai embaralhado junto
        iv = secrets.token_bytes(12)
        cifra = AESGCM(_BASE.chave).encrypt(
            iv, json.dumps(estado, ensure_ascii=False).encode("utf-8"), _AAD_PLUGGY)
        conteudo = {"protegido": {"base": _BASE.id, "dados": _b64(iv + cifra)}}
    _gravar_json(caminho, conteudo)
    junto = None if existia else _pluggy_junto_da_base()
    if junto:
        try:
            os.remove(junto)    # era dele que vinha o que acabou de ser gravado aqui
        except OSError:
            pass


_PLUGGY_APRENDIDO = ("aprendido", "aprendido_cat", "aprendido_tran")


def pluggy_quanto_aprendeu(estado: dict) -> int:
    return len(estado.get("aprendido") or {}) + len(estado.get("aprendido_cat") or {})


def pluggy_esquecer_aprendido():
    """Apaga o que foi aprendido nas buscas (categorias por descrição, por categoria
    do banco e as grafias de Transação). A conexão e o histórico do que já veio ficam."""
    estado = pluggy_load()
    if any(estado.get(k) for k in _PLUGGY_APRENDIDO):
        for k in _PLUGGY_APRENDIDO:
            estado.pop(k, None)
        pluggy_save(estado)


def pluggy_configurado(estado: dict) -> bool:
    return bool(estado.get("client_id") and estado.get("itens")
                and (estado.get("segredos") or estado.get("client_secret")))


def _quem_sou() -> str:
    """Este usuário do Windows neste computador: o Client Secret protegido só abre nele.
    Com o pluggy.json junto da base (numa pasta da nuvem, por exemplo), cada
    computador guarda o seu, sem um apagar o do outro."""
    try:
        usuario = getpass.getuser()
    except Exception:
        usuario = ""
    return f"{_nome_do_computador()}/{usuario}"


def _segredo_daqui(estado) -> str:
    return (estado.get("segredos") or {}).get(_quem_sou()) or estado.get("client_secret", "")


def _segredo_abre_aqui(estado) -> bool:
    try:
        return bool(_segredo_daqui(estado)) and bool(abrir_segredo(_segredo_daqui(estado)))
    except Exception:
        return False


def guardar_segredo(estado, segredo: str):
    """Guarda o Client Secret deste computador (protegido pelo Windows)."""
    estado.setdefault("segredos", {})[_quem_sou()] = proteger_segredo(segredo)
    antigo = estado.get("client_secret")
    if antigo:              # do jeito antigo (um só para todos): sai, se era deste computador
        try:
            abrir_segredo(antigo)
            estado.pop("client_secret", None)
        except Exception:
            pass


def _dpapi(dados: bytes, abrir: bool) -> bytes:
    """Cifra (ou abre) com a proteção de dados do Windows: só o mesmo usuário
    do Windows, neste computador, consegue abrir o que foi cifrado."""
    import ctypes
    from ctypes import wintypes

    class _Blob(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    buf = ctypes.create_string_buffer(dados, len(dados))
    entrada = _Blob(len(dados), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
    saida = _Blob()
    crypt32 = ctypes.windll.crypt32
    fn = crypt32.CryptUnprotectData if abrir else crypt32.CryptProtectData
    # (dados, descrição, entropia, reservado, aviso, 0x01 = sem janelas, resultado)
    if not fn(ctypes.byref(entrada), None, None, None, None, 0x01, ctypes.byref(saida)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(saida.pbData, saida.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(saida.pbData)


def proteger_segredo(texto: str) -> str:
    dados = texto.encode("utf-8")
    if os.name == "nt":
        return "dpapi:" + base64.b64encode(_dpapi(dados, False)).decode("ascii")
    # fora do Windows (só nos testes) fica apenas disfarçado
    return "b64:" + base64.b64encode(dados).decode("ascii")


def abrir_segredo(guardado: str) -> str:
    tipo, _, resto = (guardado or "").partition(":")
    bruto = base64.b64decode(resto.encode("ascii"))
    if tipo == "dpapi":
        bruto = _dpapi(bruto, True)
    elif tipo != "b64":
        raise ValueError("o Client Secret está guardado num formato desconhecido")
    return bruto.decode("utf-8")


class ErroPluggy(Exception):
    """Erro já explicado em português, para mostrar na tela."""

    def __init__(self, texto, codigo=None, login=False, rede=False):
        super().__init__(texto)
        self.codigo = codigo
        self.login = login          # o Pluggy recusou o Client ID / Client Secret
        self.rede = rede            # nem chegou ao Pluggy (internet)


class ClientePluggy:
    """Fala com a API do Pluggy (só leitura: contas e lançamentos)."""

    def __init__(self, client_id, client_secret, url=None, espera=40):
        self.client_id = client_id.strip()
        self.client_secret = client_secret.strip()
        self.url = (url or PLUGGY_URL).rstrip("/")
        self.espera = espera
        self._chave, self._chave_em = None, 0.0

    def _chave_api(self):
        if self._chave and time.time() - self._chave_em < 100 * 60:   # a chave vale 2 horas
            return self._chave
        r = self._pedir("POST", "auth", corpo={"clientId": self.client_id,
                                               "clientSecret": self.client_secret}, chave=False)
        chave = r.get("apiKey") if isinstance(r, dict) else None
        if not chave:
            raise ErroPluggy("O Pluggy não devolveu a chave de acesso. Tente de novo daqui a pouco.")
        self._chave, self._chave_em = chave, time.time()
        return chave

    def _pedir(self, metodo, caminho, params=None, corpo=None, chave=True):
        url = f"{self.url}/{caminho}"
        if params:
            url += "?" + urllib.parse.urlencode(
                {k: v for k, v in params.items() if v not in (None, "")})
        cab = {"Accept": "application/json", "User-Agent": "FluxoDeCaixa"}
        dados = None
        if corpo is not None:
            dados = json.dumps(corpo).encode("utf-8")
            cab["Content-Type"] = "application/json"
        if chave:
            cab["X-API-KEY"] = self._chave_api()
        req = urllib.request.Request(url, data=dados, headers=cab, method=metodo)
        try:
            with urllib.request.urlopen(req, timeout=self.espera) as r:
                txt = r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            try:
                info = json.loads(e.read().decode("utf-8") or "{}")
            except Exception:
                info = {}
            if not isinstance(info, dict):
                info = {}
            raise ErroPluggy(self._explicar(e.code, info, caminho), e.code,
                             login=(caminho == "auth")) from None
        except (urllib.error.URLError, OSError):     # sem internet, demorou demais...
            raise ErroPluggy("Não consegui falar com o Pluggy. Confira se a internet "
                             "está funcionando e tente de novo.", rede=True) from None
        try:
            return json.loads(txt) if txt.strip() else {}
        except ValueError:
            raise ErroPluggy("O Pluggy mandou uma resposta que o programa não entendeu.") from None

    @staticmethod
    def _explicar(codigo, info, caminho):
        cod = str(info.get("codeDescription") or info.get("code") or "").upper()
        msg = str(info.get("message") or "").strip()
        if caminho == "auth":
            if "EXPIRED" in cod:
                return ("O Client Secret venceu. No Pluggy Passport (Acesso via API), clique "
                        "em Gerar novo secret e cole o novo Client Secret em Configurar….")
            if codigo in (400, 401, 403):
                return ("O Pluggy não aceitou o Client ID ou o Client Secret. Confira se "
                        "copiou os dois certinho, do mesmo acesso (Pluggy Passport, Acesso via "
                        "API). Se não tiver mais o Client Secret, clique lá em Gerar novo secret.")
        if codigo == 401:
            return "O Pluggy recusou a chave de acesso. Tente buscar de novo."
        if codigo == 403:
            return ("O Pluggy não deixou ler esta conexão. Confira, no Pluggy Passport "
                    "(Acesso via API), se este banco está compartilhado no seu acesso.")
        if codigo == 404:
            return "O Pluggy não achou esta conexão. Confira o Item ID (cada banco tem o seu)."
        if codigo == 429:
            return "Foram muitas consultas seguidas. Espere um minuto e tente de novo."
        if codigo >= 500:
            return "O Pluggy está com problema agora. Tente de novo mais tarde."
        return f"O Pluggy respondeu com um erro ({codigo}){': ' + msg if msg else ''}."

    def item(self, item_id):
        return self._pedir("GET", f"items/{urllib.parse.quote(item_id, safe='')}")

    def contas(self, item_id):
        r = self._pedir("GET", "accounts", {"itemId": item_id})
        return [c for c in (r.get("results") or []) if isinstance(c, dict)]

    def lancamentos(self, conta_id, desde: datetime.date):
        """Todos os lançamentos da conta a partir de `desde` (página por página)."""
        try:
            return self._lancamentos_v2(conta_id, desde)
        except ErroPluggy as e:
            if e.codigo != 404:
                raise
        return self._lancamentos_v1(conta_id, desde)     # API antiga, por número de página

    def _lancamentos_v2(self, conta_id, desde):
        params = {"accountId": conta_id, "dateFrom": desde.isoformat()}
        todos = []
        for _ in range(500):                             # trava de segurança
            r = self._pedir("GET", "v2/transactions", params)
            todos.extend(t for t in (r.get("results") or []) if isinstance(t, dict))
            prox = r.get("next")
            depois = urllib.parse.parse_qs(urllib.parse.urlsplit(prox).query).get("after") \
                if prox else None
            if not depois:
                break
            params = {**params, "after": depois[0]}
        return todos

    def _lancamentos_v1(self, conta_id, desde):
        todos, pagina = [], 1
        while pagina <= 500:
            r = self._pedir("GET", "transactions", {"accountId": conta_id,
                            "from": desde.isoformat(), "pageSize": 500, "page": pagina})
            todos.extend(t for t in (r.get("results") or []) if isinstance(t, dict))
            if pagina >= int(r.get("totalPages") or 1):
                break
            pagina += 1
        return todos


def _sem_acento(txt) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", str(txt))
                   if unicodedata.category(c) != "Mn")


def _chave_descricao(txt) -> str:
    """A descrição sem números, acentos e pontuação, para reconhecer o mesmo
    lançamento de outros meses: "PIX enviado 05/12 Padaria" -> "pix enviado padaria"."""
    t = re.sub(r"[^a-z]+", " ", _sem_acento(txt).casefold())
    return " ".join(t.split())


def _data_pluggy(valor):
    """Data do Pluggy ("2026-12-05T03:00:00.000Z") no horário de Brasília.
    Meia-noite em UTC quer dizer "só o dia", sem horário."""
    txt = str(valor or "").strip()
    if not txt:
        return None
    try:
        d = datetime.datetime.fromisoformat(txt.replace("Z", "+00:00"))
    except ValueError:
        try:
            return datetime.datetime.strptime(txt[:10], "%Y-%m-%d")
        except ValueError:
            return None
    if d.tzinfo is None:
        return d
    utc = d.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    if (utc.hour, utc.minute, utc.second) == (0, 0, 0):
        return utc
    return utc - datetime.timedelta(hours=3)   # Brasília (sem horário de verão desde 2019)


def _somar_meses(d, n):
    m = d.month - 1 + n
    ano, mes = d.year + m // 12, m % 12 + 1
    return d.replace(year=ano, month=mes, day=min(d.day, calendar.monthrange(ano, mes)[1]))


def _texto_data(d) -> str:
    if d is None:
        return ""
    return d.strftime("%d/%m/%Y") if (d.hour, d.minute) == (0, 0) else d.strftime("%d/%m/%Y %H:%M")


# As categorias do Pluggy vêm em inglês: as mais comuns, em português
_CATEGORIAS_PLUGGY = {
    "income": "Renda", "salary": "Salário", "retirement": "Aposentadoria",
    "government aid": "Auxílio do governo", "non-recurring income": "Renda eventual",
    "loans and financing": "Empréstimos e financiamentos", "loans": "Empréstimos",
    "financing": "Financiamento", "investments": "Investimentos",
    "automatic investment": "Investimento automático", "fixed income": "Renda fixa",
    "mutual funds": "Fundos", "variable income": "Renda variável",
    "proceeds interests and dividends": "Rendimentos e dividendos", "pension": "Previdência",
    "same person transfer": "Transferência entre contas próprias",
    "same person transfer - pix": "Pix entre contas próprias",
    "same person transfer - ted": "TED entre contas próprias",
    "transfers": "Transferências", "transfer - pix": "Pix", "transfer - ted": "TED",
    "transfer - doc": "DOC", "transfer - bank slip": "Boleto", "transfer - cash": "Dinheiro",
    "transfer - internal": "Transferência interna", "third party transfers": "Transferência para terceiros",
    "credit card payment": "Pagamento de cartão de crédito",
    "services": "Serviços", "telecommunications": "Telecomunicações", "internet": "Internet",
    "mobile": "Celular", "tv": "TV", "education": "Educação", "school": "Escola",
    "university": "Faculdade", "online courses": "Cursos on-line",
    "wellness and fitness": "Bem-estar e academia", "gyms and fitness centers": "Academia",
    "shopping": "Compras", "online shopping": "Compras on-line", "electronics": "Eletrônicos",
    "clothing": "Roupas", "pet supplies and vet": "Pet e veterinário", "bookstore": "Livraria",
    "digital services": "Serviços digitais", "video streaming": "Streaming de vídeo",
    "music streaming": "Streaming de música", "groceries": "Supermercado",
    "food and drinks": "Alimentação", "eating out": "Restaurantes", "food delivery": "Delivery",
    "travel": "Viagem", "airport and airlines": "Passagens aéreas", "accomodation": "Hospedagem",
    "accommodation": "Hospedagem", "donations": "Doações", "gambling": "Apostas",
    "lottery": "Loteria", "taxes": "Impostos", "income taxes": "Imposto de renda",
    "tax on financial operations": "IOF", "bank fees": "Tarifas bancárias",
    "account fees": "Tarifa da conta", "credit card fees": "Tarifas do cartão",
    "housing": "Moradia", "rent": "Aluguel", "utilities": "Contas da casa", "water": "Água",
    "electricity": "Energia elétrica", "gas": "Gás", "houseware": "Casa",
    "urban land and building tax": "IPTU", "healthcare": "Saúde", "dentist": "Dentista",
    "pharmacy": "Farmácia", "optometry": "Ótica", "hospital clinics and labs": "Hospitais e exames",
    "transportation": "Transporte", "taxi and ride-hailing": "Táxi e aplicativos",
    "public transportation": "Transporte público", "car rental": "Aluguel de carro",
    "automotive": "Veículo", "gas stations": "Combustível", "parking": "Estacionamento",
    "tolls and in vehicle payment": "Pedágio", "vehicle maintenance": "Manutenção do veículo",
    "vehicle ownership taxes and fees": "IPVA e taxas do veículo", "traffic tickets": "Multas",
    "insurance": "Seguros", "life insurance": "Seguro de vida", "health insurance": "Plano de saúde",
    "vehicle insurance": "Seguro do veículo", "home insurance": "Seguro da casa",
    "leisure": "Lazer", "tickets": "Ingressos", "cinema, theater and concerts": "Cinema, teatro e shows",
    "other": "Outros",
}


def _traduzir_categoria(cat) -> str:
    cat = str(cat or "").strip()
    return _CATEGORIAS_PLUGGY.get(cat.casefold(), cat)


def _contraparte(t) -> str:
    """Quem recebeu ou mandou o dinheiro (loja, pessoa do Pix...), se o banco informar."""
    loja = t.get("merchant") or {}
    nome = loja.get("name") or loja.get("businessName")
    if not nome:
        pgto = t.get("paymentData") or {}
        lado = pgto.get("receiver") if str(t.get("type")).upper() == "DEBIT" else pgto.get("payer")
        nome = (lado or {}).get("name")
    return " ".join(str(nome or "").split())


def _transacao_sugerida(t, cartao) -> str:
    if cartao:
        return "Crédito"
    pgto = t.get("paymentData") or {}
    pistas = _sem_acento(" ".join(str(x or "") for x in (
        pgto.get("paymentMethod"), t.get("operationType"),
        t.get("description"), t.get("category")))).upper()
    if "PIX" in pistas:
        return "Pix"
    if "BOLETO" in pistas or "TITULO" in pistas:
        return "Boleto"
    if re.search(r"\b(TED|DOC|TEF|TRANSF\w*)\b", pistas):
        return "Transferência"
    if str(t.get("type")).upper() == "DEBIT":
        return "Débito"
    return ""


def _eh_pagamento_de_fatura(t, cartao, valor) -> bool:
    """O pagamento da fatura do cartão: as compras já são lançadas uma a uma,
    então gravar o pagamento contaria o gasto duas vezes."""
    cat = _sem_acento(t.get("category") or "").casefold()
    if any(p in cat for p in ("credit card payment", "pagamento de cartao", "pagamento de fatura")):
        return True
    desc = _sem_acento(t.get("description") or "").upper()
    if cartao:      # no cartão: entrada que não é estorno = pagamento da fatura
        return valor > 0 and "ESTORNO" not in desc and bool(re.search(r"\bPAG|\bPGTO", desc))
    if "FATURA" in desc and "CART" in desc:       # "PAG FATURA ITAU CARTAO"
        return True
    return bool(re.search(r"\b(PAG\w*|PGTO)\s+(DE\s+|DO\s+)?CART(AO|OES)?\b", desc))


def converter_lancamento(t: dict, conta: dict, banco: str):
    """Um lançamento do Pluggy -> uma linha para conferir. None se ainda está
    pendente (volta na próxima busca, já confirmado pelo banco)."""
    if str(t.get("status") or "POSTED").upper() == "PENDING":
        return None
    cartao = str(conta.get("type") or "").upper() == "CREDIT"
    bruto = t.get("amountInAccountCurrency")
    if bruto is None:
        bruto = t.get("amount")
    try:
        bruto = float(bruto)
    except (TypeError, ValueError):
        return None
    if cartao:          # no cartão, compra vem positiva e pagamento negativo
        valor = -bruto
    else:
        valor = abs(bruto) if str(t.get("type")).upper() == "CREDIT" else -abs(bruto)
    valor = round(valor, 2) + 0.0     # + 0.0: sem "-0,00"
    d = _data_pluggy(t.get("date"))
    desc = " ".join(str(t.get("description") or t.get("descriptionRaw") or "").split())
    quem = _contraparte(t)
    if quem and _chave_descricao(quem) not in _chave_descricao(desc):
        desc = f"{desc} – {quem}" if desc else quem
    chave = _chave_descricao(desc)
    meta = t.get("creditCardMetadata") or {}
    try:
        n, total = int(meta.get("installmentNumber") or 0), int(meta.get("totalInstallments") or 0)
    except (TypeError, ValueError):
        n = total = 0
    if cartao and n >= 1 and total > 1:     # parcela: no mês em que cai na fatura
        base = _data_pluggy(meta.get("purchaseDate")) or d
        if base:
            d = _somar_meses(base, n - 1)
        desc += f" ({n}/{total})"
    return {
        "id": str(t.get("id") or ""),
        "Data": _texto_data(d),
        "Banco": banco,
        "Descricao": desc,
        "Valor": valor,
        "Transacao": _transacao_sugerida(t, cartao),
        # Pix, Boleto, Transferência e o Crédito do cartão o banco diz; "Débito" (só por
        # ser saída) e o vazio são palpites: a sua base sabe melhor
        "tran_certa": cartao or _transacao_sugerida(t, cartao) not in ("", "Débito"),
        "cat_banco": _traduzir_categoria(t.get("category")),
        "chave": chave,
        "fatura": _eh_pagamento_de_fatura(t, cartao, valor),
        "parcela": cartao and n >= 1 and total > 1,
    }


def _nome_banco(info_item, conta, contas):
    banco = str((info_item.get("connector") or {}).get("name") or "").strip()
    nome = banco or str(conta.get("marketingName") or conta.get("name") or "Banco").strip()
    if str(conta.get("type") or "").upper() == "CREDIT":
        return f"{nome} (cartão)"
    if sum(1 for c in contas if str(c.get("type") or "").upper() != "CREDIT") > 1:
        extra = conta.get("name") or conta.get("number") or ""
        if extra and extra != nome:
            return f"{nome} ({extra})"
    return nome


def _segredo_guardado(estado):
    try:
        return abrir_segredo(_segredo_daqui(estado))
    except Exception:
        raise ErroPluggy("Não consegui abrir o Client Secret guardado: ele só abre no mesmo "
                         "computador e usuário do Windows em que foi colado. Se esta base "
                         "também é usada em outro computador, cada um precisa colar o seu uma "
                         "vez: clique em Configurar… e cole o Client Secret.") from None


_SEM_CONTAS = ("nenhuma conta. Confira se o Client ID e o Client Secret são os que aparecem "
               "no Pluggy Passport, em Acesso via API: os do painel de desenvolvedor do Pluggy "
               "não enxergam as conexões do Passport.")


def testar_pluggy(estado: dict, segredo: str):
    """(fora da tela) Confere o acesso: para cada Item ID, o banco e as contas.
    Devolve [(item_id, banco, contas ou o erro, deu_certo)]."""
    cli = ClientePluggy(estado.get("client_id", ""), segredo)
    resumo = []
    for iid in estado.get("itens") or []:
        try:
            info = cli.item(iid)
        except ErroPluggy as e:
            if e.login or e.rede:
                raise
            info = {}
        info = info if isinstance(info, dict) else {}
        try:
            contas = cli.contas(iid)
        except ErroPluggy as e:
            if e.login or e.rede:
                raise
            resumo.append((iid, "", str(e), False))
            continue
        nomes = [_nome_banco(info, c, contas) for c in contas]
        banco = str((info.get("connector") or {}).get("name") or "").strip() or \
            (nomes[0] if nomes else "")
        resumo.append((iid, banco, ", ".join(nomes) if nomes else _SEM_CONTAS, bool(nomes)))
    return resumo


def buscar_no_pluggy(estado: dict, desde: datetime.date, segredo=None):
    """(fora da tela: só rede, não mexe no banco de dados) Traz os lançamentos
    de cada banco configurado. Devolve (linhas, avisos, nomes {item_id: banco})."""
    cli = ClientePluggy(estado.get("client_id", ""),
                        segredo if segredo is not None else _segredo_guardado(estado))
    linhas, avisos, nomes, vistos = [], [], {}, set()
    agora = datetime.datetime.now()
    for iid in estado.get("itens") or []:
        try:
            info = cli.item(iid)
        except ErroPluggy as e:
            if e.login or e.rede:
                raise
            info = {}       # o acesso pessoal pode não mostrar a conexão: segue pelas contas
        info = info if isinstance(info, dict) else {}
        banco = str((info.get("connector") or {}).get("name") or "").strip()
        rotulo = banco or "Uma conexão"
        if str(info.get("status") or "").upper() in (
                "LOGIN_ERROR", "OUTDATED", "WAITING_USER_ACTION", "WAITING_USER_INPUT"):
            avisos.append(f"{rotulo}: o banco pediu para renovar a autorização. Entre no Pluggy "
                          "Passport e reconecte; até lá os lançamentos podem vir atrasados.")
        vence = _data_pluggy(info.get("consentExpiresAt"))
        if vence and vence - agora < datetime.timedelta(days=15):
            avisos.append(f"{rotulo}: a autorização do banco vence em {vence:%d/%m/%Y}. "
                          "Renove no Pluggy Passport para continuar buscando.")
        try:
            contas = cli.contas(iid)
            if not contas:
                avisos.append(f"{rotulo}: o Pluggy não mostrou nenhuma conta nesta conexão "
                              f"(Item ID {iid}). Confira em Configurar… > Testar conexão.")
            for conta in contas:
                nome = _nome_banco(info, conta, contas)
                nomes.setdefault(iid, banco or nome)
                for t in cli.lancamentos(str(conta.get("id") or ""), desde):
                    ln = converter_lancamento(t, conta, nome)
                    if not ln or not ln["id"] or ln["id"] in vistos:
                        continue
                    data = _parse_data(ln["Data"])
                    if data and data.date() < desde and not ln["parcela"]:
                        continue    # antes do pedido (as parcelas ficam: a data foi ajustada)
                    vistos.add(ln["id"])
                    linhas.append(ln)
        except ErroPluggy as e:
            if e.login or e.rede:
                raise
            raise ErroPluggy(f"{banco or 'Item ID ' + iid}: {e}", e.codigo) from None
    linhas.sort(key=lambda ln: (_parse_data(ln["Data"]) or datetime.datetime.min, ln["Banco"]))
    return linhas, avisos, nomes


# Palavras que aparecem em todo tipo de lançamento e não dizem quem é:
# "PIX TRANSF MARIA 21/11" e "Pix enviado – Maria" são o mesmo pagamento.
_PALAVRAS_COMUNS = frozenset("""
    pix enviado enviada enviados recebido recebida recebidos transf transferencia
    transferencias ted doc tev tef compra compras cartao credito debito deb cred
    pagamento pagamentos pagto pag pgto boleto boletos parcela parc
    para pra de do da dos das em no na nos nas com por pelo pela
    ltda me mei eireli epp cia www http https
""".split())


def transacao_usual(cat, sub="") -> str:
    """A Transação que você mais usa nesta Categoria/Sub-Categoria, nas últimas
    vezes (ex.: Rendimentos/Salário -> Transferência recebida), ou "" se varia."""
    if not cat:
        return ""
    con = conectar()
    try:
        usos = [(_quando(d, m, a, rid), "", "", t) for d, m, a, rid, t in con.execute(
            "SELECT Data, Mes, Ano, id, Transacao FROM registros WHERE Ano != 1900 "
            "AND Categoria = ? AND COALESCE(Sub_Categoria, '') = ? AND COALESCE(Transacao, '') != ''",
            (cat, sub or ""))]
    finally:
        con.close()
    usos.sort(reverse=True)
    return _MemoriaDaBase._mais_usado(usos, 3)


def _palavras_distintas(chave) -> frozenset:
    """As palavras da descrição que dizem quem é (sem as comuns e as muito curtas)."""
    return frozenset(p for p in chave.split() if len(p) >= 3 and p not in _PALAVRAS_COMUNS)


def _quando(data, mes, ano, rid):
    """Para ordenar os lançamentos pela data (e não pela ordem em que entraram)."""
    txt = str(data or "")
    dia = int(txt[:2]) if txt[:2].isdigit() else 0
    return (ano or 0, mes or 0, dia, txt[11:16], rid)


class _MemoriaDaBase:
    """O que a base ensina sobre cada descrição: a Categoria e a Sub-Categoria que
    você mais usou nas últimas vezes (as mais recentes contam mais). A descrição é
    reconhecida pelas palavras que dizem quem é, então "PIX TRANSF MARIA21/11",
    "Maria" e "PIX ENVIADO – Maria Dos Santos" contam juntas. Uma descrição que
    não diz quem é ("PIX ENVIADO") só vale se for sempre a mesma categoria."""

    ULTIMAS = 12            # quantas vezes, das mais recentes, entram na conta
    PESO_RECENTE = 0.85     # cada vez mais antiga vale 85% da seguinte
    MAIORIA = 0.6
    PARECIDA = 0.75

    def __init__(self, con):
        por_chave, por_categoria = {}, {}
        for desc, cat, sub, tran, data, mes, ano, rid in con.execute(
                "SELECT Descricao, Categoria, Sub_Categoria, Transacao, Data, Mes, Ano, id "
                "FROM registros WHERE Ano != 1900"):
            chave = _chave_descricao(desc or "")
            uso = (_quando(data, mes, ano, rid), cat or "", sub or "", tran or "")
            if chave and (cat or tran):
                por_chave.setdefault(chave, []).append(uso)
            if cat:
                por_categoria.setdefault((cat, sub or ""), []).append(uso)
        for usos in list(por_chave.values()) + list(por_categoria.values()):
            usos.sort(reverse=True)                     # da mais recente para a mais antiga
        self._por_chave = por_chave
        self._por_categoria = por_categoria
        self._palavras = {k: _palavras_distintas(k) for k in por_chave}
        df = Counter(p for ps in self._palavras.values() for p in ps)
        n = max(1, len(por_chave))
        self._peso = {p: math.log(1 + n / c) for p, c in df.items()}   # rara = vale mais
        limite = max(20, n // 20)
        self._indice = {}
        for k, ps in self._palavras.items():
            for p in ps:
                if df[p] <= limite:                     # muito comum não serve para achar
                    self._indice.setdefault(p, []).append(k)

    def _parecida(self, a, b) -> float:
        peso = lambda ps: sum(self._peso.get(p, 1.0) for p in ps)
        menor = min(peso(a), peso(b))
        return peso(a & b) / menor if menor else 0.0

    @classmethod
    def _mais_usado(cls, usos, campo):
        """O valor (de um campo) que é maioria clara nas últimas vezes, ou ""."""
        votos, total = Counter(), 0.0
        for i, uso in enumerate(usos[:cls.ULTIMAS]):
            w = cls.PESO_RECENTE ** i
            votos[uso[campo]] += w
            total += w
        if not votos:
            return ""
        valor, w = votos.most_common(1)[0]
        return valor if total and w / total >= cls.MAIORIA else ""

    def _maioria(self, usos):
        usos = [u for u in usos if u[1]]                # só os que têm Categoria
        if not usos:
            return None
        votos, cats, total = Counter(), Counter(), 0.0
        for i, (_, cat, sub, _) in enumerate(usos[:self.ULTIMAS]):
            w = self.PESO_RECENTE ** i
            votos[(cat, sub)] += w
            cats[cat] += w
            total += w
        (cat, sub), w = votos.most_common(1)[0]
        if w / total >= self.MAIORIA:
            return cat, sub
        cat, w = cats.most_common(1)[0]
        if w / total >= self.MAIORIA:
            return cat, ""                              # a Categoria é certa; a Sub-Categoria varia
        return None

    def _usos(self, chave):
        """Os lançamentos da base com esta descrição (ou uma parecida), do mais recente
        para o mais antigo."""
        palavras = _palavras_distintas(chave)
        if not palavras:
            return list(self._por_chave.get(chave, ()))
        candidatas = {chave} if chave in self._por_chave else set()
        for p in palavras:
            candidatas.update(self._indice.get(p, ()))
        usos = []
        for k in candidatas:
            if k == chave or self._parecida(palavras, self._palavras[k]) >= self.PARECIDA:
                usos.extend(self._por_chave[k])
        usos.sort(reverse=True)
        return usos

    def sugerir(self, chave):
        """(Categoria, Sub-Categoria) para esta descrição, ou None se a base não
        tem uma resposta clara."""
        usos = self._usos(chave)
        return self._maioria(usos) if usos else None

    def transacao(self, chave, cat="", sub=""):
        """A Transação que você costuma usar nesta descrição; se a base não sabe,
        a que você costuma usar nesta Categoria/Sub-Categoria (ex.: o Salário)."""
        usos = [u for u in self._usos(chave) if u[3]]
        tran = self._mais_usado(usos, 3) if usos else ""
        if not tran and cat:
            usos = [u for u in self._por_categoria.get((cat, sub), ()) if u[3]]
            tran = self._mais_usado(usos, 3) if usos else ""
        return tran


def _nome_parecido(txt) -> str:
    """Para comparar nomes de categoria: sem acento, sem pontuação e sem o
    plural ("Restaurantes" e "restaurante" ficam iguais)."""
    palavras = re.sub(r"[^a-z]+", " ", _sem_acento(txt or "").casefold()).split()
    return " ".join(p[:-1] if len(p) > 3 and p.endswith("s") else p for p in palavras)


def _mapa_nomes_categorias(con):
    """Nome (parecido) -> (Categoria, Sub-Categoria) cadastrada, para usar a
    categoria do banco quando ela tem o mesmo nome de uma sua. A Sub-Categoria
    vale mais; se o nome existe em mais de uma Categoria, fica a mais usada."""
    uso = Counter((c or "", s or "") for c, s in con.execute(
        "SELECT Categoria, Sub_Categoria FROM registros WHERE Ano != 1900"))
    subs = {}
    for sub, cat in con.execute(
            "SELECT s.nome, c.nome FROM subcategorias s JOIN categorias c ON c.id = s.categoria_id"):
        if _nome_parecido(sub):
            subs.setdefault(_nome_parecido(sub), []).append((cat, sub))
    mapa = {k: max(v, key=lambda o: uso[o]) for k, v in subs.items()}
    for (cat,) in con.execute("SELECT nome FROM categorias"):
        if _nome_parecido(cat):
            mapa.setdefault(_nome_parecido(cat), (cat, ""))
    return mapa


def _o_mais_comum(contagem, minimo=0.6):
    """O valor mais frequente, se ele for a maioria clara; senão None."""
    if not contagem:
        return None
    valor, n = contagem.most_common(1)[0]
    return valor if n / sum(contagem.values()) >= minimo else None


def preparar_conferencia(linhas, estado, incluir_ignorados=False):
    """Tira o que já foi trazido antes e sugere Categoria, Sub-Categoria e
    Transação. Vem desmarcado o que parece repetido ou é pagamento de fatura.

    O que já está no programa ensina: um lançamento do banco com o mesmo dia e
    valor de um que já está lançado (vindo de uma planilha, por exemplo) é o
    mesmo gasto, e a Categoria que você deu a ele vale para a mesma descrição
    e para a mesma categoria do banco nos outros lançamentos."""
    gravados = estado.get("gravados") or {}
    ignorados = {} if incluir_ignorados else (estado.get("ignorados") or {})
    aprendido = estado.get("aprendido") or {}
    aprendido_cat = estado.get("aprendido_cat") or {}
    aprendido_tran = estado.get("aprendido_tran") or {}
    fatura_sim = estado.get("fatura_sim") or {}     # o que a pessoa disse que é (ou não é) fatura
    fatura_nao = estado.get("fatura_nao") or {}
    tirar_fatura = estado.get("tirar_fatura", True)
    con = conectar()
    try:
        memoria = _MemoriaDaBase(con)
        nomes_cat = _mapa_nomes_categorias(con)
        ja_tem = {}
        for d, v, c, sc, t, desc in con.execute(
                "SELECT Data, Valor, Categoria, Sub_Categoria, Transacao, Descricao "
                "FROM registros WHERE Ano != 1900 ORDER BY id DESC"):
            ja_tem.setdefault((str(d or "")[:10], round(v or 0.0, 2)), []).append(
                (c or "", sc or "", t or "", desc or ""))
        cadastradas = {}
        for (nome,) in con.execute("SELECT nome FROM transacoes"):
            cadastradas[_sem_acento(nome).casefold()] = nome
    finally:
        con.close()

    # o que já foi gravado antes tem o seu lançamento no programa (mesmo dia e
    # valor); se não tem mais, foi apagado (ou mudado) e volta para conferir
    sumidos = set()
    for ln in linhas:
        if ln["id"] in gravados and ln["id"] not in ignorados:
            iguais = ja_tem.get((ln["Data"][:10], round(ln["Valor"], 2)))
            if iguais:
                k = next((k for k, r in enumerate(iguais)
                          if _chave_descricao(r[3]) == ln["chave"]), 0)
                iguais.pop(k)
            else:
                sumidos.add(ln["id"])

    # 1ª passada: o que bate (dia e valor) com o que já está lançado
    novas, viu_chave, viu_cat, viu_tran = [], {}, {}, {}
    for ln in linhas:
        if ln["id"] in ignorados or (ln["id"] in gravados and ln["id"] not in sumidos):
            continue
        ln = dict(ln)
        ln["tran_banco"] = ln["Transacao"]
        ln["par"], ln["ja_lancado"] = None, ""
        ln["sumiu"] = ln["id"] in sumidos
        iguais = None if ln["sumiu"] else ja_tem.get((ln["Data"][:10], round(ln["Valor"], 2)))
        if iguais:
            i = next((k for k, r in enumerate(iguais) if r[0]), 0)  # de preferência um com categoria
            c, sc, t, desc = iguais.pop(i)
            ln["par"], ln["ja_lancado"] = [c, sc, t], desc
            if c:
                viu_chave.setdefault(ln["chave"], Counter())[(c, sc, t)] += 1
                if ln["cat_banco"]:
                    viu_cat.setdefault(ln["cat_banco"], Counter())[(c, sc)] += 1
            if t and ln["tran_banco"]:
                viu_tran.setdefault(_sem_acento(ln["tran_banco"]).casefold(), Counter())[t] += 1
        novas.append(ln)
    viu_chave = {k: _o_mais_comum(v, 0) for k, v in viu_chave.items()}
    viu_cat = {k: _o_mais_comum(v) for k, v in viu_cat.items() if _o_mais_comum(v)}
    viu_tran = {k: _o_mais_comum(v) for k, v in viu_tran.items() if _o_mais_comum(v)}

    # 2ª passada: as sugestões
    saida = []
    for ln in novas:
        cat, sub, tran = "", "", ""
        if ln["par"]:
            cat, sub, tran = ln["par"]
        elif ln["chave"] in aprendido:
            cat, sub, tran = (list(aprendido[ln["chave"]]) + ["", "", ""])[:3]
        elif ln["chave"] in viu_chave:
            cat, sub, _ = viu_chave[ln["chave"]]
        else:
            # pela descrição, na base (a Transação do banco — Pix, Boleto... — é mais certa)
            sugestao = memoria.sugerir(ln["chave"])
            if sugestao:
                cat, sub = sugestao
            elif ln["cat_banco"] in aprendido_cat:
                cat, sub = (list(aprendido_cat[ln["cat_banco"]]) + ["", ""])[:2]
            elif ln["cat_banco"] in viu_cat:
                cat, sub = viu_cat[ln["cat_banco"]]
            elif _nome_parecido(ln["cat_banco"]) in nomes_cat:
                cat, sub = nomes_cat[_nome_parecido(ln["cat_banco"])]
        if not tran:
            nb = _sem_acento(ln["tran_banco"]).casefold()
            # o que o banco diz, escrito do jeito que você usa (se você usa)
            mapeado = (aprendido_tran.get(nb) or viu_tran.get(nb) or cadastradas.get(nb)
                       if ln["tran_banco"] else "")
            if ln.get("tran_certa", True) and mapeado:
                tran = mapeado              # Pix, Boleto...: o banco diz
            else:
                # "Débito" só por ser saída, nada, ou um nome que você não usa
                # ("Transferência", e você usa "Transferência recebida"): a sua base sabe
                # melhor — pela descrição e, se não, pela Categoria (o Salário, por exemplo)
                tran = (memoria.transacao(ln["chave"], "" if mapeado else cat, sub)
                        or mapeado or ln["tran_banco"])
        ln["Categoria"], ln["Sub_Categoria"], ln["Transacao"] = cat, sub, tran
        if ln["chave"] in fatura_sim:
            ln["fatura"] = True
        elif ln["chave"] in fatura_nao:
            ln["fatura"] = False
        ln["marcado"] = _sugerido(ln, tirar_fatura)
        ln["nota"] = _nota_conferencia(ln)
        saida.append(ln)
    return saida


def _sugerido(ln, tirar_fatura=True) -> bool:
    """Se a linha vem marcada: não, se parece já lançada, se foi apagada do
    programa depois de gravada, ou se é pagamento de fatura (com a opção ligada)."""
    return not ((ln.get("fatura") and tirar_fatura) or ln.get("par") or ln.get("sumiu"))


def _nota_conferencia(ln) -> str:
    """O aviso da coluna Observação: já lançado, apagado e/ou pagamento de fatura."""
    nota = "Pagamento da fatura do cartão" if ln.get("fatura") else ""
    if ln.get("sumiu"):
        nota = "Apagado do programa depois de gravado" + (f"; {nota}" if nota else "")
    if ln.get("par"):
        quem = " ".join((ln.get("ja_lancado") or "").split())
        nota = (f"Parece já lançado: {quem}" if quem else "Parece já lançado") + \
            (f"; {nota}" if nota else "")
    return nota


def gravar_do_banco(marcadas, desmarcadas, estado) -> int:
    """Grava os lançamentos marcados, lembra o que já veio (para não repetir)
    e aprende as categorias escolhidas. Devolve quantos foram gravados."""
    con = conectar()
    try:
        resolvedor = _ResolvedorCadastros(con)
        for ln in marcadas:
            mes, ano = _mes_ano(ln["Data"])
            cat, cat_id = resolvedor.categoria(ln.get("Categoria") or "")
            sub = resolvedor.subcategoria(ln.get("Sub_Categoria") or "", cat_id)
            tran = resolvedor.transacao(ln.get("Transacao") or "")
            con.execute(
                "INSERT INTO registros (Data,Mes,Ano,Categoria,Sub_Categoria,Transacao,Descricao,Valor)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (ln["Data"], mes, ano, cat, sub, tran, ln.get("Descricao") or "", ln["Valor"]))
        con.commit()
    finally:
        con.close()
    hoje = datetime.date.today().isoformat()
    gravados = estado.setdefault("gravados", {})
    ignorados = estado.setdefault("ignorados", {})
    aprendido = estado.setdefault("aprendido", {})
    aprendido_cat = estado.setdefault("aprendido_cat", {})
    aprendido_tran = estado.setdefault("aprendido_tran", {})
    # o que bateu com um lançamento que já estava no programa ensina as suas categorias
    por_cat, por_tran = {}, {}
    for ln in desmarcadas:
        c, sc, t = (list(ln.get("par") or []) + ["", "", ""])[:3]
        if c:
            aprendido.setdefault(ln["chave"], [c, sc, t])
            if ln.get("cat_banco"):
                por_cat.setdefault(ln["cat_banco"], Counter())[(c, sc)] += 1
        if t and ln.get("tran_banco"):
            por_tran.setdefault(_sem_acento(ln["tran_banco"]).casefold(), Counter())[t] += 1
    for ln in marcadas:
        if ln.get("Categoria") and ln.get("cat_banco"):
            por_cat.setdefault(ln["cat_banco"], Counter())[
                (ln["Categoria"], ln.get("Sub_Categoria") or "")] += 1
        if ln.get("Transacao") and ln.get("tran_banco"):
            por_tran.setdefault(_sem_acento(ln["tran_banco"]).casefold(), Counter())[
                ln["Transacao"]] += 1
    for k, cont in por_cat.items():
        if _o_mais_comum(cont):
            aprendido_cat[k] = list(_o_mais_comum(cont))
    for k, cont in por_tran.items():
        if _o_mais_comum(cont):
            aprendido_tran[k] = _o_mais_comum(cont)
    for ln in marcadas:
        gravados[ln["id"]] = hoje
        ignorados.pop(ln["id"], None)
        if ln.get("Categoria"):
            aprendido[ln["chave"]] = [ln["Categoria"], ln.get("Sub_Categoria") or "",
                                      ln.get("Transacao") or ""]
    for ln in desmarcadas:
        ignorados[ln["id"]] = hoje
        gravados.pop(ln["id"], None)    # apagado do programa e deixado de fora
    fatura_sim = estado.setdefault("fatura_sim", {})
    fatura_nao = estado.setdefault("fatura_nao", {})
    for ln in list(marcadas) + list(desmarcadas):
        if ln.get("fatura_mudou") and ln.get("chave"):
            (fatura_sim if ln.get("fatura") else fatura_nao)[ln["chave"]] = hoje
            (fatura_nao if ln.get("fatura") else fatura_sim).pop(ln["chave"], None)
    limite = (datetime.date.today() - datetime.timedelta(days=_PLUGGY_GUARDA_DIAS)).isoformat()
    for d in (gravados, ignorados):
        for k in [k for k, v in d.items() if str(v) < limite]:
            del d[k]
    pluggy_save(estado)
    return len(marcadas)


def data_inicial_sugerida(estado) -> datetime.date:
    """De onde buscar: uma semana antes da última busca (o banco às vezes
    demora a lançar); na primeira vez, um mês antes do último lançamento (o que
    já está lançado vem desmarcado e ensina as suas categorias)."""
    hoje = datetime.date.today()
    minimo = hoje - datetime.timedelta(days=365)
    try:
        ultima = datetime.date.fromisoformat(str(estado.get("ultima_busca") or ""))
        return max(ultima - datetime.timedelta(days=7), minimo)
    except ValueError:
        pass
    con = conectar()
    try:
        datas = [_parse_data(d) for (d,) in con.execute(
            "SELECT Data FROM registros WHERE Ano != 1900")]
    finally:
        con.close()
    passadas = [d.date() for d in datas if d and d.date() <= hoje]
    if passadas:
        return max(min(max(passadas) - datetime.timedelta(days=30), hoje), minimo)
    return hoje.replace(day=1)


# ═══════════════════════════════════════════════════════════
#  HELPERS VISUAIS
# ═══════════════════════════════════════════════════════════

def fmt_valor(v) -> str:
    if not isinstance(v, (int, float)):
        return str(v)
    s = f"R$ {abs(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"-{s}" if v < 0 else s


def cor_valor(v) -> QColor:
    try:
        f = float(v) if not isinstance(v, float) else v
        if f < 0:   return COLOR_NEG
        if f > 0:   return COLOR_POS
        return COLOR_ZERO
    except (ValueError, TypeError):
        return COLOR_ZERO


class NumericItem(QTableWidgetItem):
    """Item que ordena pelo valor numérico armazenado em UserRole."""
    def __lt__(self, other):
        a = self.data(Qt.UserRole)
        b = other.data(Qt.UserRole)
        try:
            return float(a) < float(b)
        except (TypeError, ValueError):
            return super().__lt__(other)


def item_valor(v) -> QTableWidgetItem:
    it = NumericItem(fmt_valor(v))
    it.setData(Qt.UserRole, float(v) if v is not None else 0.0)
    it.setForeground(QBrush(cor_valor(v)))
    it.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
    return it


# ═══════════════════════════════════════════════════════════
#  VISUAL (o mesmo da versão web: faixa azul nas abas, quadros
#  brancos de cantos arredondados, campos e botões arredondados)
# ═══════════════════════════════════════════════════════════

_T_AZUL, _T_AZUL_CLARO, _T_TEXTO = "#1565C0", "#e3f2fd", "#263238"
_T_SUAVE, _T_LINHA, _T_FUNDO = "#607d8b", "#eceff1", "#f3f5f8"

TEMA_QSS = """
QMainWindow, QScrollArea, QScrollArea > QWidget > QWidget { background: FUNDO; }
QLabel { background: transparent; }

QTabWidget#abas { background: AZUL; }
QTabWidget#abas > QStackedWidget { background: FUNDO; }
QTabWidget::pane { border: 0; background: FUNDO; }
QTabBar { background: AZUL; }
QTabBar::tab {
    background: AZUL; color: rgba(255,255,255,0.78); border: 0;
    padding: 10px 18px; margin: 0; font-weight: 600;
}
QTabBar::tab:hover { color: white; background: #1976D2; }
QTabBar::tab:selected { color: white; border-bottom: 3px solid white; }

QPushButton {
    background: #f5f9ff; color: #0d47a1; border: 1px solid #90caf9;
    border-radius: 8px; padding: 4px 10px;
}
QPushButton:hover { background: AZUL_CLARO; }
QPushButton:pressed { background: #bbdefb; }
QPushButton:disabled { color: #9e9e9e; border-color: #e0e0e0; background: #fafafa; }

QLineEdit, QComboBox, QDateEdit, QDateTimeEdit, QSpinBox, QDoubleSpinBox {
    background: white; color: TEXTO; border: 1px solid #cfd8dc;
    border-radius: 6px; padding: 3px 6px;
}
QLineEdit:focus, QComboBox:focus, QDateEdit:focus, QDateTimeEdit:focus, QSpinBox:focus, QDoubleSpinBox:focus {
    border: 1px solid AZUL;
}
QLineEdit:disabled, QComboBox:disabled, QDateEdit:disabled, QDateTimeEdit:disabled,
QSpinBox:disabled, QDoubleSpinBox:disabled {
    background: #f5f5f5; color: #9e9e9e; border-color: #e0e0e0;
}
QComboBox::drop-down, QDateEdit::drop-down, QDateTimeEdit::drop-down {
    subcontrol-origin: padding; subcontrol-position: center right; width: 22px; border: 0;
}
QComboBox { padding-right: 2px; }
QComboBox::drop-down { width: 18px; }
QDateEdit, QDateTimeEdit { padding: 3px 2px 3px 5px; }
QDateEdit::drop-down, QDateTimeEdit::drop-down { width: 16px; }
QComboBox::down-arrow, QDateEdit::down-arrow, QDateTimeEdit::down-arrow {
    image: url("SETA_BAIXO"); width: 10px; height: 10px;
}
QSpinBox, QDoubleSpinBox { padding-right: 18px; }
QSpinBox::up-button, QDoubleSpinBox::up-button {
    subcontrol-origin: border; subcontrol-position: top right; width: 18px; border: 0;
}
QSpinBox::down-button, QDoubleSpinBox::down-button {
    subcontrol-origin: border; subcontrol-position: bottom right; width: 18px; border: 0;
}
QSpinBox::up-arrow, QDoubleSpinBox::up-arrow { image: url("SETA_CIMA"); width: 8px; height: 8px; }
QSpinBox::down-arrow, QDoubleSpinBox::down-arrow { image: url("SETA_BAIXO"); width: 8px; height: 8px; }
QComboBox QAbstractItemView {
    background: white; border: 1px solid #cfd8dc;
    selection-background-color: AZUL_CLARO; selection-color: TEXTO;
}

QGroupBox {
    background: white; border: 1px solid LINHA; border-radius: 12px;
    margin-top: 14px; padding: 8px 0px 0px 0px;
}
QGroupBox[title=""] { margin-top: 0px; padding-top: 4px; }
QGroupBox::title { subcontrol-origin: margin; left: 14px; padding: 0 4px; color: AZUL; font-weight: 600; }

QTableWidget, QTableView, QTreeWidget, QTreeView, QListWidget {
    background: white; alternate-background-color: #f7f9fb; color: TEXTO;
    border: 1px solid LINHA; border-radius: 10px; gridline-color: LINHA;
    selection-background-color: #1976D2; selection-color: white;
}
QListWidget { padding: 2px; }
QListWidget::item { padding: 3px 4px; border-radius: 4px; }
QListWidget::item:hover { background: AZUL_CLARO; }
QListWidget::item:selected { background: #1976D2; color: white; }
QHeaderView::section {
    background: #eef3f8; border: 0; border-bottom: 1px solid #dfe6ec;
    border-right: 1px solid #e3e9ef; padding: 4px 6px; font-weight: 600;
}
QHeaderView::up-arrow, QHeaderView::down-arrow {
    subcontrol-origin: margin; subcontrol-position: top center; width: 10px; height: 7px;
}
QHeaderView::up-arrow { image: url("SETA_CIMA"); }
QHeaderView::down-arrow { image: url("SETA_BAIXO"); }
QTableCornerButton::section { background: #eef3f8; border: 0; }

QScrollBar:vertical { background: transparent; width: 10px; margin: 2px; }
QScrollBar::handle:vertical { background: #cfd8dc; border-radius: 4px; min-height: 30px; }
QScrollBar:horizontal { background: transparent; height: 10px; margin: 2px; }
QScrollBar::handle:horizontal { background: #cfd8dc; border-radius: 4px; min-width: 30px; }
QScrollBar::add-line, QScrollBar::sub-line { width: 0; height: 0; }
QScrollBar::add-page, QScrollBar::sub-page { background: transparent; }

QStatusBar { background: white; color: SUAVE; border-top: 1px solid LINHA; }
QToolTip { background: #263238; color: white; border: 0; padding: 6px 8px; border-radius: 6px; }
"""


def _seta_png(para_cima=False) -> str:
    """Desenha a setinha das listas (a mesma da versão web) e devolve o caminho do PNG."""
    img = QImage(40, 40, QImage.Format_ARGB32)
    img.fill(Qt.transparent)
    p = QPainter(img)
    p.setRenderHint(QPainter.Antialiasing)
    p.setPen(QPen(QColor("#37474f"), 5, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
    if para_cima:
        p.drawPolyline(QPointF(8, 26), QPointF(20, 14), QPointF(32, 26))
    else:
        p.drawPolyline(QPointF(8, 14), QPointF(20, 26), QPointF(32, 14))
    p.end()
    caminho = os.path.join(tempfile.gettempdir(),
                           "fluxo_seta_cima.png" if para_cima else "fluxo_seta_baixo.png")
    img.save(caminho)
    return caminho.replace("\\", "/")


def aplicar_tema(app):
    """Cores e formas da versão web em todo o programa (janelas de aviso incluídas)."""
    pal = app.palette()
    for papel, cor in ((QPalette.Window, _T_FUNDO), (QPalette.WindowText, _T_TEXTO),
                       (QPalette.Base, "white"), (QPalette.AlternateBase, "#f7f9fb"),
                       (QPalette.Text, _T_TEXTO), (QPalette.Button, "#f5f9ff"),
                       (QPalette.ButtonText, "#37474f"), (QPalette.Highlight, "#1976D2"),
                       (QPalette.HighlightedText, "white")):
        pal.setColor(papel, QColor(cor))
    app.setPalette(pal)
    qss = TEMA_QSS
    for nome, cor in (("AZUL_CLARO", _T_AZUL_CLARO), ("AZUL", _T_AZUL), ("TEXTO", _T_TEXTO),
                      ("SUAVE", _T_SUAVE), ("LINHA", _T_LINHA), ("FUNDO", _T_FUNDO)):
        qss = qss.replace(nome, cor)
    try:   # (depois das cores: o caminho da pasta temporária não pode ser trocado)
        qss = qss.replace("SETA_BAIXO", _seta_png()).replace("SETA_CIMA", _seta_png(True))
    except Exception:
        pass   # sem as setinhas desenhadas, o Qt usa as dele
    app.setStyleSheet(qss)


def montar_janela(app):
    """Cria a janela principal com as letras do tamanho de sempre.

    Com a folha de estilo do visual ligada, o Qt deixa de passar a fonte das
    abas (Segoe UI 10) para os campos de dentro, e eles ficam com a letra
    menor do Windows. Por isso a janela é montada sem a folha de estilo, que
    é ligada de novo logo em seguida."""
    qss = app.styleSheet()
    app.setStyleSheet("")
    win = MainWindow()
    app.setStyleSheet(qss)
    _alargar_fixos(win)
    # algumas listas só ganham as opções quando a aba é aberta: mede de novo
    win.centralWidget().currentChanged.connect(
        lambda _: QTimer.singleShot(0, lambda: _alargar_fixos(win)))
    return win


def _alargar_fixos(janela):
    """Botões, listas e números de largura fixa: com o espaço interno do visual
    novo e a escala de tela do Windows (125%, 150%...), alguns textos não cabiam
    ("Mostrar itens ▼", "Expandir Tudo", "12 – Dezembro"...). Alarga só o
    necessário, medindo com a letra e a escala desta tela."""
    for w in janela.findChildren((QPushButton, QComboBox, QSpinBox, QDoubleSpinBox, QDateEdit)):
        fixa = w.maximumWidth()
        if w.minimumWidth() != fixa or not 0 < fixa < 1000:
            continue
        if isinstance(w, QPushButton):
            precisa = w.sizeHint().width()
        else:
            # listas e números: confere pelo espaço que sobra para o texto (a medida
            # do Qt sai curta nas listas e, nos números, vai até o maior valor possível)
            if isinstance(w, QComboBox):
                opt, cc, sc = QStyleOptionComboBox(), QStyle.CC_ComboBox, QStyle.SC_ComboBoxEditField
                textos = [w.itemText(i) for i in range(w.count())]
            else:
                opt, cc, sc = QStyleOptionSpinBox(), QStyle.CC_SpinBox, QStyle.SC_SpinBoxEditField
                textos = [w.text()]
                if hasattr(w, "textFromValue"):      # o menor valor, ex.: "-100.00 %"
                    textos.append(w.prefix() + w.textFromValue(w.minimum()) + w.suffix())
            w.initStyleOption(opt); opt.rect.setWidth(fixa)
            campo = w.style().subControlRect(cc, opt, sc, w).width()
            maior = max((w.fontMetrics().horizontalAdvance(t) for t in textos), default=0)
            precisa = fixa + maior - campo + 4
        if precisa > fixa:
            w.setFixedWidth(precisa)


def _btn(texto, cor_bg, slot, min_w=100):
    """Cria um QPushButton padronizado."""
    b = QPushButton(texto)
    b.setStyleSheet(
        f"QPushButton{{background:{cor_bg};color:white;border-radius:5px;"
        f"padding:6px 18px;font-weight:bold;font-size:12px;}}"
        f"QPushButton:hover{{background:{cor_bg};border:1px solid rgba(0,0,0,0.2);}}"
    )
    b.setMinimumWidth(min_w)
    b.clicked.connect(slot)
    return b


# ═══════════════════════════════════════════════════════════
#  ABA DADOS
# ═══════════════════════════════════════════════════════════

COLS_DADOS = ["id", "Data", "Mês", "Ano", "Categoria", "Sub-Categoria",
              "Transação", "Descrição", "Valor"]

class AbaForm(QWidget):
    def __init__(self):
        super().__init__()
        self._edit_id  = None
        self._all_rows = []   # cache completo para filtro local
        self._dirty    = set()  # campos modificados pelo usuário desde última seleção
        self._auto_ajuste_feito = False  # auto-ajuste de colunas só na 1ª carga
        self._undo = None     # última operação reversível: (tipo, dados)
        self._build()

    # ── construção ────────────────────────────────────────
    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(10, 8, 10, 6)
        root.setSpacing(6)

        # ── formulário ────────────────────────────────────
        grp = QGroupBox("Registro")
        form = QGridLayout(grp)
        form.setSpacing(5)
        form.setContentsMargins(8, 6, 8, 6)

        self._campos = {}
        specs = [
            ("Data",          "Data (dd/mm/aaaa hh:mm:ss)", False),
            ("Categoria",     "Categoria",                   True),
            ("Sub_Categoria", "Sub-Categoria",               True),
            ("Transacao",     "Transação",                   True),
            ("Descricao",     "Descrição",                   False),
            ("Valor",         "Valor",                       False),
        ]
        # colunas 0 e 3 são espaçadores elásticos: centralizam o bloco
        # rótulo(1) + campo(2) horizontalmente, deixando o formulário mais
        # próximo do centro da tela
        form.setColumnStretch(0, 1)
        form.setColumnStretch(3, 1)
        for row_idx, (key, lbl_txt, is_combo) in enumerate(specs):
            form.addWidget(QLabel(lbl_txt + ":"), row_idx, 1, Qt.AlignRight)
            if is_combo:
                # combos de Categoria/Sub-Categoria/Transação só permitem
                # escolher valores já cadastrados (aba "Categorias") —
                # evita categorias "sujas" criadas por erro de digitação
                w = QComboBox()
                w.setEditable(False)
                w.setMinimumWidth(260)
            else:
                w = QLineEdit()
                if key == "Descricao":
                    w.setMinimumWidth(450)
            if key == "Data":
                # caixa "Hoje": quando marcada, preenche a data de hoje e
                # bloqueia o campo, evitando erros de digitação de data.
                # largura FIXA para não "esticar" ao lado da caixa Hoje
                w.setFixedWidth(170)
                self._chk_hoje = QCheckBox("Hoje")
                self._chk_hoje.setToolTip(
                    "Marcada: preenche a data de hoje automaticamente.\n"
                    "Desmarque para lançar registros de outras datas.")
                self._chk_hoje.setChecked(bool(cfg_load().get("data_hoje_auto", True)))
                self._chk_hoje.toggled.connect(self._on_toggle_hoje)
                cont = QHBoxLayout()
                cont.setContentsMargins(0, 0, 0, 0)
                cont.setSpacing(8)
                cont.addWidget(w)
                cont.addWidget(self._chk_hoje)
                cont.addStretch()
                form.addLayout(cont, row_idx, 2, Qt.AlignLeft)
            else:
                form.addWidget(w, row_idx, 2, Qt.AlignLeft)
            self._campos[key] = w
        # ao trocar a Categoria, a lista de Sub-Categoria deve refletir só
        # as sub-categorias cadastradas para aquela categoria
        self._campos["Categoria"].currentTextChanged.connect(self._on_categoria_form_changed)

        # botões do formulário
        btn_row = QHBoxLayout()
        self._btn_salvar  = _btn("Salvar",             "#4CAF50", self._salvar,  110)
        self._btn_limpar  = _btn("Limpar",             "#2196F3", self._limpar,  110)
        self._btn_excluir = _btn("Excluir Selecionado","#f44336", self._excluir, 150)
        self._btn_dup     = _btn("Duplicar Selecionado","#00897B", self._duplicar, 150)
        self._btn_lote    = _btn("Aplicar a Selecionados", "#E65100", self._aplicar_lote, 160)
        self._btn_desfazer = _btn("↶ Desfazer", "#607D8B", self._desfazer, 120)
        self._btn_desfazer.setEnabled(False)
        self._btn_desfazer.setToolTip("Desfaz a última operação (Ctrl+Z)")
        self._btn_lote.setVisible(False)
        self._btn_dup.setVisible(False)
        btn_row.addWidget(self._btn_salvar)
        btn_row.addWidget(self._btn_limpar)
        btn_row.addWidget(self._btn_excluir)
        btn_row.addWidget(self._btn_dup)
        btn_row.addWidget(self._btn_lote)
        btn_row.addWidget(self._btn_desfazer)
        btn_row.addStretch()
        form.addLayout(btn_row, len(specs), 1, 1, 2)
        root.addWidget(grp)
        # atalho Ctrl+Z para desfazer a última operação
        QShortcut(QKeySequence("Ctrl+Z"), self, self._desfazer)

        # conectar dirty tracking em todos os campos
        for key, w in self._campos.items():
            if isinstance(w, QComboBox):
                w.currentTextChanged.connect(lambda _, k=key: self._marcar_dirty(k))
            else:
                w.textChanged.connect(lambda _, k=key: self._marcar_dirty(k))

        # ── barra de filtros ──────────────────────────────
        flt_grp = QGroupBox("Filtros / Pesquisa")
        flt_lay = QHBoxLayout(flt_grp)
        flt_lay.setSpacing(6)
        flt_lay.setContentsMargins(8, 4, 8, 4)

        self._flt_widgets = {}
        flt_specs = [
            ("data", "Data",          110),
            ("cat",  "Categoria",     120),
            ("sub",  "Sub-Categoria", 120),
            ("tran", "Transação",     150),
            ("desc", "Descrição",     160),
        ]
        for key, placeholder, w_px in flt_specs:
            ed = QLineEdit()
            ed.setPlaceholderText(placeholder)
            ed.setFixedWidth(w_px)
            ed.textChanged.connect(self._aplicar_filtro)
            flt_lay.addWidget(ed)
            self._flt_widgets[key] = ed

        flt_lay.addWidget(QLabel("Ano:"))
        self._flt_ano = QComboBox(); self._flt_ano.setFixedWidth(90)
        self._flt_ano.currentTextChanged.connect(self._aplicar_filtro)
        flt_lay.addWidget(self._flt_ano)

        flt_lay.addWidget(QLabel("Mês:"))
        self._flt_mes = QComboBox(); self._flt_mes.setFixedWidth(130)
        self._flt_mes.currentTextChanged.connect(self._aplicar_filtro)
        flt_lay.addWidget(self._flt_mes)

        btn_limpar_flt = _btn("✕ Limpar", "#757575", self._limpar_filtros, 80)
        flt_lay.addWidget(btn_limpar_flt)
        flt_lay.addStretch()
        root.addWidget(flt_grp)

        # ── tabela ────────────────────────────────────────
        self._table = QTableWidget(0, len(COLS_DADOS))
        self._table.setHorizontalHeaderLabels(COLS_DADOS)
        self._table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self._table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self._table.setAlternatingRowColors(True)
        self._table.verticalHeader().setVisible(False)
        # manter destaque da seleção mesmo quando a tabela não tem foco
        self._table.setStyleSheet("""
            QTableWidget::item:selected {
                background-color: #1976D2;
                color: white;
            }
            QTableWidget::item:selected:!active {
                background-color: #1976D2;
                color: white;
            }
        """)
        hdr = self._table.horizontalHeader()
        hdr.setSectionResizeMode(QHeaderView.Interactive)
        hdr.setStretchLastSection(False)
        hdr.setSortIndicatorShown(True)
        self._table.setSortingEnabled(True)
        self._table.itemSelectionChanged.connect(self._on_select)
        # salva larguras automaticamente quando o usuário arrastar uma coluna
        hdr.sectionResized.connect(self._salvar_layout)
        root.addWidget(self._table, 1)

        # ── rodapé: status ────────────────────────────────
        self._status = QLabel("")
        self._status.setStyleSheet("color:#555; font-size:10px")
        root.addWidget(self._status)

        # ── exportação da aba Dados ───────────────────────
        exp_row = QHBoxLayout()
        exp_row.addStretch()
        exp_row.addWidget(_btn("Exportar XLSX", "#1565C0", self._exportar_xlsx, 130))
        exp_row.addWidget(_btn("Exportar CSV",  "#6A1B9A", self._exportar_csv,  120))
        root.addLayout(exp_row)

        self._carregar()
        # aplica o estado inicial da caixa "Hoje" (preenche/trava a data)
        self._on_toggle_hoje(self._chk_hoje.isChecked())

    # ── campos helpers ────────────────────────────────────
    def _get_text(self, key) -> str:
        w = self._campos[key]
        if isinstance(w, QComboBox):
            return w.currentText().strip()
        return w.text().strip()

    def _set_text(self, key, val):
        w = self._campos[key]
        if isinstance(w, QComboBox):
            idx = w.findText(val)
            if idx < 0 and val:
                # valor antigo, fora do cadastro (ex.: categoria renomeada ou
                # excluída): aparece como está, para o "Atualizar" não trocar
                # o que o usuário não mexeu
                w.addItem(val)
                idx = w.count() - 1
            w.setCurrentIndex(idx)
        else:
            w.setText(val)

    def _clear_field(self, key):
        w = self._campos[key]
        if isinstance(w, QComboBox):
            w.setCurrentIndex(-1)
            w.clearEditText()
        else:
            w.clear()

    def _on_toggle_hoje(self, marcada):
        # toggle feito pelo usuário: guarda a preferência e aplica na hora
        cfg_save({"data_hoje_auto": bool(marcada)})
        campo = self._campos["Data"]
        if marcada:
            campo.setText(datetime.date.today().strftime("%d/%m/%Y"))
            campo.setReadOnly(True)
        else:
            campo.setReadOnly(False)

    def _set_hoje_silencioso(self, marcada):
        """Muda o estado da caixa 'Hoje' sem disparar o handler nem alterar a
        preferência salva (usado ao selecionar/duplicar/limpar registros)."""
        self._chk_hoje.blockSignals(True)
        self._chk_hoje.setChecked(bool(marcada))
        self._chk_hoje.blockSignals(False)

    def _atualizar_combos(self):
        """Recarrega Categoria/Sub-Categoria/Transação a partir dos cadastros
        (aba "Categorias"), mantendo a seleção atual quando ainda existir."""
        cb_cat = self._campos["Categoria"]
        cur_cat = cb_cat.currentText()
        cats = [n for _, n in listar_categorias()]
        cb_cat.blockSignals(True)
        cb_cat.clear()
        cb_cat.addItems(cats)
        idx = cb_cat.findText(cur_cat)
        cb_cat.setCurrentIndex(idx if idx >= 0 else (0 if cats else -1))
        cb_cat.blockSignals(False)

        self._atualizar_subcats_form(preservar=True)

        cb_tran = self._campos["Transacao"]
        cur_tran = cb_tran.currentText()
        trans = [n for _, n in listar_transacoes()]
        cb_tran.blockSignals(True)
        cb_tran.clear()
        cb_tran.addItems(trans)
        idx = cb_tran.findText(cur_tran)
        cb_tran.setCurrentIndex(idx if idx >= 0 else (0 if trans else -1))
        cb_tran.blockSignals(False)

    def _atualizar_subcats_form(self, preservar=True):
        """Recarrega o combo de Sub-Categoria com apenas as sub-categorias
        cadastradas para a Categoria atualmente selecionada no formulário."""
        cb_cat = self._campos["Categoria"]
        cb_sub = self._campos["Sub_Categoria"]
        cur_sub = cb_sub.currentText() if preservar else ""
        cat_nome = cb_cat.currentText()
        subs = []
        if cat_nome:
            cid = id_categoria_por_nome(cat_nome)
            if cid:
                subs = [n for _, n in listar_subcategorias(cid)]
        cb_sub.blockSignals(True)
        cb_sub.clear()
        cb_sub.addItems(subs)
        idx = cb_sub.findText(cur_sub)
        cb_sub.setCurrentIndex(idx if idx >= 0 else (0 if subs else -1))
        cb_sub.blockSignals(False)

    def _on_categoria_form_changed(self, _texto):
        if getattr(self, "_carregando_selecao", False):
            return
        self._atualizar_subcats_form(preservar=False)

    def _atualizar_filtros_combo(self):
        anos  = ["(todos)"] + sorted(set(
            str(r[3]) for r in self._all_rows if r[3] is not None))
        meses = ["(todos)"] + [f"{i} – {NOMES_MESES[i]}" for i in range(1, 13)]
        for cb, vals in ((self._flt_ano, anos), (self._flt_mes, meses)):
            cur = cb.currentText()
            cb.blockSignals(True)
            cb.clear(); cb.addItems(vals)
            idx = cb.findText(cur)
            cb.setCurrentIndex(idx if idx >= 0 else 0)
            cb.blockSignals(False)

    # ── ações formulário ──────────────────────────────────
    def _data_confirmada(self, data_str) -> bool:
        """Alerta se a data estiver fora da janela configurada (dias no passado /
        no futuro). Retorna False se o usuário optar por corrigir."""
        dt = _parse_data(data_str)
        if dt is None:
            return True
        cfg = cfg_load()
        dias_pas = int(cfg.get("data_aviso_passado", 400))
        dias_fut = int(cfg.get("data_aviso_futuro", 0))
        delta = (dt.date() - datetime.date.today()).days
        if delta > dias_fut:
            aviso = f"{delta} dia(s) no futuro"
        elif -delta > dias_pas:
            aviso = f"{-delta} dia(s) no passado"
        else:
            return True
        resp = QMessageBox.question(
            self, "Confirmar data",
            f"A data {data_str} está a {aviso} de hoje.\n\nTem certeza que está correta?",
            QMessageBox.Yes | QMessageBox.No, QMessageBox.No)
        return resp == QMessageBox.Yes

    def _salvar(self):
        row = {k: self._get_text(k) for k in self._campos}
        if not row["Data"]:
            QMessageBox.warning(self, "Atenção", "Data é obrigatória.")
            return
        mes, ano = _mes_ano(row["Data"])
        if mes is None:
            QMessageBox.warning(self, "Atenção",
                "Formato de data inválido.\nUse dd/mm/aaaa ou dd/mm/aaaa hh:mm:ss")
            return
        if not self._data_confirmada(row["Data"]):
            return
        try:
            valor = _parse_valor(row["Valor"]) if row["Valor"] else 0.0
        except ValueError:
            QMessageBox.warning(self, "Atenção", "Valor deve ser numérico.")
            return
        row["Valor"] = valor
        edit_id = self._edit_id
        if edit_id:
            # confirmação antes de atualizar (como no "Aplicar a Selecionados")
            if QMessageBox.question(
                    self, "Confirmar atualização",
                    "Atualizar este registro com os novos dados?",
                    QMessageBox.Yes | QMessageBox.No, QMessageBox.No) != QMessageBox.Yes:
                return
            # guarda o estado anterior para o "Desfazer"
            antes = next((r for r in self._all_rows if r[0] == edit_id), None)
            atualizar(edit_id, row)
            nova = (edit_id, row["Data"], mes, ano, row["Categoria"],
                    row["Sub_Categoria"], row["Transacao"], row["Descricao"], valor)
            self._all_rows = [nova if r[0] == edit_id else r
                              for r in self._all_rows]
            if antes is not None:
                self._registrar_undo("update", [antes])
        else:
            new_id = inserir(row)
            nova = (new_id, row["Data"], mes, ano, row["Categoria"],
                    row["Sub_Categoria"], row["Transacao"], row["Descricao"], valor)
            self._all_rows.append(nova)
            self._registrar_undo("insert", [new_id])
        # combos do formulário e dos filtros (cálculo barato)
        self._atualizar_combos()
        self._atualizar_filtros_combo()
        # atualização incremental da tabela (só a linha afetada)
        if edit_id:
            self._editar_linha_tabela(edit_id, nova)
        else:
            self._inserir_linha_tabela(nova)
        self._limpar()

    def _linha_por_id(self, rid):
        """Índice da linha na tabela cujo id (coluna 0) == rid, ou -1."""
        for i in range(self._table.rowCount()):
            it = self._table.item(i, 0)
            if it and it.text() == str(rid):
                return i
        return -1

    def _reordenar_tabela(self):
        hdr = self._table.horizontalHeader()
        self._table.sortItems(hdr.sortIndicatorSection(), hdr.sortIndicatorOrder())

    def _inserir_linha_tabela(self, r):
        """Adiciona uma única linha nova à tabela (se passar no filtro)."""
        if self._passa_filtro(r):
            self._table.setSortingEnabled(False)
            i = self._table.rowCount()
            self._table.insertRow(i)
            self._montar_item_linha(i, r)
            self._table.setSortingEnabled(True)
            self._reordenar_tabela()
        self._atualizar_soma_status()

    def _editar_linha_tabela(self, rid, r):
        """Atualiza in-place a linha editada (ou insere/remove se mudou o filtro)."""
        i = self._linha_por_id(rid)
        passa = self._passa_filtro(r)
        self._table.setSortingEnabled(False)
        if i >= 0 and passa:
            self._montar_item_linha(i, r)        # atualiza só essa linha
        elif i >= 0 and not passa:
            self._table.removeRow(i)             # saiu do filtro
        elif i < 0 and passa:
            j = self._table.rowCount()
            self._table.insertRow(j)
            self._montar_item_linha(j, r)        # entrou no filtro
        self._table.setSortingEnabled(True)
        if passa:
            self._reordenar_tabela()
        self._atualizar_soma_status()

    def _limpar(self):
        self._carregando_selecao = True
        for key in self._campos:
            self._clear_field(key)
        ultimo = buscar_ultimo_registro()
        if ultimo:
            self._set_text("Data", ultimo["Data"] or "")
            self._set_text("Categoria", ultimo["Categoria"] or "")
            self._atualizar_subcats_form(preservar=False)
            self._set_text("Sub_Categoria", ultimo["Sub_Categoria"] or "")
            self._set_text("Transacao", ultimo["Transacao"] or "")
        # caixa "Hoje": num lançamento novo, volta à preferência salva do usuário
        if getattr(self, "_chk_hoje", None) is not None:
            prefere_hoje = bool(cfg_load().get("data_hoje_auto", True))
            self._set_hoje_silencioso(prefere_hoje)
            if prefere_hoje:
                self._set_text("Data", datetime.date.today().strftime("%d/%m/%Y"))
                self._campos["Data"].setReadOnly(True)
            else:
                self._campos["Data"].setReadOnly(False)
        self._carregando_selecao = False
        self._edit_id = None
        self._dirty.clear()
        self._btn_salvar.setText("Salvar")
        self._btn_salvar.setVisible(True)
        self._btn_lote.setVisible(False)

    def _excluir(self):
        sel = self._table.selectionModel().selectedRows()
        if not sel:
            QMessageBox.information(self, "Info", "Selecione um ou mais registros para excluir.")
            return
        count = len(sel)
        msg = (f"Excluir {count} registros selecionados?"
               if count > 1 else "Excluir registro selecionado?")
        if QMessageBox.question(self, "Confirmar", msg,
                                QMessageBox.Yes | QMessageBox.No) == QMessageBox.Yes:
            rids = [int(self._table.item(idx.row(), 0).text()) for idx in sel]
            linhas = sorted((idx.row() for idx in sel), reverse=True)
            rids_set = set(rids)
            # guarda os registros excluídos para o "Desfazer"
            excluidos = [r for r in self._all_rows if r[0] in rids_set]
            for rid in rids:
                deletar(rid)
            self._registrar_undo("delete", excluidos)
            self._all_rows = [r for r in self._all_rows if r[0] not in rids_set]
            # se o banco ficou vazio, deletar() reinsere o registro dummy:
            # nesse caso faz uma recarga completa para refleti-lo
            if not self._all_rows:
                self._limpar()
                self._carregar()
                return
            # remoção incremental das linhas selecionadas (de baixo p/ cima)
            self._table.setSortingEnabled(False)
            for r in linhas:
                self._table.removeRow(r)
            self._table.setSortingEnabled(True)
            self._atualizar_combos()
            self._atualizar_filtros_combo()
            self._atualizar_soma_status()
            self._limpar()

    # ── desfazer (Ctrl+Z) ─────────────────────────────────
    def _registrar_undo(self, tipo, dados):
        """Guarda a última operação reversível e habilita o botão Desfazer."""
        self._undo = (tipo, list(dados))
        rotulos = {"insert": "inclusão", "update": "edição",
                   "delete": "exclusão", "lote": "edição em lote"}
        self._btn_desfazer.setEnabled(True)
        self._btn_desfazer.setToolTip(
            f"Desfazer última operação: {rotulos.get(tipo, tipo)}  (Ctrl+Z)")

    def _desfazer(self):
        if not self._undo:
            return
        tipo, dados = self._undo
        rotulos = {"insert": "inclusão", "update": "edição",
                   "delete": "exclusão", "lote": "edição em lote"}
        if QMessageBox.question(
                self, "Desfazer",
                f"Desfazer a última operação ({rotulos.get(tipo, tipo)})?",
                QMessageBox.Yes | QMessageBox.No, QMessageBox.Yes) != QMessageBox.Yes:
            return
        if tipo == "insert":
            for rid in dados:
                deletar(rid)
        elif tipo == "delete":
            for tup in dados:
                inserir_registro(tup)
        else:  # update / lote → restaura os valores anteriores
            for tup in dados:
                restaurar_registro(tup)
        self._undo = None
        self._btn_desfazer.setEnabled(False)
        self._btn_desfazer.setToolTip("Desfaz a última operação (Ctrl+Z)")
        self._limpar()
        self._carregar()

    def _marcar_dirty(self, key):
        # ignora mudanças causadas programaticamente durante _on_select
        if getattr(self, "_carregando_selecao", False):
            return
        self._dirty.add(key)

    def _on_select(self):
        sel = self._table.selectionModel().selectedRows()
        if not sel:
            self._btn_lote.setVisible(False)
            self._btn_dup.setVisible(False)
            return
        multi = len(sel) > 1
        self._btn_lote.setVisible(multi)
        self._btn_dup.setVisible(not multi)
        self._btn_salvar.setVisible(not multi)

        # carrega dados da primeira linha selecionada no formulário
        self._carregando_selecao = True
        self._dirty.clear()
        r = sel[0].row()
        self._edit_id = int(self._table.item(r, 0).text())
        # editando um registro existente: data livre e caixa "Hoje" desmarcada
        self._set_hoje_silencioso(False)
        self._campos["Data"].setReadOnly(False)
        self._set_text("Data",          self._table.item(r, 1).text())
        self._set_text("Categoria",     self._table.item(r, 4).text())
        self._atualizar_subcats_form(preservar=False)
        self._set_text("Sub_Categoria", self._table.item(r, 5).text())
        self._set_text("Transacao",     self._table.item(r, 6).text())
        self._set_text("Descricao",     self._table.item(r, 7).text())
        raw = self._table.item(r, 8).data(Qt.UserRole)
        self._set_text("Valor", str(raw) if raw is not None else "")
        self._carregando_selecao = False
        self._btn_salvar.setText("Atualizar" if not multi else "Salvar")

    def _duplicar(self):
        sel = self._table.selectionModel().selectedRows()
        if not sel:
            return
        r = sel[0].row()
        self._carregando_selecao = True
        # duplicar: data livre e caixa "Hoje" desmarcada (data vem do registro)
        self._set_hoje_silencioso(False)
        self._campos["Data"].setReadOnly(False)
        self._set_text("Data",          self._table.item(r, 1).text())
        self._set_text("Categoria",     self._table.item(r, 4).text())
        self._atualizar_subcats_form(preservar=False)
        self._set_text("Sub_Categoria", self._table.item(r, 5).text())
        self._set_text("Transacao",     self._table.item(r, 6).text())
        self._set_text("Descricao",     self._table.item(r, 7).text())
        raw = self._table.item(r, 8).data(Qt.UserRole)
        self._set_text("Valor", str(raw) if raw is not None else "")
        self._carregando_selecao = False
        self._edit_id = None
        self._dirty.clear()
        self._btn_salvar.setText("Salvar")
        self._btn_salvar.setVisible(True)
        self._table.clearSelection()

    def _aplicar_lote(self):
        sel = self._table.selectionModel().selectedRows()
        if not sel or not self._dirty:
            QMessageBox.information(self, "Info",
                "Altere pelo menos um campo antes de aplicar.")
            return
        rids   = [int(self._table.item(idx.row(), 0).text()) for idx in sel]
        campos = sorted(self._dirty)
        nomes  = {"Data": "Data", "Categoria": "Categoria",
                  "Sub_Categoria": "Sub-Categoria", "Transacao": "Transação",
                  "Descricao": "Descrição", "Valor": "Valor"}
        lista  = ", ".join(nomes.get(c, c) for c in campos)
        msg    = (f"Atualizar o(s) campo(s)  【{lista}】\n"
                  f"em {len(rids)} registros selecionados?")
        if QMessageBox.question(self, "Confirmar edição em lote", msg,
                                QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        # guarda o estado anterior dos registros afetados para o "Desfazer"
        rids_set = set(rids)
        antes = [r for r in self._all_rows if r[0] in rids_set]
        self._registrar_undo("lote", antes)
        # busca registro completo e substitui apenas os campos dirty
        con = conectar()
        for rid in rids:
            cur = con.execute(
                "SELECT Data,Categoria,Sub_Categoria,Transacao,Descricao,Valor"
                " FROM registros WHERE id=?", (rid,))
            row_db = cur.fetchone()
            if not row_db:
                continue
            row = dict(zip(
                ["Data","Categoria","Sub_Categoria","Transacao","Descricao","Valor"],
                row_db))
            for campo in campos:
                row[campo] = self._get_text(campo)
            mes, ano = _mes_ano(row["Data"])
            try:
                valor = _parse_valor(row["Valor"]) if row["Valor"] else 0.0
            except ValueError:
                valor = 0.0
            con.execute(
                "UPDATE registros SET Data=?,Mes=?,Ano=?,Categoria=?,Sub_Categoria=?,"
                "Transacao=?,Descricao=?,Valor=? WHERE id=?",
                (row["Data"], mes, ano, row["Categoria"], row["Sub_Categoria"],
                 row["Transacao"], row["Descricao"], valor, rid))
        con.commit()
        con.close()
        self._dirty.clear()
        self._carregar()

    # ── filtros ───────────────────────────────────────────
    def _limpar_filtros(self):
        for ed in self._flt_widgets.values():
            ed.blockSignals(True); ed.clear(); ed.blockSignals(False)
        self._flt_ano.blockSignals(True)
        self._flt_ano.setCurrentIndex(0)
        self._flt_ano.blockSignals(False)
        self._flt_mes.blockSignals(True)
        self._flt_mes.setCurrentIndex(0)
        self._flt_mes.blockSignals(False)
        self._aplicar_filtro()

    def _criterios_filtro(self):
        """Retorna os critérios de filtro atuais como tupla, para reuso."""
        f_data = self._flt_widgets["data"].text().lower()
        f_cat  = self._flt_widgets["cat"].text().lower()
        f_sub  = self._flt_widgets["sub"].text().lower()
        f_tran = self._flt_widgets["tran"].text().lower()
        f_desc = self._flt_widgets["desc"].text().lower()
        f_ano  = self._flt_ano.currentText()
        f_mes  = self._flt_mes.currentText()
        num_mes = int(f_mes.split(" – ")[0]) if f_mes != "(todos)" and " – " in f_mes else None
        num_ano = int(f_ano) if f_ano not in ("", "(todos)") else None
        return (f_data, f_cat, f_sub, f_tran, f_desc, num_ano, num_mes)

    def _passa_filtro(self, r, crit=None):
        """True se a linha r passa nos filtros atuais."""
        f_data, f_cat, f_sub, f_tran, f_desc, num_ano, num_mes = \
            crit if crit is not None else self._criterios_filtro()
        if f_data and f_data not in str(r[1]).lower(): return False
        if f_cat  and f_cat  not in str(r[4]).lower(): return False
        if f_sub  and f_sub  not in str(r[5]).lower(): return False
        if f_tran and f_tran not in str(r[6]).lower(): return False
        if f_desc and f_desc not in str(r[7]).lower(): return False
        if num_ano is not None and r[3] != num_ano:    return False
        if num_mes is not None and r[2] != num_mes:    return False
        return True

    def _montar_item_linha(self, i, r):
        """Cria e posiciona os 9 itens da linha i da tabela a partir de r."""
        for j, v in enumerate(r):
            if j == 8:                          # Valor
                it = item_valor(v)
            elif j in (0, 2, 3):               # id, Mês, Ano
                it = NumericItem(str(v) if v is not None else "")
                it.setData(Qt.UserRole, float(v) if v is not None else 0.0)
                it.setTextAlignment(Qt.AlignCenter)
            elif j == 1:                        # Data — ordena por ISO
                it = NumericItem(str(v) if v is not None else "")
                d = _parse_data(str(v)) if v else None
                sort_key = float(d.strftime("%Y%m%d%H%M%S")) if d else 0.0
                it.setData(Qt.UserRole, sort_key)
                it.setTextAlignment(Qt.AlignCenter)
            else:
                it = QTableWidgetItem(str(v) if v is not None else "")
                it.setTextAlignment(Qt.AlignCenter)
            self._table.setItem(i, j, it)

    def _atualizar_soma_status(self):
        """Recalcula a soma (cabeçalho Valor) e o status, sobre as linhas visíveis."""
        crit = self._criterios_filtro()
        soma = 0.0
        vis = 0
        for r in self._all_rows:
            if self._passa_filtro(r, crit):
                soma += float(r[8] or 0)
                vis += 1
        cor_hex = "#c62828" if soma < 0 else "#1b5e20"
        hdr_item = self._table.horizontalHeaderItem(8)
        hdr_item.setText(f"Valor  |  {fmt_valor(soma)}")
        hdr_item.setForeground(QBrush(QColor(cor_hex)))
        total = len(self._all_rows)
        mostrados = self._table.rowCount()
        if mostrados < vis:
            # exibição limitada: a soma acima considera TODOS os encontrados
            self._status.setText(
                f"Exibindo os {mostrados} lançamentos mais recentes de {vis} "
                f"encontrados" + (f" (base com {total})" if vis < total else "") +
                "  —  use os filtros para chegar aos demais "
                "(a soma acima considera todos os encontrados)")
        else:
            self._status.setText(
                f"Exibindo {vis} de {total} registros" +
                (f"  |  filtro ativo" if vis < total else ""))

    def _ajustar_larguras(self):
        """Restaura larguras salvas ou auto-ajusta apenas na 1ª carga da sessão."""
        hdr = self._table.horizontalHeader()
        hdr.sectionResized.disconnect(self._salvar_layout)
        saved = cfg_load().get("dados_col_widths")
        if saved and len(saved) == self._table.columnCount():
            # layout salvo pelo usuário: restaura direto, ignora auto-ajuste
            for c, w in enumerate(saved):
                self._table.setColumnWidth(c, w)
        elif not self._auto_ajuste_feito:
            # sem layout salvo: auto-ajuste por conteúdo + cabeçalho (uma vez)
            self._table.resizeColumnsToContents()
            fm = self._table.fontMetrics()
            for col in range(self._table.columnCount()):
                hdr_txt = self._table.horizontalHeaderItem(col)
                hdr_w = fm.horizontalAdvance(hdr_txt.text() if hdr_txt else "") + 24
                if hdr_w > hdr.sectionSize(col):
                    hdr.resizeSection(col, hdr_w)
            self._auto_ajuste_feito = True
        hdr.sectionResized.connect(self._salvar_layout)

    @staticmethod
    def _chave_recencia(r):
        """Chave de ordenação por data (mais recente primeiro). Usa Ano/Mes já
        gravados e o dia extraído do texto — barato mesmo com muitos registros."""
        try:
            dia = int(str(r[1])[0:2])
        except (ValueError, TypeError):
            dia = 0
        return (r[3] or 0, r[2] or 0, dia, r[0] or 0)

    def _aplicar_filtro(self):
        crit = self._criterios_filtro()
        # o filtro varre a BASE INTEIRA; o limite é só de exibição
        filtradas = [r for r in self._all_rows if self._passa_filtro(r, crit)]
        limite = int(cfg_load().get("dados_max_linhas", 500))
        if limite > 0 and len(filtradas) > limite:
            # mostra os mais recentes por data (os demais seguem no banco e
            # continuam sendo somados/encontrados pelos filtros)
            filtradas.sort(key=self._chave_recencia, reverse=True)
            filtradas = filtradas[:limite]
        self._table.setSortingEnabled(False)
        self._table.setRowCount(0)
        for r in filtradas:
            # r = (id, Data, Mes, Ano, Categoria, Sub_Categoria, Transacao, Descricao, Valor)
            i = self._table.rowCount()
            self._table.insertRow(i)
            self._montar_item_linha(i, r)
        self._table.setSortingEnabled(True)
        self._atualizar_soma_status()
        self._ajustar_larguras()

    # ── carga ─────────────────────────────────────────────
    def _carregar(self):
        _, rows = buscar_todos()
        self._all_rows = list(rows)
        self._auto_ajuste_feito = False   # recarga completa reavalia larguras
        self._atualizar_combos()
        self._atualizar_filtros_combo()
        self._aplicar_filtro()

    # ── layout de colunas ─────────────────────────────────
    def _salvar_layout(self):
        """Chamado automaticamente ao arrastar qualquer coluna."""
        widths = [self._table.columnWidth(c)
                  for c in range(self._table.columnCount())]
        cfg_save({"dados_col_widths": widths})


    # ── exportação ────────────────────────────────────────
    def _linhas_visiveis(self, tipado=False):
        """Retorna TODAS as linhas que passam no filtro atual (não só as
        exibidas na tabela, que pode estar limitada por "Exibir no máximo"),
        na mesma ordem da coluna escolhida na tabela. Valor vai como número
        puro (sem R$).

        Se tipado=True, converte id/Mês/Ano para inteiro e Data para
        datetime, para que o Excel reconheça os campos como numéricos/data
        em vez de texto.
        """
        crit = self._criterios_filtro()
        filtradas = [r for r in self._all_rows if self._passa_filtro(r, crit)]

        # mesma ordenação que o usuário vê na tabela
        hdr = self._table.horizontalHeader()
        col = hdr.sortIndicatorSection()
        if 0 <= col < len(COLS_DADOS):
            desc = hdr.sortIndicatorOrder() == Qt.DescendingOrder

            def chave(r):
                v = r[col]
                if col in (0, 2, 3, 8):                    # numéricos
                    try:
                        return float(v)
                    except (TypeError, ValueError):
                        return 0.0
                if col == 1:                               # Data
                    d = _parse_data(str(v)) if v else None
                    return float(d.strftime("%Y%m%d%H%M%S")) if d else 0.0
                return "" if v is None else str(v)
            filtradas.sort(key=chave, reverse=desc)

        rows = []
        for r in filtradas:
            row = []
            for j, v in enumerate(r):
                if j == 8:                                 # coluna Valor
                    row.append(v if v is not None else "")
                elif tipado and j in (0, 2, 3):            # id, Mês, Ano → int
                    try:
                        row.append(int(float(v)) if v not in (None, "") else "")
                    except (TypeError, ValueError):
                        row.append(str(v))
                elif tipado and j == 1:                    # Data → datetime
                    txt = "" if v is None else str(v)
                    row.append(_parse_data(txt) or txt)
                else:
                    row.append("" if v is None else str(v))
            rows.append(row)
        return rows

    def _msg_exportados(self, n, path):
        exibidos = self._table.rowCount()
        extra = ""
        if n > exibidos:
            extra = (f"\n\n(Todos os {n} encontrados pelo filtro, "
                     f"não apenas os {exibidos} exibidos na tela.)")
        QMessageBox.information(self, "Sucesso",
            f"{n} registros exportados para:\n{path}{extra}")

    def _exportar_xlsx(self):
        if not OPENPYXL_OK:
            QMessageBox.critical(self, "Erro",
                "openpyxl não instalado.\nExecute: pip install openpyxl")
            return
        path, _ = QFileDialog.getSaveFileName(
            self, "Exportar como XLSX", "", "Excel (*.xlsx)")
        if not path:
            return
        import openpyxl
        from openpyxl.styles import Font, PatternFill, Alignment
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Dados"
        # cabeçalho (sem a soma no texto)
        hdrs = [COLS_DADOS[i] if i != 8 else "Valor"
                for i in range(len(COLS_DADOS))]
        for c, h in enumerate(hdrs, 1):
            cell = ws.cell(row=1, column=c, value=h)
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="4472C4")
            cell.alignment = Alignment(horizontal="center")
        linhas = self._linhas_visiveis(tipado=True)
        for r, row in enumerate(linhas, 2):
            for c, val in enumerate(row, 1):
                cell = ws.cell(row=r, column=c, value=val)
                cell.alignment = Alignment(
                    horizontal="right" if c == len(hdrs) else "center")
                if c == 2 and isinstance(val, datetime.datetime):   # Data
                    cell.number_format = "dd/mm/yyyy hh:mm:ss"
        for col in ws.columns:
            w = max((len(str(c.value or "")) for c in col), default=8)
            ws.column_dimensions[col[0].column_letter].width = min(w + 2, 40)
        wb.save(path)
        self._msg_exportados(len(linhas), path)

    def _exportar_csv(self):
        path, _ = QFileDialog.getSaveFileName(
            self, "Exportar como CSV", "", "CSV (*.csv)")
        if not path:
            return
        import csv
        hdrs = [COLS_DADOS[i] if i != 8 else "Valor"
                for i in range(len(COLS_DADOS))]
        linhas = []
        for row in self._linhas_visiveis(tipado=True):
            nova = []
            for val in row:
                if isinstance(val, datetime.datetime):
                    nova.append(val.strftime("%d/%m/%Y %H:%M:%S"))
                else:
                    nova.append(val)
            linhas.append(nova)
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f, delimiter=";")
            writer.writerow(hdrs)
            writer.writerows(linhas)
        self._msg_exportados(len(linhas), path)

    def refresh(self):
        self._carregar()


# ═══════════════════════════════════════════════════════════
#  BUSCAR NO BANCO: telas (configurar o Pluggy e conferir)
# ═══════════════════════════════════════════════════════════

_RE_ITEM_ID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


def _ids_do_texto(txt):
    """Item IDs colados um por linha (ou separados por vírgula), sem repetir."""
    vistos = []
    for parte in re.split(r"[\s,;]+", txt or ""):
        if parte and parte not in vistos:
            vistos.append(parte)
    return vistos


class _EmSegundoPlano(QObject):
    """Roda uma função fora da tela (a conversa com o Pluggy) e devolve o
    resultado na tela, sem travar o programa enquanto espera."""
    terminou = pyqtSignal(object)
    falhou = pyqtSignal(str)

    def rodar(self, fn):
        def alvo():
            try:
                r = fn()
            except ErroPluggy as e:
                self.falhou.emit(str(e))
            except Exception as e:
                self.falhou.emit(f"Erro inesperado: {e}")
            else:
                self.terminou.emit(r)
        threading.Thread(target=alvo, daemon=True).start()


class _ComboSemRoda(QComboBox):
    """Na tabela, a roda do mouse rola a tabela em vez de trocar a opção."""

    def __init__(self, *a):
        super().__init__(*a)
        self.setFocusPolicy(Qt.StrongFocus)

    def wheelEvent(self, e):
        if self.hasFocus():
            super().wheelEvent(e)
        else:
            e.ignore()


class DialogoPluggy(QDialog):
    """Configura o acesso ao Pluggy: Client ID, Client Secret e os Item IDs."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowTitle("Buscar no banco: configurar o Pluggy")
        self.setMinimumWidth(640)
        self._estado = pluggy_load()
        self._nomes = {}
        self._tarefa = None
        lay = QVBoxLayout(self)
        info = QLabel(
            "O <b>Pluggy Passport</b> é grátis para ler as suas próprias contas pelo Open "
            "Finance. Lá, em <b>Acesso via API</b>, escolha os bancos, clique em <b>Criar "
            "acesso</b> e copie para cá o Client ID, o Client Secret e o Item ID de cada "
            "banco. O passo a passo está no manual, na seção 4.4.")
        info.setWordWrap(True)
        lay.addWidget(info)
        lay.addWidget(_btn("Abrir o Pluggy Passport", "#1565C0",
                           lambda: QDesktopServices.openUrl(QUrl(PLUGGY_PASSPORT)), 200),
                      0, Qt.AlignLeft)
        form = QFormLayout()
        form.setLabelAlignment(Qt.AlignRight)
        self._cid = QLineEdit(self._estado.get("client_id", ""))
        self._sec = QLineEdit()
        self._sec.setEchoMode(QLineEdit.Password)
        if _segredo_abre_aqui(self._estado):
            self._sec.setPlaceholderText("já guardado (deixe em branco para manter)")
        self._itens = QPlainTextEdit("\n".join(self._estado.get("itens") or []))
        self._itens.setPlaceholderText("um Item ID por linha (um para cada banco)")
        self._itens.setFixedHeight(self._itens.fontMetrics().lineSpacing() * 4 + 16)
        form.addRow("Client ID:", self._cid)
        form.addRow("Client Secret:", self._sec)
        dica = QLabel("O Client Secret fica guardado com a proteção do Windows: só o seu "
                      "usuário do Windows, neste computador, consegue abri-lo. Os códigos "
                      "ficam na pasta do programa, e não vão junto com a base.")
        dica.setWordWrap(True)
        dica.setStyleSheet("color:#607d8b; font-size:11px;")
        form.addRow("", dica)
        form.addRow("Item IDs:", self._itens)
        lay.addLayout(form)
        aprendeu = QHBoxLayout()
        self._lbl_aprendido = QLabel()
        self._lbl_aprendido.setWordWrap(True)
        self._lbl_aprendido.setStyleSheet("color:#607d8b;")
        aprendeu.addWidget(self._lbl_aprendido, 1)
        self._bt_esquecer = _btn("Esquecer o que aprendeu", "#ef6c00", self._esquecer, 190)
        self._bt_esquecer.setToolTip(
            "Apaga as Categorias, Sub-Categorias e Transações que o programa aprendeu nas "
            "buscas. Use se a sua base mudou (por exemplo, depois de importar uma planilha "
            "corrigida). A conexão e a lista do que já veio do banco continuam.")
        aprendeu.addWidget(self._bt_esquecer, 0, Qt.AlignTop)
        lay.addLayout(aprendeu)
        self._mostrar_aprendido()
        self._resultado = QLabel("")
        self._resultado.setWordWrap(True)
        self._resultado.setTextInteractionFlags(Qt.TextSelectableByMouse)
        lay.addWidget(self._resultado)
        bts = QHBoxLayout()
        self._bt_apagar = _btn("Apagar estes dados", "#f44336", self._apagar, 150)
        self._bt_apagar.setVisible(bool(self._estado.get("client_id")
                                        or self._estado.get("client_secret")
                                        or self._estado.get("segredos")))
        bts.addWidget(self._bt_apagar)
        bts.addStretch()
        self._bt_testar = _btn("Testar conexão", "#1565C0", self._testar, 140)
        bts.addWidget(self._bt_testar)
        bt_cancelar = QPushButton("Cancelar")
        bt_cancelar.clicked.connect(self.reject)
        bts.addWidget(bt_cancelar)
        bts.addWidget(_btn("Salvar", "#4CAF50", self._salvar, 100))
        lay.addLayout(bts)

    def _mostrar(self, txt, cor):
        self._resultado.setText(txt)
        self._resultado.setStyleSheet(f"color:{cor};")
        QTimer.singleShot(0, self.adjustSize)      # o texto pode ocupar mais linhas

    def _ler_campos(self):
        cid = self._cid.text().strip()
        segredo = self._sec.text().strip()
        itens = _ids_do_texto(self._itens.toPlainText())
        erro = None
        if not cid:
            erro = "Cole o Client ID."
        elif not segredo and not _segredo_abre_aqui(self._estado):
            erro = "Cole o Client Secret."
        elif not itens:
            erro = "Cole o Item ID de pelo menos um banco."
        elif cid in itens or (segredo and segredo in itens):
            erro = ("Um dos Item IDs é igual ao Client ID ou ao Client Secret. O Item ID "
                    "aparece embaixo de cada banco, em “Conexões na API”.")
        if erro:
            self._mostrar(erro, "#c62828")
            return None
        return cid, segredo, itens

    def _testar(self):
        campos = self._ler_campos()
        if not campos:
            return
        cid, segredo, itens = campos
        if not segredo:
            try:
                segredo = _segredo_guardado(self._estado)
            except ErroPluggy as e:
                self._mostrar(str(e), "#c62828")
                return
        self._bt_testar.setEnabled(False)
        self._mostrar("Testando a conexão com o Pluggy…", "#1565C0")
        self._tarefa = _EmSegundoPlano(self)
        self._tarefa.terminou.connect(self._testou)
        self._tarefa.falhou.connect(self._falhou)
        estado = {"client_id": cid, "itens": itens}
        self._tarefa.rodar(lambda: testar_pluggy(estado, segredo))

    def _testou(self, resumo):
        self._bt_testar.setEnabled(True)
        partes, tudo_certo = [], True
        for iid, banco, contas, certo in resumo:
            tudo_certo &= certo
            if certo and banco:
                self._nomes[iid] = banco
            partes.append(f"<b>{html_escape(banco or 'Item ID ' + iid)}</b>: {html_escape(contas)}")
        if tudo_certo:
            self._mostrar("Tudo certo! O programa consegue ler: " + "; ".join(partes)
                          + ". Agora clique em <b>Salvar</b>.", "#1b5e20")
        else:
            self._mostrar("<br>".join(partes), "#c62828")

    def _falhou(self, txt):
        self._bt_testar.setEnabled(True)
        self._mostrar(html_escape(txt), "#c62828")

    def _salvar(self):
        campos = self._ler_campos()
        if not campos:
            return
        cid, segredo, itens = campos
        estranhos = [i for i in itens if not _RE_ITEM_ID.match(i)]
        if estranhos and QMessageBox.question(
                self, "Conferir os Item IDs",
                f"Este Item ID não está no formato de costume:\n{estranhos[0]}\n\n"
                "Salvar assim mesmo?", QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        estado = pluggy_load()
        estado["client_id"] = cid
        if segredo:
            try:
                guardar_segredo(estado, segredo)
            except Exception as e:
                QMessageBox.critical(self, "Erro",
                                     f"Não consegui guardar o Client Secret protegido:\n{e}")
                return
        estado["itens"] = itens
        nomes = {**(estado.get("nomes") or {}), **self._nomes}
        estado["nomes"] = {i: n for i, n in nomes.items() if i in itens}
        try:
            pluggy_save(estado)
        except OSError as e:
            QMessageBox.critical(self, "Erro", f"Não consegui salvar a configuração:\n{e}")
            return
        self.accept()

    def _mostrar_aprendido(self):
        n = pluggy_quanto_aprendeu(pluggy_load())
        if n:
            self._lbl_aprendido.setText(
                f"Nas buscas, o programa já aprendeu {n} "
                f"{'sugestão' if n == 1 else 'sugestões'} de categoria.")
        else:
            self._lbl_aprendido.setText("O programa ainda não aprendeu nenhuma categoria nas buscas.")
        self._bt_esquecer.setEnabled(bool(n))

    def _esquecer(self):
        if QMessageBox.question(
                self, "Esquecer o que o programa aprendeu",
                "Esquecer as Categorias, Sub-Categorias e Transações que o programa aprendeu "
                "nas buscas do banco?\n\n"
                "Use isto se a sua base mudou (por exemplo, depois de importar uma planilha "
                "corrigida): senão ele continua sugerindo as categorias antigas.\n\n"
                "A conexão com o Pluggy e a lista do que já veio do banco continuam. "
                "Nas próximas buscas, ele aprende de novo, com a base atual e com o que "
                "você confirmar.",
                QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        try:
            pluggy_esquecer_aprendido()
        except OSError as e:
            QMessageBox.critical(self, "Erro", f"Não consegui apagar:\n{e}")
            return
        self._mostrar_aprendido()
        self._mostrar("Pronto: o programa esqueceu o que tinha aprendido.", "#1b5e20")

    def _apagar(self):
        if QMessageBox.question(
                self, "Apagar os dados do Pluggy",
                "Apagar o Client ID, o Client Secret e os Item IDs?\n\n"
                "Os lançamentos já gravados no programa continuam lá.",
                QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        estado = pluggy_load()
        for k in ("client_id", "client_secret", "segredos", "itens", "nomes"):
            estado.pop(k, None)
        try:
            pluggy_save(estado)
        except OSError as e:
            QMessageBox.critical(self, "Erro", f"Não consegui apagar:\n{e}")
            return
        self.accept()


class DialogoConferirBanco(QDialog):
    """Mostra o que veio do banco para a pessoa acertar as categorias e
    escolher o que gravar."""
    COLS = ["", "Data", "Banco", "Descrição", "Valor", "Categoria", "Sub-Categoria",
            "Transação", "Observação"]

    def __init__(self, linhas, avisos=(), parent=None, tirar_fatura=True):
        super().__init__(parent)
        self.setWindowTitle("Conferir os lançamentos do banco")
        self._linhas = linhas
        self._ids_cat = {nome: cid for cid, nome in listar_categorias()}
        self._subs = {}
        self._propagando = False
        self._ancora, self._shift, self._em_lote = None, False, False   # marcar com Shift
        transacoes = [n for _, n in listar_transacoes()]
        lay = QVBoxLayout(self)
        n = len(linhas)
        topo = QLabel(
            f"<b>{'Chegou 1 lançamento novo' if n == 1 else f'Chegaram {n} lançamentos novos'}"
            " do banco.</b> Confira a Categoria, a Sub-Categoria e a Transação, e desmarque o "
            "que não quiser gravar. A Descrição também pode ser mudada (dois cliques nela).")
        topo.setWordWrap(True)
        lay.addWidget(topo)
        for a in avisos:
            lb = QLabel(a)
            lb.setWordWrap(True)
            lb.setStyleSheet("color:#e65100; font-weight:bold;")
            lay.addWidget(lb)
        t = self._tab = QTableWidget(n, len(self.COLS))
        t.setHorizontalHeaderLabels(self.COLS)
        t.verticalHeader().setVisible(False)
        t.setEditTriggers(QAbstractItemView.DoubleClicked | QAbstractItemView.EditKeyPressed)
        t.setSelectionBehavior(QAbstractItemView.SelectRows)
        t.setSelectionMode(QAbstractItemView.ExtendedSelection)
        t.setStyleSheet("QTableWidget::item:selected, QTableWidget::item:selected:!active "
                        "{ background-color: #BBDEFB; color: #263238; }")
        for i, ln in enumerate(linhas):
            chk = QTableWidgetItem()
            chk.setFlags(Qt.ItemIsUserCheckable | Qt.ItemIsEnabled | Qt.ItemIsSelectable)
            chk.setCheckState(Qt.Checked if ln["marcado"] else Qt.Unchecked)
            t.setItem(i, 0, chk)
            for j, txt in ((1, ln["Data"]), (2, ln["Banco"])):
                it = QTableWidgetItem(txt)
                it.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
                t.setItem(i, j, it)
            it = QTableWidgetItem(ln["Descricao"])
            it.setFlags(Qt.ItemIsEnabled | Qt.ItemIsEditable | Qt.ItemIsSelectable)
            it.setToolTip(ln["Descricao"])
            t.setItem(i, 3, it)
            it = QTableWidgetItem(fmt_valor(ln["Valor"]))
            it.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
            it.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
            it.setForeground(QBrush(cor_valor(ln["Valor"])))
            t.setItem(i, 4, it)
            cb_cat = _ComboSemRoda()
            cb_cat.addItems([""] + list(self._ids_cat))
            if ln["Categoria"] and cb_cat.findText(ln["Categoria"]) < 0:
                cb_cat.addItem(ln["Categoria"])
            cb_cat.setCurrentText(ln["Categoria"])
            cb_sub = _ComboSemRoda()
            self._encher_subs(cb_sub, ln["Categoria"], ln["Sub_Categoria"])
            cb_tran = _ComboSemRoda()
            cb_tran.addItems([""] + transacoes)
            if ln["Transacao"] and cb_tran.findText(ln["Transacao"]) < 0:
                cb_tran.addItem(ln["Transacao"])
            cb_tran.setCurrentText(ln["Transacao"])
            cb_cat.currentTextChanged.connect(lambda txt, i=i: self._mudou_categoria(i, txt))
            cb_sub.currentTextChanged.connect(lambda txt, i=i: self._mudou_sub(i, txt))
            t.setCellWidget(i, 5, cb_cat)
            t.setCellWidget(i, 6, cb_sub)
            t.setCellWidget(i, 7, cb_tran)
            it = QTableWidgetItem()
            it.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
            t.setItem(i, 8, it)
            self._mostrar_obs(i)
        t.resizeColumnsToContents()
        t.setColumnWidth(3, min(max(t.columnWidth(3), 220), 340))
        for j in (5, 6, 7):
            t.setColumnWidth(j, max(t.columnWidth(j), 130))
        t.setColumnWidth(8, min(t.columnWidth(8), 300))
        t.horizontalHeader().setStretchLastSection(True)
        # do tamanho da tabela, sem passar da tela
        largura = sum(t.columnWidth(j) for j in range(t.columnCount())) + 48
        tela = QApplication.primaryScreen()
        maximo = int(tela.availableGeometry().width() * 0.95) if tela else 1400
        self.resize(max(900, min(largura, maximo)), 640)
        t.itemChanged.connect(self._mudou_item)
        t.viewport().installEventFilter(self)
        t.installEventFilter(self)
        t.setContextMenuPolicy(Qt.CustomContextMenu)
        t.customContextMenuRequested.connect(self._menu)
        lay.addWidget(t, 1)
        baixo = QHBoxLayout()
        bt_todos = QPushButton("Marcar todos")
        bt_todos.clicked.connect(lambda: self._marcar_todos(True))
        bt_nenhum = QPushButton("Desmarcar todos")
        bt_nenhum.clicked.connect(lambda: self._marcar_todos(False))
        self._contador = QLabel()
        baixo.addWidget(bt_todos)
        baixo.addWidget(bt_nenhum)
        meses = sorted({(d.year, d.month) for d in (_parse_data(ln["Data"]) for ln in linhas) if d})
        self._cb_mes = None
        if len(meses) > 1:
            cb = self._cb_mes = QComboBox()
            cb.addItem("Só o mês…", None)
            for ano, mes in meses:
                cb.addItem(f"{NOMES_MESES[mes]}/{ano}", (ano, mes))
            cb.setToolTip("Deixa marcado só o que é do mês escolhido. Nele, o que parece já "
                          "lançado e o pagamento da fatura continuam desmarcados.")
            cb.activated.connect(self._so_o_mes)
            baixo.addWidget(cb)
        baixo.addSpacing(12)
        baixo.addWidget(self._contador, 1)
        bt_cancelar = QPushButton("Cancelar")
        bt_cancelar.clicked.connect(self.reject)
        baixo.addWidget(bt_cancelar)
        self._bt_gravar = _btn("Gravar os marcados", "#4CAF50", self._gravar, 170)
        baixo.addWidget(self._bt_gravar)
        lay.addLayout(baixo)
        self._chk_fatura = QCheckBox("Tirar os pagamentos de fatura do cartão "
                                     "(as compras do cartão já vêm uma a uma)")
        self._chk_fatura.setChecked(bool(tirar_fatura))
        self._chk_fatura.setToolTip(
            "Gravar as compras do cartão e também o pagamento da fatura contaria o mesmo gasto "
            "duas vezes. Desligue se o cartão não está conectado no Pluggy: aí o pagamento da "
            "fatura é o único registro desse gasto.\nSe o programa não reconheceu um pagamento "
            "de fatura (ou se enganou), use o botão direito na linha.")
        self._chk_fatura.toggled.connect(self._tirar_fatura)
        self._chk_fatura.setVisible(any(ln.get("fatura") for ln in linhas))
        lay.addWidget(self._chk_fatura)
        obs = QLabel("Para marcar ou desmarcar vários de uma vez: clique na caixinha do primeiro "
                     "e, segurando Shift, na do último (ou selecione as linhas e use o botão "
                     "direito). O que ficar desmarcado não volta na próxima busca, a não ser que "
                     "você marque “Mostrar de novo os que deixei de fora”, na aba Importar.")
        obs.setWordWrap(True)
        obs.setStyleSheet("color:#607d8b; font-size:11px;")
        lay.addWidget(obs)
        self._contar()

    def _encher_subs(self, cb, categoria, atual=""):
        if categoria not in self._subs:
            cid = self._ids_cat.get(categoria)
            self._subs[categoria] = [nome for _, nome in listar_subcategorias(cid)] if cid else []
        cb.blockSignals(True)
        cb.clear()
        cb.addItems([""] + self._subs[categoria])
        if atual and cb.findText(atual) < 0:
            cb.addItem(atual)
        cb.setCurrentText(atual or "")
        cb.blockSignals(False)

    def _mudou_categoria(self, i, txt):
        self._encher_subs(self._tab.cellWidget(i, 6), txt)
        if self._propagando or not txt:
            return
        # os outros lançamentos iguais (mesma descrição) ainda sem categoria vão junto
        self._propagando = True
        try:
            for k, ln in enumerate(self._linhas):
                cb = self._tab.cellWidget(k, 5)
                if k != i and ln["chave"] == self._linhas[i]["chave"] and not cb.currentText():
                    cb.setCurrentText(txt)
        finally:
            self._propagando = False

    def _mudou_sub(self, i, txt):
        if self._propagando or not txt:
            return
        cat = self._tab.cellWidget(i, 5).currentText()
        usual = []

        def preencher_transacao(k):
            """Transação em branco: a que você costuma usar nesta Categoria/Sub-Categoria."""
            cb = self._tab.cellWidget(k, 7)
            if cb.currentText():
                return
            if not usual:
                usual.append(transacao_usual(cat, txt))
            if usual[0]:
                if cb.findText(usual[0]) < 0:
                    cb.addItem(usual[0])
                cb.setCurrentText(usual[0])

        self._propagando = True
        try:
            preencher_transacao(i)
            for k, ln in enumerate(self._linhas):
                if k == i or ln["chave"] != self._linhas[i]["chave"]:
                    continue
                cb_cat, cb_sub = self._tab.cellWidget(k, 5), self._tab.cellWidget(k, 6)
                if not cb_cat.currentText():        # ainda sem categoria: vai a dupla toda
                    cb_cat.setCurrentText(cat)
                if cb_cat.currentText() == cat and not cb_sub.currentText():
                    cb_sub.setCurrentText(txt)
                    preencher_transacao(k)
        finally:
            self._propagando = False

    def _marcado(self, i):
        return self._tab.item(i, 0).checkState() == Qt.Checked

    def _marcar_todos(self, sim):
        self._marcar_linhas(range(self._tab.rowCount()), Qt.Checked if sim else Qt.Unchecked)

    def _marcar_linhas(self, linhas, estado):
        self._em_lote = True
        try:
            for k in linhas:
                self._tab.item(k, 0).setCheckState(estado)
        finally:
            self._em_lote = False
        self._contar()

    def _mudou_item(self, it):
        if self._em_lote:
            return
        if it.column() == 0:
            i = it.row()
            shift = self._shift or bool(QApplication.keyboardModifiers() & Qt.ShiftModifier)
            self._shift = False
            if shift and self._ancora is not None and self._ancora != i:
                de, ate = sorted((self._ancora, i))
                self._marcar_linhas(range(de, ate + 1), it.checkState())
            self._ancora = i
        self._contar()

    def eventFilter(self, obj, ev):
        tab = getattr(self, "_tab", None)
        if tab is not None:
            if obj is tab.viewport() and ev.type() in (QEvent.MouseButtonPress,
                                                       QEvent.MouseButtonRelease):
                self._shift = bool(ev.modifiers() & Qt.ShiftModifier)
            elif obj is tab and ev.type() == QEvent.KeyPress:
                self._shift = False
                linhas = sorted({ix.row() for ix in tab.selectionModel().selectedRows()})
                if ev.key() == Qt.Key_Space and len(linhas) > 1:
                    atual = tab.item(tab.currentRow(), 0) if tab.currentRow() >= 0 else None
                    marcar = not (atual is not None and atual.checkState() == Qt.Checked)
                    self._marcar_linhas(linhas, Qt.Checked if marcar else Qt.Unchecked)
                    return True
        return super().eventFilter(obj, ev)

    def _menu(self, pos):
        tab = self._tab
        linhas = sorted({ix.row() for ix in tab.selectionModel().selectedRows()})
        linha = tab.rowAt(pos.y())
        if linha >= 0 and linha not in linhas:
            linhas = [linha]
        if not linhas:
            return
        qual = "esta linha" if len(linhas) == 1 else f"as {len(linhas)} linhas selecionadas"
        m = QMenu(self)
        marcar = m.addAction(f"Marcar {qual}")
        desmarcar = m.addAction(f"Desmarcar {qual}")
        m.addSeparator()
        eh = m.addAction("É pagamento de fatura do cartão")
        nao_eh = m.addAction("Não é pagamento de fatura")
        esc = m.exec_(tab.viewport().mapToGlobal(pos))
        if esc is marcar:
            self._marcar_linhas(linhas, Qt.Checked)
        elif esc is desmarcar:
            self._marcar_linhas(linhas, Qt.Unchecked)
        elif esc in (eh, nao_eh):
            self._definir_fatura(linhas, esc is eh)

    def _mostrar_obs(self, i):
        ln = self._linhas[i]
        it = self._tab.item(i, 8)
        nota = ln["nota"] or (f"No banco: {ln['cat_banco']}" if ln["cat_banco"] else "")
        dica = nota
        if ln.get("par"):
            dica = ("Já existe no programa um lançamento com o mesmo dia e valor"
                    + (f": {' '.join(ln['ja_lancado'].split())}" if ln.get("ja_lancado") else "")
                    + ". Por isso este veio desmarcado, com as categorias daquele."
                    " Se for outro gasto, é só marcar.")
        elif ln.get("sumiu"):
            dica = ("Este lançamento já tinha sido gravado, mas não está mais no programa "
                    "(foi apagado, ou a data ou o valor foram mudados na aba Dados). "
                    "Marque para gravar de novo.")
        elif ln.get("fatura"):
            dica = ("Pagamento da fatura do cartão: as compras do cartão já vêm uma a uma. "
                    "Se não for, use o botão direito > Não é pagamento de fatura.")
        it.setText(nota)
        it.setToolTip(dica)
        it.setForeground(QBrush(QColor("#e65100" if ln["nota"] else "#263238")))

    def _definir_fatura(self, linhas, sim):
        """A pessoa diz que estas linhas são (ou não são) pagamento de fatura; as
        outras com a mesma descrição vão junto, e o programa lembra na gravação."""
        chaves = {self._linhas[i]["chave"] for i in linhas}
        afetadas = [k for k, ln in enumerate(self._linhas) if k in linhas or ln["chave"] in chaves]
        tirar = self._chk_fatura.isChecked()
        self._em_lote = True
        try:
            for k in afetadas:
                ln = self._linhas[k]
                ln["fatura"], ln["fatura_mudou"] = sim, True
                ln["nota"] = _nota_conferencia(ln)
                self._mostrar_obs(k)
                self._tab.item(k, 0).setCheckState(
                    Qt.Checked if _sugerido(ln, tirar) else Qt.Unchecked)
        finally:
            self._em_lote = False
        if sim:
            self._chk_fatura.setVisible(True)
        self._contar()

    def _tirar_fatura(self, tirar):
        faturas = [k for k, ln in enumerate(self._linhas) if ln.get("fatura")]
        self._em_lote = True
        try:
            for k in faturas:
                self._tab.item(k, 0).setCheckState(
                    Qt.Checked if _sugerido(self._linhas[k], tirar) else Qt.Unchecked)
        finally:
            self._em_lote = False
        self._contar()

    def tirar_fatura(self) -> bool:
        return self._chk_fatura.isChecked()

    def _so_o_mes(self, idx):
        alvo = self._cb_mes.itemData(idx)
        self._cb_mes.setCurrentIndex(0)
        if not alvo:
            return
        alvo, primeira = tuple(alvo), None
        self._em_lote = True
        try:
            for i, ln in enumerate(self._linhas):
                d = _parse_data(ln["Data"])
                dentro = bool(d) and (d.year, d.month) == alvo
                if dentro and primeira is None:
                    primeira = i
                sugerido = _sugerido(ln, self._chk_fatura.isChecked())
                self._tab.item(i, 0).setCheckState(
                    Qt.Checked if dentro and sugerido else Qt.Unchecked)
        finally:
            self._em_lote = False
        self._contar()
        if primeira is not None:
            self._tab.scrollToItem(self._tab.item(primeira, 1), QAbstractItemView.PositionAtTop)

    def _contar(self):
        marcados = [i for i in range(self._tab.rowCount()) if self._marcado(i)]
        soma = sum(self._linhas[i]["Valor"] for i in marcados)
        self._contador.setText(f"{len(marcados)} de {len(self._linhas)} marcados · "
                               f"soma dos marcados: {fmt_valor(round(soma, 2))}")

    def _linha(self, i):
        ln = dict(self._linhas[i])
        ln["Descricao"] = self._tab.item(i, 3).text().strip()
        ln["Categoria"] = self._tab.cellWidget(i, 5).currentText()
        ln["Sub_Categoria"] = self._tab.cellWidget(i, 6).currentText()
        ln["Transacao"] = self._tab.cellWidget(i, 7).currentText()
        return ln

    def marcadas(self):
        return [self._linha(i) for i in range(self._tab.rowCount()) if self._marcado(i)]

    def desmarcadas(self):
        return [self._linha(i) for i in range(self._tab.rowCount()) if not self._marcado(i)]

    def _gravar(self):
        if not any(self._marcado(i) for i in range(self._tab.rowCount())):
            if QMessageBox.question(
                    self, "Nenhum marcado",
                    "Nenhum lançamento está marcado. Deixar todos de fora?",
                    QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
                return
        self.accept()


# ═══════════════════════════════════════════════════════════
#  ABA IMPORTAÇÃO
# ═══════════════════════════════════════════════════════════

class AbaImport(QWidget):
    def __init__(self, aba_form: AbaForm):
        super().__init__()
        self._aba_form = aba_form
        self._build()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(12, 16, 12, 8)
        root.setSpacing(10)

        if not PANDAS_OK:
            root.addWidget(QLabel(
                "pandas não instalado.\nExecute: pip install pandas openpyxl xlrd"))
            return

        # ── título centralizado ───────────────────────────
        title = QLabel("Importar Arquivo")
        title.setAlignment(Qt.AlignCenter)
        title.setStyleSheet("font-size:16px; font-weight:bold; margin-bottom:6px;")
        root.addWidget(title)

        # ── container centralizado com formulário ─────────
        center_container = QWidget()
        center_layout = QHBoxLayout(center_container)
        center_layout.setContentsMargins(0, 0, 0, 0)

        form_widget = QWidget()
        form_widget.setMaximumWidth(500)
        form_layout = QFormLayout(form_widget)
        form_layout.setSpacing(10)
        form_layout.setContentsMargins(0, 0, 0, 0)
        form_layout.setLabelAlignment(Qt.AlignRight)

        # Arquivo
        arq_lbl = QLabel("Arquivo:")
        arq_row = QHBoxLayout()
        self._path = QLineEdit()
        self._path.setReadOnly(True)
        self._path.setMinimumWidth(260)
        btn_browse = QPushButton("...")
        btn_browse.setFixedWidth(36)
        btn_browse.clicked.connect(self._browse)
        arq_row.addWidget(self._path)
        arq_row.addWidget(btn_browse)
        form_layout.addRow(arq_lbl, arq_row)

        # Planilha modelo (para quem não tem uma planilha pronta)
        btn_modelo = QPushButton("Baixar planilha modelo…")
        btn_modelo.setToolTip("Salva uma planilha Excel com as colunas que a importação\n"
                              "reconhece, para você preencher e importar aqui.")
        btn_modelo.clicked.connect(self._baixar_modelo)
        form_layout.addRow(QLabel("Modelo:"), btn_modelo)

        # Separador CSV
        sep_lbl = QLabel("Separador CSV:")
        self._sep = QLineEdit(";")
        self._sep.setFixedWidth(40)
        form_layout.addRow(sep_lbl, self._sep)

        center_layout.addStretch()
        center_layout.addWidget(form_widget)
        center_layout.addStretch()
        root.addWidget(center_container)

        # ── modo de importação (label + radio buttons centrados) ──
        modo_lbl = QLabel("Modo de importação:")
        modo_lbl.setAlignment(Qt.AlignCenter)
        modo_lbl.setStyleSheet("font-weight:bold; font-size:15px; margin-top:4px;")
        root.addWidget(modo_lbl)

        radio_container = QWidget()
        radio_layout = QHBoxLayout(radio_container)
        radio_layout.setContentsMargins(0, 0, 0, 0)
        self._rb_add = QRadioButton("Acrescentar ao banco existente")
        self._rb_ow  = QRadioButton("Sobrescrever banco (apaga tudo antes)")
        self._rb_ow.setStyleSheet("color:#c62828; font-size:15px; font-weight:bold")
        self._rb_add.setChecked(True)
        radio_layout.addStretch()
        radio_layout.addWidget(self._rb_add)
        radio_layout.addSpacing(20)
        radio_layout.addWidget(self._rb_ow)
        radio_layout.addStretch()
        root.addWidget(radio_container)

        # ── botão Importar centralizado ───────────────────
        btn_container = QWidget()
        btn_layout = QHBoxLayout(btn_container)
        btn_layout.setContentsMargins(0, 4, 0, 4)
        btn_imp = QPushButton("Importar")
        btn_imp.setStyleSheet(
            "QPushButton{background:#4CAF50;color:white;border-radius:6px;"
            "padding:10px 28px;font-weight:bold;font-size:14px;}"
            "QPushButton:hover{background:#43A047;border:1px solid rgba(0,0,0,0.2);}"
        )
        btn_imp.setFixedWidth(180)
        btn_imp.clicked.connect(self._importar)
        self._btn_imp = btn_imp
        btn_layout.addStretch()
        btn_layout.addWidget(btn_imp)
        btn_layout.addStretch()
        root.addWidget(btn_container)

        # ── status centralizado ───────────────────────────
        self._status = QLabel("")
        self._status.setAlignment(Qt.AlignCenter)
        root.addWidget(self._status)

        # ── buscar no banco (Pluggy) ──────────────────────
        self._montar_banco(root)

        # ── preview (preenche espaço restante) ────────────
        grp_prev = QGroupBox("Pré-visualização (20 primeiras linhas)")
        lay_prev = QVBoxLayout(grp_prev)
        self._preview = QTableWidget(0, 0)
        self._preview.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self._preview.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeToContents)
        self._preview.verticalHeader().setVisible(False)
        lay_prev.addWidget(self._preview)
        root.addWidget(grp_prev, 1)

    # ── buscar no banco (Pluggy) ──────────────────────────
    def _montar_banco(self, root):
        grp = QGroupBox("Buscar no banco (Open Finance pelo Pluggy)")
        lay = QVBoxLayout(grp)
        l1 = QHBoxLayout()
        self._lbl_bancos = QLabel()
        self._lbl_bancos.setWordWrap(True)
        l1.addWidget(self._lbl_bancos, 1)
        bt_cfg = QPushButton("Configurar…")
        bt_cfg.clicked.connect(self._configurar_pluggy)
        l1.addWidget(bt_cfg)
        l1.addSpacing(10)
        l1.addWidget(QLabel("Trazer a partir de:"))
        self._desde = QDateEdit()
        self._desde.setCalendarPopup(True)
        self._desde.setDisplayFormat("dd/MM/yyyy")
        l1.addWidget(self._desde)
        self._btn_buscar = _btn("Buscar no banco", "#1565C0", self._buscar_no_banco, 150)
        l1.addWidget(self._btn_buscar)
        lay.addLayout(l1)
        l2 = QHBoxLayout()
        self._status_banco = QLabel("")
        self._status_banco.setWordWrap(True)
        l2.addWidget(self._status_banco, 1)
        self._chk_de_novo = QCheckBox("Mostrar de novo os que deixei de fora")
        l2.addWidget(self._chk_de_novo)
        lay.addLayout(l2)
        root.addWidget(grp)
        self._tarefa_banco = None
        self._atualizar_banco()

    def _mostrar_banco(self, txt, cor="#424242"):
        self._status_banco.setText(txt)
        self._status_banco.setStyleSheet(f"color:{cor};")

    def _atualizar_banco(self, nova_data=True):
        estado = pluggy_load()
        if pluggy_configurado(estado):
            nomes = estado.get("nomes") or {}
            lista = [nomes.get(i) or f"conexão {i[:8]}…" for i in estado["itens"]]
            self._lbl_bancos.setText("Bancos: <b>" + html_escape(", ".join(lista)) + "</b>")
        else:
            self._lbl_bancos.setText("Traz os lançamentos direto do seu banco. "
                                     "Para começar, clique em <b>Configurar…</b>")
        self._desde.setMaximumDate(QDate.currentDate())
        if nova_data:
            d = data_inicial_sugerida(estado)
            self._desde.setDate(QDate(d.year, d.month, d.day))
        quando = estado.get("ultima_busca_em")
        self._mostrar_banco(f"Última busca: {quando}." if quando else "", "#607d8b")

    def _pluggy_de_outra_base(self):
        if not pluggy_de_outra_base():
            return False
        QMessageBox.information(
            self, "Buscar no banco",
            "Os códigos do Buscar no banco deste programa estão guardados com a senha de outra "
            "base protegida. Abra aquela base (Configurações > Banco de Dados) para usá-los.")
        return True

    def _configurar_pluggy(self):
        if self._pluggy_de_outra_base():
            return
        dlg = DialogoPluggy(self)
        if dlg.exec_() != QDialog.Accepted:
            return
        self._atualizar_banco()
        if pluggy_configurado(pluggy_load()):
            self._mostrar_banco("Pronto! Agora é só clicar em Buscar no banco.", "#1b5e20")

    def _buscar_no_banco(self):
        if self._pluggy_de_outra_base():
            return
        estado = pluggy_load()
        if not pluggy_configurado(estado):
            self._configurar_pluggy()
            return
        q = self._desde.date()
        desde = datetime.date(q.year(), q.month(), q.day())
        self._btn_buscar.setEnabled(False)
        self._mostrar_banco("Buscando no Pluggy…", "#1565C0")
        self._tarefa_banco = _EmSegundoPlano(self)
        self._tarefa_banco.terminou.connect(lambda r: self._chegou_do_banco(r, desde))
        self._tarefa_banco.falhou.connect(self._falhou_banco)
        self._tarefa_banco.rodar(lambda: buscar_no_pluggy(estado, desde))

    def _falhou_banco(self, txt):
        self._btn_buscar.setEnabled(True)
        self._mostrar_banco(txt, "#c62828")

    def _chegou_do_banco(self, resultado, desde):
        self._btn_buscar.setEnabled(True)
        linhas, avisos, nomes = resultado
        estado = pluggy_load()
        estado["nomes"] = {**(estado.get("nomes") or {}), **nomes}
        estado["ultima_busca"] = datetime.date.today().isoformat()
        estado["ultima_busca_em"] = f"{datetime.datetime.now():%d/%m/%Y às %H:%M}"
        try:
            pluggy_save(estado)
        except OSError:
            pass
        prep = preparar_conferencia(linhas, estado, self._chk_de_novo.isChecked())
        self._atualizar_banco(nova_data=False)     # a data escolhida fica até gravar
        if not prep:
            msg = f"Nenhum lançamento novo desde {desde:%d/%m/%Y}."
            self._mostrar_banco(" ".join([msg] + avisos), "#e65100" if avisos else "#1b5e20")
            return
        if len(prep) > 300:
            self._mostrar_banco(f"Montando a conferência de {len(prep)} lançamentos…", "#1565C0")
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            QApplication.processEvents()
            dlg = DialogoConferirBanco(prep, avisos, self, estado.get("tirar_fatura", True))
        finally:
            QApplication.restoreOverrideCursor()
        if dlg.exec_() != QDialog.Accepted:
            self._mostrar_banco("Nada foi gravado. Os lançamentos voltam na próxima busca.",
                                "#607d8b")
            return
        marcadas, desmarcadas = dlg.marcadas(), dlg.desmarcadas()
        estado["tirar_fatura"] = dlg.tirar_fatura()
        try:
            n = gravar_do_banco(marcadas, desmarcadas, estado)
        except Exception as e:
            self._mostrar_banco(f"Erro ao gravar: {e}", "#c62828")
            return
        self._aba_form.refresh()
        self._atualizar_banco()
        msg = (f"{n} lançamento{'s' if n != 1 else ''} do banco "
               f"gravado{'s' if n != 1 else ''}")
        if desmarcadas:
            msg += f"; {len(desmarcadas)} ficou de fora" if len(desmarcadas) == 1 else \
                f"; {len(desmarcadas)} ficaram de fora"
        self._mostrar_banco(msg + ".", "#1b5e20")

    def _baixar_modelo(self):
        if not OPENPYXL_OK:
            QMessageBox.critical(self, "Erro",
                "openpyxl não instalado.\nExecute: pip install openpyxl")
            return
        path, _ = QFileDialog.getSaveFileName(
            self, "Salvar planilha modelo", "modelo_importacao.xlsx", "Excel (*.xlsx)")
        if not path:
            return
        if not path.lower().endswith(".xlsx"):
            path += ".xlsx"
        try:
            gerar_modelo_importacao(path)
        except Exception as e:            # ex.: arquivo aberto no Excel
            QMessageBox.critical(self, "Erro",
                f"Não foi possível salvar a planilha modelo:\n{e}")
            return
        if QMessageBox.question(self, "Planilha modelo salva",
                f"Planilha modelo salva em:\n{path}\n\n"
                "Preencha a aba Lançamentos (as instruções e alguns exemplos "
                "estão na aba Como preencher) e depois importe aqui.\n\n"
                "Abrir a planilha agora?",
                QMessageBox.Yes | QMessageBox.No) == QMessageBox.Yes:
            QDesktopServices.openUrl(QUrl.fromLocalFile(path))

    def _browse(self):
        path, _ = QFileDialog.getOpenFileName(
            self, "Selecionar arquivo", "",
            "Planilhas (*.csv *.xls *.xlsx);;Todos (*.*)")
        if path:
            self._path.setText(path)
            self._load_preview(path)

    def _ler(self, path):
        ext = os.path.splitext(path)[1].lower()
        if ext == ".csv":
            sep = self._sep.text() or ";"
            try:
                return pd.read_csv(path, sep=sep, encoding="utf-8-sig", dtype=str)
            except UnicodeDecodeError:
                return pd.read_csv(path, sep=sep, encoding="latin1", dtype=str)
        elif ext == ".xlsx":
            return pd.read_excel(path, dtype=str, engine="openpyxl")
        elif ext == ".xls":
            return pd.read_excel(path, dtype=str, engine="xlrd")
        raise ValueError(f"Formato não suportado: {ext}")

    def _load_preview(self, path):
        try:
            df = self._ler(path)
            self._preview.clear()
            self._preview.setColumnCount(len(df.columns))
            self._preview.setHorizontalHeaderLabels(list(df.columns))
            self._preview.setRowCount(min(20, len(df)))
            # a coluna de data aparece como será gravada (dd/mm/aaaa)
            nomes = [str(c).lower().strip() for c in df.columns]
            col_data = next((j for j, n in enumerate(nomes) if n in ("data e hora", "data")),
                            next((j for j, n in enumerate(nomes) if n.startswith("data")), None))
            for i, (_, row) in enumerate(df.head(20).iterrows()):
                for j, v in enumerate(row):
                    txt = _celula(v)
                    if j == col_data and txt:
                        txt = _normalizar_data(txt)
                    it = QTableWidgetItem(txt)
                    self._preview.setItem(i, j, it)
            self._status.setText(f"{len(df)} linhas encontradas.")
            self._status.setStyleSheet("color:#1b5e20")
        except Exception as e:
            self._status.setText(f"Erro: {e}")
            self._status.setStyleSheet("color:#c62828")

    def _importar(self):
        path = self._path.text().strip()
        if not path:
            QMessageBox.warning(self, "Atenção", "Selecione um arquivo primeiro.")
            return
        modo = "sobrescrever" if self._rb_ow.isChecked() else "acrescentar"
        if modo == "sobrescrever":
            msg = ("Isso apagará TODOS os lançamentos e também as Categorias, "
                   "Sub-Categorias e Transações cadastradas. Elas serão criadas de novo "
                   "a partir da planilha, com a grafia dela.\n\n"
                   "Se quiser guardar a base atual, faça antes um backup "
                   "(Configurações > Fazer backup).\n\nContinuar?")
        else:
            msg = (f"Acrescentar os registros de\n{os.path.basename(path)}\n"
                   "à base atual?")
        if QMessageBox.question(self, "Confirmar", msg,
                QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        # Bloqueia o botão durante a importação (evita cliques repetidos)
        self._btn_imp.setEnabled(False)
        QApplication.processEvents()
        try:
            df = self._ler(path)
            n = importar_df(df, modo)
            # Limpa a seleção: um novo clique não reimporta o mesmo arquivo
            self._path.clear()
            self._preview.clear()
            self._preview.setRowCount(0)
            self._preview.setColumnCount(0)
            self._status.setText(
                f"{n} registros importados com sucesso "
                f"({os.path.basename(path)}).")
            self._status.setStyleSheet("color:#1b5e20")
            self._aba_form.refresh()
        except Exception as e:
            self._status.setText(f"Erro: {e}")
            self._status.setStyleSheet("color:#c62828")
        finally:
            self._btn_imp.setEnabled(True)


# ═══════════════════════════════════════════════════════════
#  ABA CATEGORIAS (gerenciamento de Categoria/Sub-Categoria/Transação)
# ═══════════════════════════════════════════════════════════

class AbaCategorias(QWidget):
    """Cadastro de Categorias, Sub-Categorias (vinculadas a uma Categoria) e
    Transações, usados como listas fechadas nos combos da aba Dados."""

    def __init__(self, aba_form: AbaForm):
        super().__init__()
        self._aba_form = aba_form
        self._build()
        self._recarregar_categorias()
        self._recarregar_transacoes()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(12, 10, 12, 10)
        root.setSpacing(8)

        info = QLabel(
            "Cadastre aqui as Categorias, Sub-Categorias e Transações que poderão ser "
            "escolhidas na aba \"Dados\". Cada Sub-Categoria pertence a uma Categoria.")
        info.setStyleSheet("color:#555; font-size:11px;")
        info.setWordWrap(True)
        root.addWidget(info)

        cols = QHBoxLayout()
        cols.setSpacing(12)

        # ── Categorias ─────────────────────────────────────
        grp_cat = QGroupBox("Categorias")
        lay_cat = QVBoxLayout(grp_cat)
        self._lst_cat = QListWidget()
        self._lst_cat.currentItemChanged.connect(self._on_categoria_selecionada)
        lay_cat.addWidget(self._lst_cat)
        row_cat = QHBoxLayout()
        row_cat.addWidget(_btn("Adicionar", "#4CAF50", self._add_categoria, 90))
        row_cat.addWidget(_btn("Renomear",  "#1565C0", self._ren_categoria, 90))
        row_cat.addWidget(_btn("Excluir",   "#f44336", self._del_categoria, 90))
        lay_cat.addLayout(row_cat)
        cols.addWidget(grp_cat, 1)

        # ── Sub-Categorias ──────────────────────────────────
        grp_sub = QGroupBox("Sub-Categorias")
        lay_sub = QVBoxLayout(grp_sub)
        self._lbl_sub = QLabel("Selecione uma categoria à esquerda")
        self._lbl_sub.setStyleSheet("color:#777; font-size:11px;")
        lay_sub.addWidget(self._lbl_sub)
        self._lst_sub = QListWidget()
        lay_sub.addWidget(self._lst_sub)
        row_sub = QHBoxLayout()
        row_sub.addWidget(_btn("Adicionar", "#4CAF50", self._add_subcategoria, 90))
        row_sub.addWidget(_btn("Renomear",  "#1565C0", self._ren_subcategoria, 90))
        row_sub.addWidget(_btn("Excluir",   "#f44336", self._del_subcategoria, 90))
        lay_sub.addLayout(row_sub)
        cols.addWidget(grp_sub, 1)

        # ── Transações ──────────────────────────────────────
        grp_tran = QGroupBox("Transações")
        lay_tran = QVBoxLayout(grp_tran)
        self._lst_tran = QListWidget()
        lay_tran.addWidget(self._lst_tran)
        row_tran = QHBoxLayout()
        row_tran.addWidget(_btn("Adicionar", "#4CAF50", self._add_transacao, 90))
        row_tran.addWidget(_btn("Renomear",  "#1565C0", self._ren_transacao, 90))
        row_tran.addWidget(_btn("Excluir",   "#f44336", self._del_transacao, 90))
        lay_tran.addLayout(row_tran)
        cols.addWidget(grp_tran, 1)

        root.addLayout(cols, 1)

    # ── recarregar listas ─────────────────────────────────
    def recarregar(self):
        """Recarrega todas as listas (ex.: após importação em outra aba)."""
        self._recarregar_categorias()
        self._recarregar_transacoes()

    def _recarregar_categorias(self):
        atual = self._lst_cat.currentItem().text() if self._lst_cat.currentItem() else None
        self._lst_cat.clear()
        for cid, nome in listar_categorias():
            item = QListWidgetItem(nome)
            item.setData(Qt.UserRole, cid)
            self._lst_cat.addItem(item)
        if atual:
            for i in range(self._lst_cat.count()):
                if self._lst_cat.item(i).text() == atual:
                    self._lst_cat.setCurrentRow(i)
                    return
        self._recarregar_subcategorias()

    def _recarregar_subcategorias(self):
        item = self._lst_cat.currentItem()
        self._lst_sub.clear()
        if not item:
            self._lbl_sub.setText("Selecione uma categoria à esquerda")
            return
        self._lbl_sub.setText(f"Sub-categorias de: {item.text()}")
        cid = item.data(Qt.UserRole)
        for sid, nome in listar_subcategorias(cid):
            sub_item = QListWidgetItem(nome)
            sub_item.setData(Qt.UserRole, sid)
            self._lst_sub.addItem(sub_item)

    def _recarregar_transacoes(self):
        self._lst_tran.clear()
        for tid, nome in listar_transacoes():
            item = QListWidgetItem(nome)
            item.setData(Qt.UserRole, tid)
            self._lst_tran.addItem(item)

    def _on_categoria_selecionada(self, *_):
        self._recarregar_subcategorias()

    def _avisar_form(self):
        """Atualiza a aba Dados (combos e tabela) após qualquer alteração de cadastro."""
        self._aba_form.refresh()

    # ── Categorias ─────────────────────────────────────────
    def _add_categoria(self):
        nome, ok = QInputDialog.getText(self, "Nova Categoria", "Nome da categoria:")
        if not ok or not nome.strip():
            return
        ok, msg = inserir_categoria(nome)
        if not ok:
            QMessageBox.warning(self, "Atenção", msg)
            return
        self._recarregar_categorias()
        self._avisar_form()

    def _ren_categoria(self):
        item = self._lst_cat.currentItem()
        if not item:
            QMessageBox.information(self, "Info", "Selecione uma categoria.")
            return
        novo, ok = QInputDialog.getText(self, "Renomear Categoria", "Novo nome:",
                                         text=item.text())
        if not ok or not novo.strip():
            return
        ok, msg = renomear_categoria(item.data(Qt.UserRole), novo)
        if not ok:
            QMessageBox.warning(self, "Atenção", msg)
            return
        self._recarregar_categorias()
        self._avisar_form()

    def _del_categoria(self):
        item = self._lst_cat.currentItem()
        if not item:
            QMessageBox.information(self, "Info", "Selecione uma categoria.")
            return
        if QMessageBox.question(self, "Confirmar",
                f"Excluir a categoria \"{item.text()}\"?",
                QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        ok, msg = excluir_categoria(item.data(Qt.UserRole))
        if not ok:
            QMessageBox.warning(self, "Não foi possível excluir", msg)
            return
        self._recarregar_categorias()
        self._avisar_form()

    # ── Sub-Categorias ──────────────────────────────────────
    def _categoria_atual_id(self):
        item = self._lst_cat.currentItem()
        return item.data(Qt.UserRole) if item else None

    def _add_subcategoria(self):
        cid = self._categoria_atual_id()
        if cid is None:
            QMessageBox.information(self, "Info", "Selecione primeiro uma categoria.")
            return
        nome, ok = QInputDialog.getText(self, "Nova Sub-Categoria", "Nome da sub-categoria:")
        if not ok or not nome.strip():
            return
        ok, msg = inserir_subcategoria(nome, cid)
        if not ok:
            QMessageBox.warning(self, "Atenção", msg)
            return
        self._recarregar_subcategorias()
        self._avisar_form()

    def _ren_subcategoria(self):
        item = self._lst_sub.currentItem()
        if not item:
            QMessageBox.information(self, "Info", "Selecione uma sub-categoria.")
            return
        novo, ok = QInputDialog.getText(self, "Renomear Sub-Categoria", "Novo nome:",
                                         text=item.text())
        if not ok or not novo.strip():
            return
        ok, msg = renomear_subcategoria(item.data(Qt.UserRole), novo)
        if not ok:
            QMessageBox.warning(self, "Atenção", msg)
            return
        self._recarregar_subcategorias()
        self._avisar_form()

    def _del_subcategoria(self):
        item = self._lst_sub.currentItem()
        if not item:
            QMessageBox.information(self, "Info", "Selecione uma sub-categoria.")
            return
        if QMessageBox.question(self, "Confirmar",
                f"Excluir a sub-categoria \"{item.text()}\"?",
                QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        ok, msg = excluir_subcategoria(item.data(Qt.UserRole))
        if not ok:
            QMessageBox.warning(self, "Não foi possível excluir", msg)
            return
        self._recarregar_subcategorias()
        self._avisar_form()

    # ── Transações ───────────────────────────────────────────
    def _add_transacao(self):
        nome, ok = QInputDialog.getText(self, "Nova Transação", "Nome da transação:")
        if not ok or not nome.strip():
            return
        ok, msg = inserir_transacao(nome)
        if not ok:
            QMessageBox.warning(self, "Atenção", msg)
            return
        self._recarregar_transacoes()
        self._avisar_form()

    def _ren_transacao(self):
        item = self._lst_tran.currentItem()
        if not item:
            QMessageBox.information(self, "Info", "Selecione uma transação.")
            return
        novo, ok = QInputDialog.getText(self, "Renomear Transação", "Novo nome:",
                                         text=item.text())
        if not ok or not novo.strip():
            return
        ok, msg = renomear_transacao(item.data(Qt.UserRole), novo)
        if not ok:
            QMessageBox.warning(self, "Atenção", msg)
            return
        self._recarregar_transacoes()
        self._avisar_form()

    def _del_transacao(self):
        item = self._lst_tran.currentItem()
        if not item:
            QMessageBox.information(self, "Info", "Selecione uma transação.")
            return
        if QMessageBox.question(self, "Confirmar",
                f"Excluir a transação \"{item.text()}\"?",
                QMessageBox.Yes | QMessageBox.No) != QMessageBox.Yes:
            return
        ok, msg = excluir_transacao(item.data(Qt.UserRole))
        if not ok:
            QMessageBox.warning(self, "Não foi possível excluir", msg)
            return
        self._recarregar_transacoes()
        self._avisar_form()


# ═══════════════════════════════════════════════════════════
#  ABA TABELA DINÂMICA
# ═══════════════════════════════════════════════════════════

def abrir_janela_mostrar(parent, btn, nome, visiveis, ocultos, escondidos,
                         ao_mudar, dica_extra="", rotulo=None):
    """Janela "Mostrar itens" (Tabela Dinâmica e Dashboard).

    Lógica da tela: MARCADO = aparece. Internamente o chamador guarda os
    itens ESCONDIDOS (conjunto `escondidos`, alterado aqui): assim as
    configurações salvas seguem valendo e itens novos (ex.: uma categoria
    criada depois) já aparecem, sem precisar marcá-los.

    visiveis  — itens que podem aparecer com a seleção atual
    ocultos   — itens escondidos fora da seleção atual (listados no fim,
                desmarcados, para poderem voltar a ser mostrados)
    ao_mudar  — chamado após cada mudança (uma vez só em Marcar/Desmarcar
                todos)
    rotulo    — texto exibido para cada item (padrão: o próprio valor)
    """
    if rotulo is None:
        rotulo = lambda s: s if s.strip() else "(em branco)"
    excluidos = escondidos
    pop = QFrame(parent, Qt.Popup)
    pop.setAttribute(Qt.WA_DeleteOnClose)
    pop.setFrameShape(QFrame.StyledPanel)
    pop.setStyleSheet("QFrame#excl { background: palette(window); }")
    pop.setObjectName("excl")
    lay = QVBoxLayout(pop)
    lay.setContentsMargins(8, 8, 8, 8)
    lay.setSpacing(6)

    lay.addWidget(QLabel(f"<b>Mostrar itens — {nome}</b>"))
    dica = "Marque o que <b>deve aparecer</b>."
    if dica_extra:
        dica += "<br>" + dica_extra
    lbl_dica = QLabel(dica)
    lbl_dica.setStyleSheet("color:#555; font-size:11px;")
    lay.addWidget(lbl_dica)

    # botões no topo: sempre visíveis, por maior que seja a lista
    linha_btn = QHBoxLayout()
    b_marcar = QPushButton("Marcar todos")
    b_desmarcar = QPushButton("Desmarcar todos")
    linha_btn.addWidget(b_marcar)
    linha_btn.addWidget(b_desmarcar)
    lay.addLayout(linha_btn)

    busca = QLineEdit()
    busca.setPlaceholderText("Pesquisar…")
    busca.setClearButtonEnabled(True)
    lay.addWidget(busca)

    interno = QWidget()
    lay_int = QVBoxLayout(interno)
    lay_int.setContentsMargins(2, 2, 2, 2)
    lay_int.setSpacing(0)

    estado = {"lote": False}
    checks = []

    def on_toggle(s, marcado):
        if marcado:
            excluidos.discard(s)     # marcado → mostra
        else:
            excluidos.add(s)         # desmarcado → esconde
        if not estado["lote"]:
            ao_mudar()

    def novo_check(s):
        chk = QCheckBox(rotulo(s))
        chk.setStyleSheet("QCheckBox { padding:3px 6px; }")
        chk.setChecked(s not in excluidos)
        chk.toggled.connect(lambda m, s=s: on_toggle(s, m))
        lay_int.addWidget(chk)
        checks.append(chk)
        return chk

    for s in visiveis:
        novo_check(s)
    chk_ocultos = []
    lbl_ocultos = None
    if ocultos:
        lbl_ocultos = QLabel("Escondidos, fora da seleção atual:")
        lbl_ocultos.setStyleSheet(
            "color:#777; font-size:11px; margin-top:6px;"
            "border-top:1px solid #ccc; padding-top:4px;")
        lay_int.addWidget(lbl_ocultos)
        chk_ocultos = [novo_check(s) for s in ocultos]
    if not checks:
        vazio = QLabel("Nenhum item com os filtros atuais.")
        vazio.setStyleSheet("color:#777; padding:6px;")
        lay_int.addWidget(vazio)
        b_marcar.setEnabled(False)
        b_desmarcar.setEnabled(False)
        busca.setEnabled(False)
    lay_int.addStretch()

    scroll = QScrollArea()
    scroll.setWidget(interno)
    scroll.setWidgetResizable(True)
    scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
    lay.addWidget(scroll)

    def marcar(valor):
        # com pesquisa ativa, vale só para os itens encontrados
        estado["lote"] = True
        try:
            for chk in checks:
                if not chk.isHidden():
                    chk.setChecked(valor)
        finally:
            estado["lote"] = False
        ao_mudar()
    b_marcar.clicked.connect(lambda: marcar(True))
    b_desmarcar.clicked.connect(lambda: marcar(False))

    def filtrar(txt):
        t = txt.strip().lower()
        for chk in checks:
            chk.setHidden(bool(t) and t not in chk.text().lower())
        if lbl_ocultos is not None:
            lbl_ocultos.setHidden(all(c.isHidden() for c in chk_ocultos))
        b_marcar.setText("Marcar encontrados" if t else "Marcar todos")
        b_desmarcar.setText("Desmarcar encontrados" if t else "Desmarcar todos")
    busca.textChanged.connect(filtrar)

    QShortcut(QKeySequence(Qt.Key_Escape), pop, pop.close)

    # tamanho: cresce com a lista até ~55% da altura da tela; dali em
    # diante a lista rola (os botões continuam no topo)
    pos = btn.mapToGlobal(btn.rect().bottomLeft())
    tela = QApplication.screenAt(pos) or QApplication.primaryScreen()
    area = tela.availableGeometry()
    interno.adjustSize()
    barra = scroll.verticalScrollBar().sizeHint().width()
    alt = min(interno.sizeHint().height() + 6, int(area.height() * 0.55))
    # largura já prevendo o texto maior dos botões ("…encontrados"),
    # para a janela não mudar de tamanho durante a pesquisa
    fm = b_marcar.fontMetrics()
    larg_btn = fm.horizontalAdvance("Desmarcar encontrados") + 24
    for b in (b_marcar, b_desmarcar):
        b.setMinimumWidth(larg_btn)
    larg = min(max(interno.sizeHint().width() + barra + 8,
                   2 * larg_btn + linha_btn.spacing(), 260), 560)
    scroll.setFixedSize(larg, max(alt, 60))
    pop.adjustSize()

    # mantém a janela dentro da tela
    x = min(pos.x(), area.right() - pop.width())
    y = pos.y()
    if y + pop.height() > area.bottom():
        y = max(area.top(), area.bottom() - pop.height())
    pop.move(max(area.left(), x), y)
    pop.show()
    busca.setFocus()


ALL_DIM = ["Ano", "Mes", "Categoria", "Sub_Categoria", "Transacao", "Descricao"]

class AbaPivot(QWidget):
    def __init__(self):
        super().__init__()
        self._export_rows = []
        self._build()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(12, 8, 12, 8)
        root.setSpacing(6)

        # ── estrutura ─────────────────────────────────────
        grp_str = QGroupBox("Estrutura")
        lay_str = QGridLayout(grp_str)
        lay_str.setSpacing(6)

        def lbl(t): return QLabel(t)
        def combo(vals, default):
            cb = QComboBox(); cb.addItems(vals)
            cb.setCurrentText(default); return cb

        lay_str.addWidget(lbl("Linha 1 (grupo):"),    0, 0, Qt.AlignRight)
        self._row1 = combo(ALL_DIM, "Categoria")
        lay_str.addWidget(self._row1, 0, 1)
        self._btn_excl1 = QPushButton("Mostrar itens ▼")
        self._btn_excl1.setFixedWidth(130)
        self._btn_excl1.clicked.connect(lambda: self._abrir_menu_exclusao(1))
        lay_str.addWidget(self._btn_excl1, 0, 2)

        lay_str.addWidget(lbl("Linha 2 (subgrupo):"), 0, 3, Qt.AlignRight)
        self._row2 = combo(["(nenhuma)"] + ALL_DIM, "Descricao")
        lay_str.addWidget(self._row2, 0, 4)
        self._btn_excl2 = QPushButton("Mostrar itens ▼")
        self._btn_excl2.setFixedWidth(130)
        self._btn_excl2.clicked.connect(lambda: self._abrir_menu_exclusao(2))
        lay_str.addWidget(self._btn_excl2, 0, 5)

        lay_str.addWidget(lbl("Colunas:"),            0, 6, Qt.AlignRight)
        self._cols = combo(["(nenhuma)"] + ALL_DIM, "Mes")
        lay_str.addWidget(self._cols, 0, 7)

        lay_str.addWidget(lbl("Agregar:"),            1, 0, Qt.AlignRight)
        self._agg = combo(["sum", "count", "mean", "min", "max"], "sum")
        self._agg.setFixedWidth(90)
        lay_str.addWidget(self._agg, 1, 1)

        self._chk_total = QCheckBox("Total Geral"); self._chk_total.setChecked(True)
        lay_str.addWidget(self._chk_total, 1, 3, 1, 2)
        self._chk_pct = QCheckBox("Mostrar como %"); self._chk_pct.setChecked(False)
        lay_str.addWidget(self._chk_pct, 1, 5, 1, 2)
        root.addWidget(grp_str)

        # sets de exclusão e estado de expansão (populados dinamicamente)
        self._excluidos1 = set()
        self._excluidos2 = set()
        self._expandidos = set()  # nomes dos grupos expandidos

        # ── filtros ───────────────────────────────────────
        grp_flt = QGroupBox("Filtros de Relatório")
        lay_flt = QGridLayout(grp_flt)
        lay_flt.setSpacing(6)

        lay_flt.addWidget(lbl("Ano:"),           0, 0, Qt.AlignRight)
        self._f_ano  = QComboBox(); self._f_ano.setFixedWidth(80)
        lay_flt.addWidget(self._f_ano, 0, 1)

        lay_flt.addWidget(lbl("Mês:"),           0, 2, Qt.AlignRight)
        self._f_mes  = QComboBox(); self._f_mes.setMinimumWidth(150)
        lay_flt.addWidget(self._f_mes, 0, 3)

        lay_flt.addWidget(lbl("Categoria:"),     0, 4, Qt.AlignRight)
        self._f_cat  = QComboBox(); self._f_cat.setMinimumWidth(160)
        lay_flt.addWidget(self._f_cat, 0, 5)

        lay_flt.addWidget(lbl("Transação:"),     1, 0, Qt.AlignRight)
        self._f_tran = QComboBox(); self._f_tran.setMinimumWidth(200)
        lay_flt.addWidget(self._f_tran, 1, 1, 1, 2)

        lay_flt.addWidget(lbl("Sub-Categoria:"), 1, 4, Qt.AlignRight)
        self._f_sub  = QComboBox(); self._f_sub.setMinimumWidth(160)
        lay_flt.addWidget(self._f_sub, 1, 5)

        # radio buttons: todos / somente positivos / somente negativos
        lay_flt.addWidget(lbl("Valores:"), 2, 0, Qt.AlignRight)
        self._rb_todos = QRadioButton("Todos");          self._rb_todos.setChecked(True)
        self._rb_pos   = QRadioButton("Somente positivos")
        self._rb_neg   = QRadioButton("Somente negativos")
        self._rb_grp   = QButtonGroup(self)
        for rb in (self._rb_todos, self._rb_pos, self._rb_neg):
            self._rb_grp.addButton(rb)
        rb_row = QHBoxLayout()
        rb_row.setSpacing(16)
        for rb in (self._rb_todos, self._rb_pos, self._rb_neg):
            rb_row.addWidget(rb)
        rb_row.addStretch()
        lay_flt.addLayout(rb_row, 2, 1, 1, 5)

        # filtro por período (faixa de datas)
        self._chk_periodo = QCheckBox("Filtrar por período:")
        lay_flt.addWidget(self._chk_periodo, 3, 0, Qt.AlignRight)
        per_row = QHBoxLayout()
        per_row.setSpacing(6)
        per_row.addWidget(lbl("De:"))
        self._dt_de = QDateEdit(); self._dt_de.setCalendarPopup(True)
        self._dt_de.setDisplayFormat("dd/MM/yyyy")
        self._dt_de.setDate(QDate.currentDate())
        self._dt_de.setEnabled(False)
        per_row.addWidget(self._dt_de)
        per_row.addWidget(lbl("Até:"))
        self._dt_ate = QDateEdit(); self._dt_ate.setCalendarPopup(True)
        self._dt_ate.setDisplayFormat("dd/MM/yyyy")
        self._dt_ate.setDate(QDate.currentDate())
        self._dt_ate.setEnabled(False)
        per_row.addWidget(self._dt_ate)
        per_row.addStretch()
        lay_flt.addLayout(per_row, 3, 1, 1, 5)
        self._chk_periodo.toggled.connect(self._on_toggle_periodo)
        root.addWidget(grp_flt)

        # ── botões expandir/recolher ──────────────────────
        btn_tree_row = QHBoxLayout()
        btn_exp = QPushButton("▼  Expandir Tudo")
        btn_rec = QPushButton("▶  Recolher Tudo")
        btn_fit = QPushButton("↔  Ajustar Colunas")
        for b in (btn_exp, btn_rec):
            b.setFixedHeight(28)
            b.setFixedWidth(150)
        btn_fit.setFixedHeight(28)
        btn_fit.setFixedWidth(160)
        btn_exp.clicked.connect(lambda: self._tree.expandAll())
        btn_rec.clicked.connect(lambda: self._tree.collapseAll())
        btn_fit.clicked.connect(self._ajustar_larguras_colunas)
        btn_tree_row.addWidget(btn_exp)
        btn_tree_row.addWidget(btn_rec)
        btn_tree_row.addWidget(btn_fit)
        btn_tree_row.addStretch()
        root.addLayout(btn_tree_row)

        # ── resultado ─────────────────────────────────────
        self._tree = QTreeWidget()
        self._tree.setAlternatingRowColors(False)
        self._tree.setUniformRowHeights(True)
        self._tree.setRootIsDecorated(True)
        self._tree.setSortingEnabled(False)
        self._tree.header().setSectionResizeMode(QHeaderView.Interactive)
        self._tree.setFont(QFont("Segoe UI", 11))
        # ordenação por clique no cabeçalho (manual, sobre os dados)
        self._sort_col  = None    # None = ordem padrão (alfabética por grupo)
        self._sort_desc = True
        hdr = self._tree.header()
        hdr.setSectionsClickable(True)
        hdr.setSortIndicatorShown(True)
        hdr.sectionClicked.connect(self._on_header_click)
        # persistência das larguras: salva o que o usuário arrastar; a flag
        # _gerando evita salvar as mudanças programáticas feitas durante _gerar
        self._gerando = False
        hdr.sectionResized.connect(self._on_col_resized)
        root.addWidget(self._tree, 1)

        self._status = QLabel("")
        self._status.setStyleSheet("color:#555")
        root.addWidget(self._status)

        # ── conectar sinais para auto-gerar ───────────────
        for cb in (self._row1, self._row2, self._cols, self._agg,
                   self._f_ano, self._f_mes, self._f_cat, self._f_tran, self._f_sub):
            cb.currentIndexChanged.connect(self._gerar)
        for chk in (self._chk_total, self._chk_pct):
            chk.stateChanged.connect(self._gerar)
        for rb in (self._rb_todos, self._rb_pos, self._rb_neg):
            rb.toggled.connect(self._gerar)
        self._chk_periodo.toggled.connect(self._gerar)
        self._dt_de.dateChanged.connect(self._gerar)
        self._dt_ate.dateChanged.connect(self._gerar)

        self._tree.itemExpanded.connect(
            lambda item: self._on_expansao(item, True))
        self._tree.itemCollapsed.connect(
            lambda item: self._on_expansao(item, False))

        self._atualizar_filtros()
        self._restaurar_config_pivot()

    # ── dados ─────────────────────────────────────────────
    def _carregar_df(self):
        if not PANDAS_OK:
            return None
        cols, rows = buscar_todos()
        if not rows:
            return pd.DataFrame(columns=["id","Data","Mes","Ano","Categoria",
                                         "Sub_Categoria","Transacao","Descricao","Valor"])
        df = pd.DataFrame(rows, columns=cols)
        df["Valor"] = pd.to_numeric(df["Valor"], errors="coerce").fillna(0)
        df["Mes"]   = pd.to_numeric(df["Mes"],   errors="coerce")
        df["Ano"]   = pd.to_numeric(df["Ano"],   errors="coerce")
        df["_DataDT"] = pd.to_datetime(df["Data"], dayfirst=True,
                                        errors="coerce", format="mixed")
        return df

    def _on_toggle_periodo(self, ligado):
        self._dt_de.setEnabled(ligado)
        self._dt_ate.setEnabled(ligado)
        if ligado:
            hoje = QDate.currentDate()
            self._dt_de.blockSignals(True);  self._dt_de.setDate(hoje);  self._dt_de.blockSignals(False)
            self._dt_ate.blockSignals(True); self._dt_ate.setDate(hoje); self._dt_ate.blockSignals(False)

    def _atualizar_filtros(self):
        df = self._carregar_df()
        todos = ["(todos)"]
        if df is None or df.empty:
            for cb in (self._f_ano, self._f_cat, self._f_tran, self._f_sub, self._f_mes):
                cb.blockSignals(True)
                cb.clear()
                cb.addItems(todos)
                cb.blockSignals(False)
            self._tree.clear()
            return
        anos  = todos + sorted(df["Ano"].dropna().unique().astype(int).astype(str).tolist())
        cats  = todos + sorted(df["Categoria"].dropna().unique().tolist())
        trans = todos + sorted(df["Transacao"].dropna().unique().tolist())
        subs  = todos + sorted(df["Sub_Categoria"].dropna().unique().tolist())
        meses = todos + [f"{i} – {NOMES_MESES[i]}" for i in range(1, 13)]
        for cb, vals in ((self._f_ano, anos), (self._f_cat, cats),
                         (self._f_tran, trans), (self._f_sub, subs),
                         (self._f_mes, meses)):
            cur = cb.currentText()
            cb.blockSignals(True)
            cb.clear(); cb.addItems(vals)
            # sem escolha ainda (texto vazio), fica "(todos)": não escolhe
            # sozinho o item em branco dos lançamentos sem categoria/sub/transação
            idx = cb.findText(cur) if cur else -1
            if idx >= 0: cb.setCurrentIndex(idx)
            cb.blockSignals(False)

    # ── restaurar configuração salva ──────────────────────
    def _restaurar_config_pivot(self):
        cfg = cfg_load().get("pivot_config")
        if not cfg:
            return
        # block signals during restore to avoid multiple _gerar calls
        widgets = [self._row1, self._row2, self._cols, self._agg,
                   self._f_ano, self._f_mes, self._f_cat, self._f_tran, self._f_sub,
                   self._chk_total, self._chk_pct,
                   self._rb_todos, self._rb_pos, self._rb_neg]
        for w in widgets:
            w.blockSignals(True)
        try:
            for attr, key in [("_row1", "row1"), ("_row2", "row2"),
                               ("_cols", "cols"), ("_agg", "agg"),
                               ("_f_ano", "f_ano"), ("_f_mes", "f_mes"),
                               ("_f_cat", "f_cat"), ("_f_tran", "f_tran"),
                               ("_f_sub", "f_sub")]:
                val = cfg.get(key)
                if val:   # vazio = o defeito antigo salvou o item em branco: fica "(todos)"
                    cb = getattr(self, attr)
                    idx = cb.findText(val)
                    if idx >= 0:
                        cb.setCurrentIndex(idx)
            if "total_geral" in cfg:
                self._chk_total.setChecked(bool(cfg["total_geral"]))
            if "mostrar_pct" in cfg:
                self._chk_pct.setChecked(bool(cfg["mostrar_pct"]))
            fv = cfg.get("filtro_valor", "todos")
            if fv == "pos":  self._rb_pos.setChecked(True)
            elif fv == "neg": self._rb_neg.setChecked(True)
            else:             self._rb_todos.setChecked(True)
            if "excluidos1" in cfg:
                self._excluidos1 = set(cfg["excluidos1"])
            if "excluidos2" in cfg:
                self._excluidos2 = set(cfg["excluidos2"])
            if "expandidos" in cfg:
                self._expandidos = set(cfg["expandidos"])
            if cfg.get("sort_col") is not None:
                self._sort_col = int(cfg["sort_col"])
            self._sort_desc = bool(cfg.get("sort_desc", True))
        finally:
            for w in widgets:
                w.blockSignals(False)

    # ── ordenação por clique no cabeçalho ─────────────────
    def _on_header_click(self, col: int):
        if self._sort_col == col:
            self._sort_desc = not self._sort_desc   # alterna direção
        else:
            self._sort_col  = col
            self._sort_desc = True                  # nova coluna: maior→menor
        self._gerar()

    # ── botão "Ajustar Colunas": ajusta ao conteúdo e salva ──
    def _ajustar_larguras_colunas(self):
        tree = self._tree
        n = tree.columnCount()
        if n == 0:
            return
        hdr = tree.header()
        # desliga o "esticar última coluna": senão a coluna Total Geral (que
        # costuma ter os maiores números) ignoraria o ajuste, esticando para
        # preencher o espaço e truncando o valor quando espremida.
        hdr.setStretchLastSection(False)
        # ajusta cada coluna ao conteúdo — exatamente o que o duplo-clique na
        # borda faz, sem somar folga. A flag evita salvar coluna a coluna;
        # salvamos uma vez só, no fim.
        self._gerando = True
        try:
            for c in range(n):
                hdr.setSectionResizeMode(c, QHeaderView.Interactive)
                tree.resizeColumnToContents(c)
        finally:
            self._gerando = False
        self._salvar_larguras()

    # ── persistência das larguras (por layout de colunas) ──
    def _salvar_larguras(self):
        tree = self._tree
        n = tree.columnCount()
        if n == 0:
            return
        assinatura = " | ".join(tree.headerItem().text(c) for c in range(n))
        larguras = [tree.columnWidth(c) for c in range(n)]
        todas = dict(cfg_load().get("pivot_col_widths", {}))
        todas[assinatura] = larguras
        cfg_save({"pivot_col_widths": todas})

    def _on_col_resized(self, *_):
        # só salva quando é ajuste manual do usuário (não durante _gerar/botão)
        if getattr(self, "_gerando", False):
            return
        self._salvar_larguras()

    # ── estado de expansão dos grupos ────────────────────
    def _on_expansao(self, item: QTreeWidgetItem, expandido: bool):
        nome = item.text(0)
        if expandido:
            self._expandidos.add(nome)
        else:
            self._expandidos.discard(nome)
        cfg_save({"pivot_config": {
            **cfg_load().get("pivot_config", {}),
            "expandidos": list(self._expandidos),
        }})

    # ── janela de exclusão de itens ───────────────────────
    @staticmethod
    def _ordem_item(s):
        """Ordena números como números (Ano, Mês) e textos sem diferenciar
        maiúsculas/minúsculas."""
        try:
            return (0, float(s), "")
        except ValueError:
            return (1, 0.0, s.lower())

    def _abrir_menu_exclusao(self, linha: int):
        df = self._carregar_df()
        if df is None or df.empty:
            return
        campo1 = self._row1.currentText()
        campo  = campo1 if linha == 1 else self._row2.currentText()
        if campo == "(nenhuma)" or campo not in df.columns:
            return
        excluidos = self._excluidos1 if linha == 1 else self._excluidos2
        btn       = self._btn_excl1  if linha == 1 else self._btn_excl2

        # Lista só o que pode aparecer na tabela: respeita os Filtros de
        # Relatório e, na Linha 2, os grupos excluídos na Linha 1 (ex.: com só
        # "Alimentação" na Linha 1, a Linha 2 lista só os subitens dela).
        base = self._aplicar_filtros_relatorio(df)
        restrito = False
        if (linha == 2 and self._excluidos1 and campo1 != campo
                and campo1 in base.columns):
            base = base[~base[campo1].astype(str).isin(self._excluidos1)]
            restrito = True
        visiveis = sorted({str(v) for v in base[campo].dropna().unique()},
                          key=self._ordem_item)
        # itens escondidos que não aparecem com a seleção atual: continuam
        # listados (desmarcados) para que possam voltar a ser mostrados
        na_base = {str(v) for v in df[campo].dropna().unique()}
        ocultos = sorted((excluidos & na_base) - set(visiveis),
                         key=self._ordem_item)

        abrir_janela_mostrar(
            self, btn, campo, visiveis, ocultos, excluidos, self._gerar,
            dica_extra=("Listando só os itens dos grupos marcados na Linha 1."
                        if restrito else ""))

    def _aplicar_filtros_relatorio(self, df):
        """Aplica os Filtros de Relatório (Ano, Mês, Categoria, Transação,
        Sub-Categoria, período e positivos/negativos). Usado ao gerar a
        tabela e ao montar as listas de "Mostrar itens"."""
        if self._f_ano.currentText()  != "(todos)":
            df = df[df["Ano"] == int(self._f_ano.currentText())]
        mes_sel = self._f_mes.currentText()
        if mes_sel != "(todos)":
            df = df[df["Mes"] == int(mes_sel.split(" – ")[0])]
        if self._f_cat.currentText()  != "(todos)":
            df = df[df["Categoria"]     == self._f_cat.currentText()]
        if self._f_tran.currentText() != "(todos)":
            df = df[df["Transacao"]     == self._f_tran.currentText()]
        if self._f_sub.currentText()  != "(todos)":
            df = df[df["Sub_Categoria"] == self._f_sub.currentText()]
        if self._chk_periodo.isChecked():
            de  = self._dt_de.date().toPyDate()
            ate = self._dt_ate.date().toPyDate()
            df = df[(df["_DataDT"].dt.date >= de) & (df["_DataDT"].dt.date <= ate)]
        if self._rb_pos.isChecked():
            df = df[df["Valor"] > 0]
        elif self._rb_neg.isChecked():
            df = df[df["Valor"] < 0]
        return df

    # ── gerar ─────────────────────────────────────────────
    def _gerar(self):
        # a flag evita que as larguras definidas programaticamente aqui sejam
        # tratadas como ajuste manual do usuário (e re-salvas) por _on_col_resized
        self._gerando = True
        try:
            self._gerar_interno()
        finally:
            self._gerando = False

    def _gerar_interno(self):
        self._atualizar_filtros()
        df = self._carregar_df()
        if df is None:
            QMessageBox.warning(self, "Erro", "pandas não instalado.")
            return
        if df.empty:
            return

        # filtros de relatório (Ano, Mês, Categoria…, período, +/-)
        df = self._aplicar_filtros_relatorio(df)

        # exclusões de itens de linha 1 e linha 2
        row1_campo = self._row1.currentText()
        row2_campo = self._row2.currentText()
        if self._excluidos1 and row1_campo in df.columns:
            df = df[~df[row1_campo].astype(str).isin(self._excluidos1)]
        if self._excluidos2 and row2_campo in df.columns:
            df = df[~df[row2_campo].astype(str).isin(self._excluidos2)]

        if df.empty:
            self._tree.clear()
            self._status.setText("Nenhum dado para os filtros selecionados.")
            return

        row1     = self._row1.currentText()
        row2     = self._row2.currentText()
        col_fld  = self._cols.currentText()
        agg      = self._agg.currentText()
        use_row2 = row2 != "(nenhuma)"
        use_cols = col_fld != "(nenhuma)"

        col_vals = (
            sorted(df[col_fld].dropna().unique().tolist(),
                   key=lambda x: (int(x) if str(x).lstrip("-").isdigit() else 0, str(x)))
            if use_cols else ["Valor"]
        )

        def agregar(sub):
            if sub.empty: return 0.0
            if agg == "sum":   return float(sub["Valor"].sum())
            if agg == "count": return float(sub["Valor"].count())
            v = getattr(sub["Valor"], agg)()
            return 0.0 if pd.isna(v) else float(v)

        def vals_por_col(sub):
            return ({str(cv): agregar(sub[sub[col_fld] == cv]) for cv in col_vals}
                    if use_cols else {"Valor": agregar(sub)})

        # ── configurar QTreeWidget ────────────────────────
        hdrs = [f"{row1}" + (f" / {row2}" if use_row2 else "")] + \
               [str(cv) for cv in col_vals] + ["Total Geral"]
        self._tree.clear()
        self._tree.setColumnCount(len(hdrs))
        self._tree.setHeaderLabels(hdrs)
        self._tree.header().setSectionResizeMode(0, QHeaderView.Interactive)
        self._tree.setColumnWidth(0, 210)
        for c in range(1, len(hdrs)):
            self._tree.setColumnWidth(c, 105)
            self._tree.header().setSectionResizeMode(c, QHeaderView.Interactive)

        # alinhamento do cabeçalho: rótulo à esquerda, colunas intermediárias
        # centralizadas, Total Geral à direita (mesmo alinhamento dos dados)
        hdr_item = self._tree.headerItem()
        hdr_item.setTextAlignment(0, Qt.AlignLeft | Qt.AlignVCenter)
        for c in range(1, len(hdrs) - 1):
            hdr_item.setTextAlignment(c, Qt.AlignCenter)
        hdr_item.setTextAlignment(len(hdrs) - 1, Qt.AlignRight | Qt.AlignVCenter)

        font_bold = QFont("Segoe UI", 11, QFont.Bold)
        font_reg  = QFont("Segoe UI", 11)

        usar_pct = self._chk_pct.isChecked()

        # ── 1ª passagem: calcular todos os valores e o total geral ──
        # os totais (linha/coluna/geral) são recalculados aplicando a MESMA
        # agregação sobre o conjunto de registros correspondente — somar os
        # subtotais já agregados só é correto para "sum"; para mean/min/max/
        # count isso daria um resultado errado.
        grupos = sorted(df[row1].dropna().unique().tolist())
        dados_grupos = []
        for g in grupos:
            g_df  = df[df[row1] == g]
            g_cv  = vals_por_col(g_df)
            g_tot = agregar(g_df)
            subgrupos_dados = []
            if use_row2:
                for sg in sorted(g_df[row2].dropna().unique().tolist()):
                    sg_df = g_df[g_df[row2] == sg]
                    sg_cv = vals_por_col(sg_df)
                    sg_tot = agregar(sg_df)
                    subgrupos_dados.append((sg, sg_cv, sg_tot))
            dados_grupos.append((g, g_cv, g_tot, subgrupos_dados))

        grand = ({str(cv): agregar(df[df[col_fld] == cv]) for cv in col_vals}
                 if use_cols else {"Valor": agregar(df)})
        gt_tot = agregar(df)

        # ── ordenação por coluna (sobre os dados, não a árvore) ──
        # reseta se a coluna salva não existe mais nesta configuração
        if self._sort_col is not None and self._sort_col >= len(hdrs):
            self._sort_col = None

        if self._sort_col is not None:
            sc = self._sort_col

            def chave_valor(g_cv, g_tot):
                """Valor numérico da coluna sc para ordenação."""
                if sc == 0:
                    return None
                if sc == len(hdrs) - 1:        # coluna Total Geral
                    return g_tot
                return g_cv.get(str(col_vals[sc - 1]), 0.0)

            if sc == 0:
                # coluna de rótulo: ordena pelo próprio valor do grupo
                dados_grupos.sort(key=lambda t: t[0], reverse=self._sort_desc)
            else:
                dados_grupos.sort(
                    key=lambda t: chave_valor(t[1], t[2]), reverse=self._sort_desc)

            # ordena também os subgrupos dentro de cada grupo
            for _g, _cv, _tot, subs in dados_grupos:
                if sc == 0:
                    subs.sort(key=lambda s: s[0], reverse=self._sort_desc)
                else:
                    subs.sort(key=lambda s: chave_valor(s[1], s[2]),
                              reverse=self._sort_desc)

        # indicador visual de ordenação no cabeçalho
        hdr = self._tree.header()
        hdr.blockSignals(True)
        if self._sort_col is None:
            hdr.setSortIndicatorShown(False)
        else:
            hdr.setSortIndicatorShown(True)
            hdr.setSortIndicator(
                self._sort_col,
                Qt.DescendingOrder if self._sort_desc else Qt.AscendingOrder)
        hdr.blockSignals(False)

        def fmt_cel(v, is_total_geral_cell=False):
            """Formata célula em valor ou %."""
            if not usar_pct:
                return fmt_valor(v)
            if is_total_geral_cell:
                return "100,00%"
            base = abs(gt_tot) if gt_tot != 0 else 1.0
            return f"{v / base * 100:.2f}%".replace(".", ",")

        def cor_cel(v):
            return cor_valor(v)

        # ── 2ª passagem: montar a árvore ─────────────────────
        export_rows = [hdrs]

        for g, g_cv, g_tot, subgrupos_dados in dados_grupos:
            g_strs = [fmt_cel(g_cv.get(str(cv), 0)) for cv in col_vals] + \
                     [fmt_cel(g_tot, usar_pct and g_tot == gt_tot)]
            parent = QTreeWidgetItem([str(g)] + g_strs)
            parent.setFont(0, font_bold)
            parent.setBackground(0, QBrush(BG_GRUPO))
            for c in range(1, len(hdrs)):
                parent.setFont(c, font_bold)
                parent.setBackground(c, QBrush(BG_GRUPO))
                v = g_cv.get(str(col_vals[c-1]), g_tot) if c < len(hdrs)-1 else g_tot
                parent.setForeground(c, QBrush(cor_cel(v)))
                parent.setTextAlignment(c, Qt.AlignRight | Qt.AlignVCenter
                                         if c == len(hdrs) - 1 else Qt.AlignCenter)
            export_rows.append([str(g)] + g_strs)

            for sg, sg_cv, sg_tot in subgrupos_dados:
                sg_strs = [fmt_cel(sg_cv.get(str(cv), 0)) for cv in col_vals] + \
                          [fmt_cel(sg_tot)]
                child = QTreeWidgetItem([str(sg)] + sg_strs)
                child.setFont(0, font_reg)
                for c in range(1, len(hdrs)):
                    child.setFont(c, font_reg)
                    v = sg_cv.get(str(col_vals[c-1]), sg_tot) if c < len(hdrs)-1 else sg_tot
                    child.setForeground(c, QBrush(cor_cel(v)))
                    child.setTextAlignment(c, Qt.AlignRight | Qt.AlignVCenter
                                            if c == len(hdrs) - 1 else Qt.AlignCenter)
                parent.addChild(child)
                export_rows.append(["  " + str(sg)] + sg_strs)

            self._tree.addTopLevelItem(parent)
            parent.setExpanded(str(g) in self._expandidos)

        # Total Geral
        if self._chk_total.isChecked():
            gt_strs = [fmt_cel(grand.get(str(cv), 0)) for cv in col_vals] + \
                      [fmt_cel(gt_tot, usar_pct)]
            total_item = QTreeWidgetItem(["Total Geral"] + gt_strs)
            total_item.setFont(0, font_bold)
            total_item.setBackground(0, QBrush(BG_TOTAL))
            for c in range(1, len(hdrs)):
                total_item.setFont(c, font_bold)
                total_item.setBackground(c, QBrush(BG_TOTAL))
                v = grand.get(str(col_vals[c-1]), gt_tot) if c < len(hdrs)-1 else gt_tot
                total_item.setForeground(c, QBrush(cor_cel(v)))
                total_item.setTextAlignment(c, Qt.AlignRight | Qt.AlignVCenter
                                             if c == len(hdrs) - 1 else Qt.AlignCenter)
            self._tree.addTopLevelItem(total_item)
            export_rows.append(["Total Geral"] + gt_strs)

        self._export_rows = export_rows
        # ── larguras das colunas ──────────────────────────
        # As colunas ficam Interativas com larguras-padrão (definidas acima).
        # Se o usuário já tiver ajustado as larguras deste layout (arrastando
        # ou pelo botão "Ajustar Colunas"), elas são restauradas aqui — assim
        # o ajuste "gruda" entre mudanças de filtro/ordenação e reaberturas.
        hdr = self._tree.header()
        hdr.setStretchLastSection(False)
        larguras_salvas = cfg_load().get("pivot_col_widths", {}).get(" | ".join(hdrs))
        if larguras_salvas and len(larguras_salvas) == len(hdrs):
            for c, w in enumerate(larguras_salvas):
                self._tree.setColumnWidth(c, int(w))
        self._status.setText(
            f"{len(grupos)} grupos  |  {len(df)} registros  |  agreg: {agg}"
            + ("  —  clique no ▶ para expandir" if use_row2 else ""))

        # ── salvar configuração em config.json ────────────
        cfg_save({"pivot_config": {
            "row1":        self._row1.currentText(),
            "row2":        self._row2.currentText(),
            "cols":        self._cols.currentText(),
            "agg":         self._agg.currentText(),
            "total_geral": self._chk_total.isChecked(),
            "mostrar_pct": self._chk_pct.isChecked(),
            "filtro_valor": "pos" if self._rb_pos.isChecked() else "neg" if self._rb_neg.isChecked() else "todos",
            "f_ano":       self._f_ano.currentText(),
            "f_mes":       self._f_mes.currentText(),
            "f_cat":       self._f_cat.currentText(),
            "f_tran":      self._f_tran.currentText(),
            "f_sub":       self._f_sub.currentText(),
            "excluidos1":  list(self._excluidos1),
            "excluidos2":  list(self._excluidos2),
            "expandidos":  list(self._expandidos),
            "sort_col":    self._sort_col,
            "sort_desc":   self._sort_desc,
        }})

    # ── exportar ──────────────────────────────────────────
    def _exportar(self):
        if not self._export_rows:
            QMessageBox.information(self, "Info", "Gere a tabela antes de exportar.")
            return
        if not OPENPYXL_OK:
            QMessageBox.critical(self, "Erro",
                "openpyxl não instalado.\nExecute: pip install openpyxl")
            return
        path, _ = QFileDialog.getSaveFileName(
            self, "Salvar como", "", "Excel (*.xlsx)")
        if not path:
            return
        import openpyxl
        from openpyxl.styles import Font, PatternFill, Alignment
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Tabela Dinâmica"
        for r_idx, row in enumerate(self._export_rows, 1):
            for c_idx, val in enumerate(row, 1):
                cell = ws.cell(row=r_idx, column=c_idx, value=val)
                cell.alignment = Alignment(horizontal="right" if c_idx > 1 else "left")
                if r_idx == 1:
                    cell.font = Font(bold=True, color="FFFFFF")
                    cell.fill = PatternFill("solid", fgColor="4472C4")
                elif "Total" in str(row[0]):
                    cell.font = Font(bold=True)
                    cell.fill = PatternFill("solid", fgColor="E2EFDA")
                elif c_idx > 1:
                    try:
                        v = float(str(val).replace("R$","").replace(".","")
                                         .replace(",",".").strip())
                        cell.font = Font(color="C62828" if v < 0 else "1B5E20")
                    except (ValueError, AttributeError):
                        pass
        for col in ws.columns:
            w = max((len(str(c.value or "")) for c in col), default=8)
            ws.column_dimensions[col[0].column_letter].width = min(w + 2, 40)
        wb.save(path)
        QMessageBox.information(self, "Sucesso", f"Exportado para:\n{path}")


# ═══════════════════════════════════════════════════════════
#  JANELA PRINCIPAL
# ═══════════════════════════════════════════════════════════

# ═══════════════════════════════════════════════════════════
#  ABA DASHBOARD
# ═══════════════════════════════════════════════════════════

class AbaDashboard(QWidget):

    DIMS = {
        "Categoria":     "Categoria",
        "Sub-Categoria": "Sub_Categoria",
        "Transação":     "Transacao",
        "Descrição":     "Descricao",
        "Mês":           "Mes",
        "Ano":           "Ano",
    }
    DIMS_TEMPORAIS = {"Mês", "Ano"}
    # padrão: (dimensão, tipo)
    DEFAULTS = [
        ("Categoria",     "Saídas"),
        ("Sub-Categoria", "Saídas"),
        ("Mês",           "Saídas"),
    ]

    def __init__(self):
        super().__init__()
        self._cfg_aplicado = False
        # itens escondidos pelo "Mostrar itens", por dimensão (ex.:
        # {"Categoria": {"Investimentos"}}). Valem para a Dashboard inteira.
        self._ocultos = {d: set() for d in self.DIMS}
        self._build()
        self._restaurar_config()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(14, 10, 14, 10)
        root.setSpacing(10)

        # ── filtros globais ───────────────────────────────
        flt = QHBoxLayout()
        flt.addWidget(QLabel("Ano:"))
        self._f_ano = QComboBox(); self._f_ano.setFixedWidth(90)
        self._f_ano.currentIndexChanged.connect(self._preencher)
        self._f_ano.currentIndexChanged.connect(self._salvar_config)
        flt.addWidget(self._f_ano)
        flt.addWidget(QLabel("  Mês:"))
        self._f_mes = QComboBox(); self._f_mes.setMinimumWidth(150)
        self._f_mes.currentIndexChanged.connect(self._preencher)
        self._f_mes.currentIndexChanged.connect(self._salvar_config)
        flt.addWidget(self._f_mes)

        self._chk_periodo = QCheckBox("  Filtrar por período:")
        self._chk_periodo.toggled.connect(self._on_toggle_periodo)
        self._chk_periodo.toggled.connect(self._salvar_config)
        flt.addWidget(self._chk_periodo)
        flt.addWidget(QLabel("De:"))
        self._dt_de = QDateEdit(); self._dt_de.setCalendarPopup(True)
        self._dt_de.setDisplayFormat("dd/MM/yyyy")
        self._dt_de.setDate(QDate.currentDate())
        self._dt_de.setEnabled(False)
        self._dt_de.dateChanged.connect(self._preencher)
        flt.addWidget(self._dt_de)
        flt.addWidget(QLabel("Até:"))
        self._dt_ate = QDateEdit(); self._dt_ate.setCalendarPopup(True)
        self._dt_ate.setDisplayFormat("dd/MM/yyyy")
        self._dt_ate.setDate(QDate.currentDate())
        self._dt_ate.setEnabled(False)
        self._dt_ate.dateChanged.connect(self._preencher)
        flt.addWidget(self._dt_ate)

        flt.addStretch()
        # aviso: com itens ocultos, os cartões NÃO mostram o total completo
        self._lbl_aviso_ocultos = QLabel("")
        self._lbl_aviso_ocultos.setStyleSheet(
            "color:#E65100; font-weight:bold; padding:2px 6px;")
        self._lbl_aviso_ocultos.setVisible(False)
        flt.addWidget(self._lbl_aviso_ocultos)
        root.addLayout(flt)

        # ── cartões de resumo ─────────────────────────────
        cards_row = QHBoxLayout()
        cards_row.setSpacing(14)
        self._card_ent = self._make_card("Total Entradas", "#1b5e20")
        self._card_sai = self._make_card("Total Saídas",   "#c62828")
        self._card_sal = self._make_card("Saldo",          "#1565C0")
        self._card_qtd = self._make_card("Registros",      "#6A1B9A")
        for c in (self._card_ent, self._card_sai, self._card_sal, self._card_qtd):
            cards_row.addWidget(c)
        root.addLayout(cards_row)

        # ── 3 tabelas configuráveis ───────────────────────
        tabelas_row = QHBoxLayout()
        tabelas_row.setSpacing(14)
        self._paineis = []
        self._lbl_titulos = []
        self._btn_mostrar = []
        for i_painel, (dim_def, tipo_def) in enumerate(self.DEFAULTS):
            coluna = QVBoxLayout()
            coluna.setSpacing(2)
            cab = QHBoxLayout()
            lbl_titulo = QLabel(dim_def)
            btn_mostrar = QPushButton("Mostrar itens ▼")
            btn_mostrar.clicked.connect(
                lambda _, i=i_painel: self._abrir_mostrar(i))
            cab.addWidget(lbl_titulo)
            cab.addSpacing(12)
            cab.addWidget(btn_mostrar)
            cab.addStretch()
            coluna.addLayout(cab)
            self._lbl_titulos.append(lbl_titulo)
            self._btn_mostrar.append(btn_mostrar)

            grp = QGroupBox()
            lay = QVBoxLayout(grp)
            lay.setSpacing(4)

            # linha de controles: combo dimensão + combo tipo
            ctrl = QHBoxLayout()
            cb_dim = QComboBox()
            cb_dim.addItems(list(self.DIMS.keys()))
            cb_dim.setCurrentText(dim_def)
            cb_tipo = QComboBox()
            cb_tipo.addItems(["Saídas", "Entradas"])
            cb_tipo.setCurrentText(tipo_def)
            cb_tipo.setFixedWidth(100)
            cb_tipo.setVisible(dim_def not in self.DIMS_TEMPORAIS)
            cb_dim.currentIndexChanged.connect(
                lambda _, c=cb_dim, ct=cb_tipo: (
                    ct.setVisible(c.currentText() not in self.DIMS_TEMPORAIS),
                    self._preencher(),
                    self._salvar_config()
                )
            )
            cb_tipo.currentIndexChanged.connect(self._preencher)
            cb_tipo.currentIndexChanged.connect(self._salvar_config)
            ctrl.addWidget(cb_dim, 1)
            ctrl.addWidget(cb_tipo)
            lay.addLayout(ctrl)

            tbl = self._make_table()
            lay.addWidget(tbl)
            coluna.addWidget(grp, 1)
            tabelas_row.addLayout(coluna)
            self._paineis.append((grp, cb_dim, cb_tipo, tbl))
        root.addLayout(tabelas_row, 1)

        # ── maior gasto único ─────────────────────────────
        self._lbl_maior = QLabel("")
        self._lbl_maior.setStyleSheet("font-size:12px; color:#555; padding:4px;")
        root.addWidget(self._lbl_maior)

    def _make_card(self, titulo, cor):
        frame = QFrame()
        frame.setFrameShape(QFrame.StyledPanel)
        frame.setStyleSheet(
            f"QFrame{{background:#f5f5f5;border:2px solid {cor};border-radius:8px;}}")
        lay = QVBoxLayout(frame)
        lay.setContentsMargins(16, 10, 16, 10)
        lbl_t = QLabel(titulo)
        lbl_t.setStyleSheet(f"font-size:11px;font-weight:bold;color:{cor};border:none;")
        lbl_v = QLabel("—")
        lbl_v.setStyleSheet(f"font-size:20px;font-weight:bold;color:{cor};border:none;")
        lbl_v.setAlignment(Qt.AlignCenter)
        lay.addWidget(lbl_t)
        lay.addWidget(lbl_v)
        frame._lbl = lbl_v
        return frame

    def _make_table(self):
        t = QTableWidget(0, 3)
        t.setHorizontalHeaderLabels(["", "Total", "%"])
        t.setEditTriggers(QAbstractItemView.NoEditTriggers)
        t.setSelectionBehavior(QAbstractItemView.SelectRows)
        t.verticalHeader().setVisible(False)
        t.horizontalHeader().setStretchLastSection(False)
        t.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)
        t.setAlternatingRowColors(True)
        t.setFont(QFont("Segoe UI", 10))
        return t

    def _set_colunas_temporais(self, tbl, dim_nome):
        tbl.setColumnCount(4)
        tbl.setHorizontalHeaderLabels([dim_nome, "Entradas", "Saídas", "Saldo"])
        tbl.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)
        for c in (1, 2, 3):
            tbl.horizontalHeader().setSectionResizeMode(c, QHeaderView.ResizeToContents)

    def _set_colunas_tipo(self, tbl, dim_nome):
        tbl.setColumnCount(3)
        tbl.setHorizontalHeaderLabels([dim_nome, "Total", "%"])
        tbl.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)

    def _on_toggle_periodo(self, ligado):
        self._dt_de.setEnabled(ligado)
        self._dt_ate.setEnabled(ligado)
        if ligado:
            hoje = QDate.currentDate()
            self._dt_de.blockSignals(True);  self._dt_de.setDate(hoje);  self._dt_de.blockSignals(False)
            self._dt_ate.blockSignals(True); self._dt_ate.setDate(hoje); self._dt_ate.blockSignals(False)
        self._preencher()

    # ── persistência de configuração (config.json) ───────
    def _salvar_config(self):
        cfg_save({"dashboard_config": {
            "f_ano":          self._f_ano.currentText(),
            "f_mes":          self._f_mes.currentText(),
            "periodo_ligado": self._chk_periodo.isChecked(),
            "paineis": [
                {"dim": cb_dim.currentText(), "tipo": cb_tipo.currentText()}
                for _, cb_dim, cb_tipo, _ in self._paineis
            ],
            "ocultos": {d: sorted(esc) for d, esc in self._ocultos.items()
                        if esc},
        }})

    def _restaurar_config(self):
        cfg = cfg_load().get("dashboard_config")
        if not cfg:
            return
        self._cfg_pendente = cfg
        for d, itens in (cfg.get("ocultos") or {}).items():
            if d in self._ocultos:
                self._ocultos[d] = set(itens)
        paineis_cfg = cfg.get("paineis", [])
        for (grp, cb_dim, cb_tipo, tbl), pcfg in zip(self._paineis, paineis_cfg):
            cb_dim.blockSignals(True); cb_tipo.blockSignals(True)
            dim = pcfg.get("dim")
            if dim and cb_dim.findText(dim) >= 0:
                cb_dim.setCurrentText(dim)
            tipo = pcfg.get("tipo")
            if tipo and cb_tipo.findText(tipo) >= 0:
                cb_tipo.setCurrentText(tipo)
            cb_tipo.setVisible(cb_dim.currentText() not in self.DIMS_TEMPORAIS)
            cb_dim.blockSignals(False); cb_tipo.blockSignals(False)
        if "periodo_ligado" in cfg:
            self._chk_periodo.blockSignals(True)
            self._chk_periodo.setChecked(bool(cfg["periodo_ligado"]))
            self._dt_de.setEnabled(self._chk_periodo.isChecked())
            self._dt_ate.setEnabled(self._chk_periodo.isChecked())
            self._chk_periodo.blockSignals(False)

    def atualizar(self):
        if not PANDAS_OK:
            return
        cols, rows = buscar_todos()
        if not rows:
            return
        df = pd.DataFrame(rows, columns=cols)
        df["Valor"] = pd.to_numeric(df["Valor"], errors="coerce").fillna(0)
        df["Mes"]   = pd.to_numeric(df["Mes"],   errors="coerce")
        df["Ano"]   = pd.to_numeric(df["Ano"],   errors="coerce")
        df["_DataDT"] = pd.to_datetime(df["Data"], dayfirst=True,
                                        errors="coerce", format="mixed")
        df = df[df["Ano"] != 1900]
        self._df_full = df

        anos  = ["(todos)"] + sorted(df["Ano"].dropna().unique().astype(int).astype(str).tolist())
        meses = ["(todos)"] + [f"{i} – {NOMES_MESES[i]}" for i in range(1, 13)]
        cfg_pendente = getattr(self, "_cfg_pendente", None) if not self._cfg_aplicado else None
        for cb, vals, cfg_key in ((self._f_ano, anos, "f_ano"), (self._f_mes, meses, "f_mes")):
            cur = cfg_pendente.get(cfg_key) if cfg_pendente else cb.currentText()
            cb.blockSignals(True)
            cb.clear(); cb.addItems(vals)
            idx = cb.findText(cur) if cur else -1
            cb.setCurrentIndex(idx if idx >= 0 else 0)
            cb.blockSignals(False)
        self._cfg_aplicado = True
        self._preencher()

    def _preencher(self):
        if not hasattr(self, "_df_full"):
            return
        df = self._df_full.copy()
        if self._f_ano.currentText() != "(todos)":
            df = df[df["Ano"] == int(self._f_ano.currentText())]
        mes_sel = self._f_mes.currentText()
        if mes_sel != "(todos)":
            df = df[df["Mes"] == int(mes_sel.split(" – ")[0])]
        if self._chk_periodo.isChecked():
            de  = self._dt_de.date().toPyDate()
            ate = self._dt_ate.date().toPyDate()
            df = df[(df["_DataDT"].dt.date >= de) & (df["_DataDT"].dt.date <= ate)]
        # base do período (antes do "Mostrar itens"), usada pelas listas
        self._df_periodo = df
        # tira os itens escondidos: valem para a Dashboard inteira
        df = self._aplicar_ocultos(df)
        self._atualizar_indicadores_ocultos()

        entradas = df[df["Valor"] > 0]["Valor"].sum()
        saidas   = df[df["Valor"] < 0]["Valor"].sum()
        saldo    = entradas + saidas

        self._card_ent._lbl.setText(fmt_valor(entradas))
        self._card_sai._lbl.setText(fmt_valor(saidas))
        self._card_qtd._lbl.setText(str(len(df)))
        cor_sal = "#1b5e20" if saldo >= 0 else "#c62828"
        self._card_sal.setStyleSheet(
            f"QFrame{{background:#f5f5f5;border:2px solid {cor_sal};border-radius:8px;}}")
        self._card_sal._lbl.setStyleSheet(
            f"font-size:20px;font-weight:bold;color:{cor_sal};border:none;")
        self._card_sal._lbl.setText(fmt_valor(saldo))

        for i_painel, (grp, cb_dim, cb_tipo, tbl) in enumerate(self._paineis):
            dim_nome = cb_dim.currentText()
            dim_col  = self.DIMS[dim_nome]
            lbl_titulo = self._lbl_titulos[i_painel]
            if dim_nome in self.DIMS_TEMPORAIS:
                lbl_titulo.setText(dim_nome)
                self._set_colunas_temporais(tbl, dim_nome)
                self._fill_tabela_temporal(tbl, df, dim_col, dim_nome)
            else:
                tipo = cb_tipo.currentText()
                lbl_titulo.setText(f"{dim_nome}  —  {tipo}")
                self._set_colunas_tipo(tbl, dim_nome)
                self._fill_tabela(tbl, df, dim_col, dim_nome, tipo)

        # maior gasto único
        df_sai = df[df["Valor"] < 0]
        if not df_sai.empty:
            row = df_sai.loc[df_sai["Valor"].idxmin()]
            self._lbl_maior.setText(
                f"  Maior gasto único:  {row['Data']}  |  "
                f"{row['Categoria']}  |  {row['Descricao']}  |  "
                f"{fmt_valor(row['Valor'])}")
        else:
            self._lbl_maior.setText("")

    # ── "Mostrar itens" (vale para a Dashboard inteira) ───
    @staticmethod
    def _chave(col, v):
        """Texto que identifica um item (Mês/Ano como inteiro: '10', '2026')."""
        if col in ("Mes", "Ano"):
            try:
                return str(int(float(v)))
            except (TypeError, ValueError):
                return str(v)
        return str(v)

    def _dims_ativas(self):
        """Dimensões exibidas em algum painel, sem repetir. Só elas filtram:
        assim nada fica escondido por um painel que nem está na tela."""
        dims = []
        for _, cb_dim, _, _ in self._paineis:
            d = cb_dim.currentText()
            if d not in dims:
                dims.append(d)
        return dims

    def _aplicar_ocultos(self, df, exceto=None):
        for d in self._dims_ativas():
            if d == exceto or not self._ocultos.get(d):
                continue
            col = self.DIMS[d]
            chaves = df[col].map(lambda v, c=col: self._chave(c, v))
            df = df[~chaves.isin(self._ocultos[d])]
        return df

    def _ocultos_existentes(self, d):
        """Itens escondidos da dimensão d que existem na base."""
        esc = self._ocultos.get(d) or set()
        if not esc or not hasattr(self, "_df_full"):
            return set()
        col = self.DIMS[d]
        na_base = {self._chave(col, v) for v in self._df_full[col].dropna().unique()}
        return esc & na_base

    def _atualizar_indicadores_ocultos(self):
        """Botões mostram quantos itens estão escondidos e a barra de
        filtros avisa que os totais não incluem esses itens."""
        resumo = []
        for i, (_, cb_dim, _, _) in enumerate(self._paineis):
            d = cb_dim.currentText()
            n = len(self._ocultos_existentes(d))
            btn = self._btn_mostrar[i]
            if n:
                btn.setText(f"Mostrar itens ({n} oculto{'s' if n > 1 else ''}) ▼")
                btn.setStyleSheet("QPushButton { color:#E65100; font-weight:bold; }")
            else:
                btn.setText("Mostrar itens ▼")
                btn.setStyleSheet("")
        for d in self._dims_ativas():
            itens = sorted(self._ocultos_existentes(d), key=AbaPivot._ordem_item)
            if itens:
                if self.DIMS[d] == "Mes":
                    itens = [self._rotulo_mes(s) for s in itens]
                resumo.append(f"{d}: " + ", ".join(itens))
        self._lbl_aviso_ocultos.setVisible(bool(resumo))
        if resumo:
            self._lbl_aviso_ocultos.setText(
                "⚠ Há itens ocultos — os totais não os incluem")
            self._lbl_aviso_ocultos.setToolTip("\n".join(resumo))

    @staticmethod
    def _rotulo_mes(s):
        try:
            return f"{int(s)} – {NOMES_MESES.get(int(s), '')}"
        except ValueError:
            return s

    def _abrir_mostrar(self, i):
        if not hasattr(self, "_df_periodo"):
            return
        _, cb_dim, cb_tipo, _ = self._paineis[i]
        d   = cb_dim.currentText()
        col = self.DIMS[d]
        # lista o que este painel pode mostrar: período + escolhas dos
        # OUTROS painéis (+ Saídas/Entradas, quando o painel usa)
        base = self._aplicar_ocultos(self._df_periodo, exceto=d)
        if d not in self.DIMS_TEMPORAIS:
            if cb_tipo.currentText() == "Saídas":
                base = base[base["Valor"] < 0]
            else:
                base = base[base["Valor"] > 0]
        visiveis = sorted({self._chave(col, v) for v in base[col].dropna().unique()},
                          key=AbaPivot._ordem_item)
        esc = self._ocultos.setdefault(d, set())
        ocultos = sorted(self._ocultos_existentes(d) - set(visiveis),
                         key=AbaPivot._ordem_item)
        dica = "Vale para a Dashboard inteira (cartões e painéis)."
        if any(self._ocultos.get(o) for o in self._dims_ativas() if o != d):
            dica += "<br>Listando só o que sobra com as escolhas dos outros painéis."
        abrir_janela_mostrar(
            self, self._btn_mostrar[i], d, visiveis, ocultos, esc,
            self._ao_mudar_ocultos, dica_extra=dica,
            rotulo=self._rotulo_mes if col == "Mes" else None)

    def _ao_mudar_ocultos(self):
        self._preencher()
        self._salvar_config()

    def _fill_tabela_temporal(self, tbl, df, col, dim_nome):
        tbl.setRowCount(0)
        grp = df.groupby(col)["Valor"].sum()
        chaves = sorted(grp.index.tolist())
        for chave in chaves:
            if str(chave).strip() == "":
                continue
            if col == "Mes":
                label = f"{int(chave)} – {NOMES_MESES.get(int(chave), '')}"
            else:
                label = str(int(chave))
            sub = df[df[col] == chave]
            ent = sub[sub["Valor"] > 0]["Valor"].sum()
            sai = sub[sub["Valor"] < 0]["Valor"].sum()
            sal = ent + sai
            r = tbl.rowCount(); tbl.insertRow(r)
            tbl.setItem(r, 0, QTableWidgetItem(label))
            for c_idx, val in enumerate((ent, sai, sal), start=1):
                it = QTableWidgetItem(fmt_valor(val))
                it.setForeground(QBrush(cor_valor(val)))
                it.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                tbl.setItem(r, c_idx, it)
        tbl.resizeColumnsToContents()
        tbl.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)

    def _fill_tabela(self, tbl, df, col, dim_nome, tipo):
        tbl.setHorizontalHeaderLabels([dim_nome, "Total", "%"])
        tbl.setRowCount(0)

        # filtrar entradas ou saídas
        if tipo == "Saídas":
            df_f = df[df["Valor"] < 0]
            base = abs(df_f["Valor"].sum()) if not df_f.empty else 1.0
        else:
            df_f = df[df["Valor"] > 0]
            base = df_f["Valor"].sum() if not df_f.empty else 1.0
        if base == 0:
            base = 1.0

        # agrupar e ordenar pelo valor absoluto (maior primeiro)
        grp = df_f.groupby(col)["Valor"].sum()
        if tipo == "Saídas":
            grp = grp.sort_values()          # mais negativo primeiro
        else:
            grp = grp.sort_values(ascending=False)  # maior entrada primeiro

        for chave, val in grp.items():
            if str(chave).strip() == "":
                continue
            if col == "Mes":
                label = f"{int(chave)} – {NOMES_MESES.get(int(chave), '')}"
            else:
                label = str(chave)

            pct = abs(val) / base * 100
            r = tbl.rowCount(); tbl.insertRow(r)
            tbl.setItem(r, 0, QTableWidgetItem(label))
            it_val = QTableWidgetItem(fmt_valor(val))
            it_val.setForeground(QBrush(cor_valor(val)))
            it_val.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
            tbl.setItem(r, 1, it_val)
            it_pct = QTableWidgetItem(f"{pct:.1f}%")
            it_pct.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
            tbl.setItem(r, 2, it_pct)
        tbl.resizeColumnsToContents()


# ═══════════════════════════════════════════════════════════
#  ABA TENDÊNCIAS
# ═══════════════════════════════════════════════════════════

class AbaTendencias(QWidget):

    DIMS = {
        "Categoria":     "Categoria",
        "Sub-Categoria": "Sub_Categoria",
        "Transação":     "Transacao",
    }

    def __init__(self):
        super().__init__()
        self._cfg_aplicado = False
        self._build()
        self._restaurar_config()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(14, 10, 14, 10)
        root.setSpacing(10)

        # ── filtros globais ───────────────────────────────
        flt = QHBoxLayout()
        flt.addWidget(QLabel("Ano:"))
        self._f_ano = QComboBox(); self._f_ano.setFixedWidth(90)
        self._f_ano.currentIndexChanged.connect(self._preencher)
        self._f_ano.currentIndexChanged.connect(self._salvar_config)
        flt.addWidget(self._f_ano)
        flt.addWidget(QLabel("  Mês:"))
        self._f_mes = QComboBox(); self._f_mes.setMinimumWidth(150)
        self._f_mes.currentIndexChanged.connect(self._preencher)
        self._f_mes.currentIndexChanged.connect(self._salvar_config)
        flt.addWidget(self._f_mes)

        self._chk_periodo = QCheckBox("  Filtrar por período:")
        self._chk_periodo.toggled.connect(self._on_toggle_periodo)
        self._chk_periodo.toggled.connect(self._salvar_config)
        flt.addWidget(self._chk_periodo)
        flt.addWidget(QLabel("De:"))
        self._dt_de = QDateEdit(); self._dt_de.setCalendarPopup(True)
        self._dt_de.setDisplayFormat("dd/MM/yyyy")
        self._dt_de.setDate(QDate.currentDate())
        self._dt_de.setEnabled(False)
        self._dt_de.dateChanged.connect(self._preencher)
        flt.addWidget(self._dt_de)
        flt.addWidget(QLabel("Até:"))
        self._dt_ate = QDateEdit(); self._dt_ate.setCalendarPopup(True)
        self._dt_ate.setDisplayFormat("dd/MM/yyyy")
        self._dt_ate.setDate(QDate.currentDate())
        self._dt_ate.setEnabled(False)
        self._dt_ate.dateChanged.connect(self._preencher)
        flt.addWidget(self._dt_ate)

        flt.addWidget(QLabel("  Agrupar por:"))
        self._cb_gran = QComboBox(); self._cb_gran.setFixedWidth(80)
        self._cb_gran.addItems(["Mês", "Ano"])
        self._cb_gran.currentIndexChanged.connect(self._preencher)
        self._cb_gran.currentIndexChanged.connect(self._salvar_config)
        flt.addWidget(self._cb_gran)

        flt.addStretch()
        root.addLayout(flt)

        # ── simulação de meta: % sobre faturamento e despesas ──
        # linha própria (não cabe junto dos filtros). Não são salvos no config
        # (começam sempre em 0): com 0/0 o saldo é o atual, valores diferentes
        # recalculam o saldo médio simulado
        sim = QHBoxLayout()
        def _mk_pct(tip):
            sp = QDoubleSpinBox()
            sp.setRange(-100.0, 100000.0)
            sp.setDecimals(2)
            sp.setSuffix(" %")
            sp.setValue(0.0)
            sp.setFixedWidth(95)
            sp.setToolTip(tip)
            sp.valueChanged.connect(self._preencher)
            return sp
        sim.addWidget(QLabel("Simular meta ►   Faturamento:"))
        self._sp_fat = _mk_pct("Variação % no faturamento (use negativo para reduzir).")
        sim.addWidget(self._sp_fat)
        sim.addSpacing(16)
        sim.addWidget(QLabel("Despesas:"))
        self._sp_desp = _mk_pct("Variação % nas despesas (use negativo para reduzir).")
        sim.addWidget(self._sp_desp)
        sim.addSpacing(12)
        lbl_dica = QLabel("(0 = saldo atual; negativo reduz)")
        lbl_dica.setStyleSheet("color:#888;")
        sim.addWidget(lbl_dica)
        sim.addStretch()
        root.addLayout(sim)

        # ── card de destaque: saldo médio por período ─────
        self._card_tend_saldo = self._make_card_destaque("Saldo Médio por Período")
        root.addWidget(self._card_tend_saldo)

        # aviso de projeção (aparece só quando o período é menor que 1 mês/ano)
        self._lbl_previsao = QLabel("")
        self._lbl_previsao.setStyleSheet(
            "color:#c62828;font-size:11px;font-weight:bold;border:none;")
        self._lbl_previsao.setWordWrap(True)
        self._lbl_previsao.setVisible(False)
        root.addWidget(self._lbl_previsao)

        # ── 3 painéis: Categoria / Sub-Categoria / Transação
        paineis_row = QHBoxLayout()
        paineis_row.setSpacing(14)
        self._paineis = []
        for nome_dim, col_dim in self.DIMS.items():
            grp = QGroupBox(nome_dim)
            lay = QVBoxLayout(grp)
            lay.setSpacing(6)

            lst = QListWidget()
            ctrl = QHBoxLayout()
            ctrl.addStretch()
            ctrl.addWidget(_btn("Marcar todos", "#1565C0",
                                  lambda _, l=lst: self._marcar_todos(l), 105))
            ctrl.addWidget(_btn("Nenhum", "#757575",
                                  lambda _, l=lst: self._desmarcar_todos(l), 80))
            lay.addLayout(ctrl)

            lst.itemChanged.connect(self._preencher)
            lay.addWidget(lst, 1)

            card_media = self._make_card_painel()
            lay.addWidget(card_media)

            paineis_row.addWidget(grp)
            self._paineis.append({"col": col_dim, "lst": lst, "card": card_media})
        root.addLayout(paineis_row, 1)

    def _make_card_destaque(self, titulo):
        frame = QFrame()
        frame.setFrameShape(QFrame.StyledPanel)
        frame.setStyleSheet(
            "QFrame{background:#f5f5f5;border:2px solid #1565C0;border-radius:8px;}")
        lay = QVBoxLayout(frame)
        lay.setContentsMargins(16, 10, 16, 10)
        lbl_t = QLabel(titulo)
        lbl_t.setStyleSheet("font-size:12px;font-weight:bold;color:#1565C0;border:none;")
        lbl_v = QLabel("—")
        lbl_v.setStyleSheet("font-size:22px;font-weight:bold;color:#1565C0;border:none;")
        lbl_v.setAlignment(Qt.AlignCenter)
        lbl_sub = QLabel("")  # linha de simulação (aparece só quando há % ≠ 0)
        lbl_sub.setStyleSheet("font-size:11px;color:#555;border:none;")
        lbl_sub.setAlignment(Qt.AlignCenter)
        lbl_sub.setVisible(False)
        lay.addWidget(lbl_t)
        lay.addWidget(lbl_v)
        lay.addWidget(lbl_sub)
        frame._lbl = lbl_v
        frame._lbl_sub = lbl_sub
        return frame

    def _make_card_painel(self):
        frame = QFrame()
        frame.setFrameShape(QFrame.StyledPanel)
        frame.setStyleSheet(
            "QFrame{background:#f5f5f5;border:1px solid #cccccc;border-radius:6px;}")
        lay = QVBoxLayout(frame)
        lay.setContentsMargins(10, 8, 10, 8)
        lay.setSpacing(2)
        lbl_t = QLabel("Média por período")
        lbl_t.setStyleSheet("font-size:10px;color:#666;border:none;")
        lbl_v = QLabel("—")
        lbl_v.setStyleSheet("font-size:16px;font-weight:bold;border:none;")
        lbl_v.setAlignment(Qt.AlignCenter)
        lbl_total = QLabel("")
        lbl_total.setStyleSheet("font-size:10px;color:#888;border:none;")
        lbl_total.setAlignment(Qt.AlignCenter)
        lay.addWidget(lbl_t)
        lay.addWidget(lbl_v)
        lay.addWidget(lbl_total)
        frame._lbl_media = lbl_v
        frame._lbl_total = lbl_total
        return frame

    # ── seleção via checkbox ───────────────────────────────
    def _marcar_todos(self, lst):
        lst.blockSignals(True)
        for i in range(lst.count()):
            lst.item(i).setCheckState(Qt.Checked)
        lst.blockSignals(False)
        self._preencher()

    def _desmarcar_todos(self, lst):
        lst.blockSignals(True)
        for i in range(lst.count()):
            lst.item(i).setCheckState(Qt.Unchecked)
        lst.blockSignals(False)
        self._preencher()

    def _popular_listas(self):
        for painel in self._paineis:
            col, lst = painel["col"], painel["lst"]
            antigos_marcados = {
                lst.item(i).text() for i in range(lst.count())
                if lst.item(i).checkState() == Qt.Checked
            }
            lst.blockSignals(True)
            lst.clear()
            if hasattr(self, "_df_full"):
                valores = sorted(v for v in self._df_full[col].dropna().unique() if str(v).strip())
                for v in valores:
                    item = QListWidgetItem(str(v))
                    item.setFlags(item.flags() | Qt.ItemIsUserCheckable)
                    # padrão: itens desmarcados; mantém marcados só os que o
                    # usuário já havia selecionado (ao recarregar a lista)
                    marcado = str(v) in antigos_marcados
                    item.setCheckState(Qt.Checked if marcado else Qt.Unchecked)
                    lst.addItem(item)
            lst.blockSignals(False)

    # ── persistência de configuração (config.json) ───────
    def _salvar_config(self):
        cfg_save({"tendencias_config": {
            "f_ano":          self._f_ano.currentText(),
            "f_mes":          self._f_mes.currentText(),
            "periodo_ligado": self._chk_periodo.isChecked(),
            "granularidade":  self._cb_gran.currentText(),
        }})

    def _restaurar_config(self):
        cfg = cfg_load().get("tendencias_config")
        if not cfg:
            return
        self._cfg_pendente = cfg
        if cfg.get("granularidade") in ("Mês", "Ano"):
            self._cb_gran.blockSignals(True)
            self._cb_gran.setCurrentText(cfg["granularidade"])
            self._cb_gran.blockSignals(False)
        if "periodo_ligado" in cfg:
            self._chk_periodo.blockSignals(True)
            self._chk_periodo.setChecked(bool(cfg["periodo_ligado"]))
            self._dt_de.setEnabled(self._chk_periodo.isChecked())
            self._dt_ate.setEnabled(self._chk_periodo.isChecked())
            self._chk_periodo.blockSignals(False)

    def _on_toggle_periodo(self, ligado):
        self._dt_de.setEnabled(ligado)
        self._dt_ate.setEnabled(ligado)
        if ligado:
            hoje = QDate.currentDate()
            self._dt_de.blockSignals(True);  self._dt_de.setDate(hoje);  self._dt_de.blockSignals(False)
            self._dt_ate.blockSignals(True); self._dt_ate.setDate(hoje); self._dt_ate.blockSignals(False)
        self._preencher()

    def atualizar(self):
        if not PANDAS_OK:
            return
        cols, rows = buscar_todos()
        if not rows:
            return
        df = pd.DataFrame(rows, columns=cols)
        df["Valor"] = pd.to_numeric(df["Valor"], errors="coerce").fillna(0)
        df["Mes"]   = pd.to_numeric(df["Mes"],   errors="coerce")
        df["Ano"]   = pd.to_numeric(df["Ano"],   errors="coerce")
        df["_DataDT"] = pd.to_datetime(df["Data"], dayfirst=True,
                                        errors="coerce", format="mixed")
        df = df[df["Ano"] != 1900]
        self._df_full = df

        anos  = ["(todos)"] + sorted(df["Ano"].dropna().unique().astype(int).astype(str).tolist())
        meses = ["(todos)"] + [f"{i} – {NOMES_MESES[i]}" for i in range(1, 13)]
        cfg_pendente = getattr(self, "_cfg_pendente", None) if not self._cfg_aplicado else None
        for cb, vals, cfg_key in ((self._f_ano, anos, "f_ano"), (self._f_mes, meses, "f_mes")):
            cur = cfg_pendente.get(cfg_key) if cfg_pendente else cb.currentText()
            cb.blockSignals(True)
            cb.clear(); cb.addItems(vals)
            idx = cb.findText(cur) if cur else -1
            cb.setCurrentIndex(idx if idx >= 0 else 0)
            cb.blockSignals(False)
        self._cfg_aplicado = True
        self._popular_listas()
        self._preencher()

    def _qte_periodos(self, df, gran):
        """Número de períodos com base nos DIAS CORRIDOS entre o primeiro e o
        último lançamento: dias/30,417 (meses) ou dias/365,25 (anos). Assim um
        intervalo que cruza a virada do mês (ex.: 16/jun a 15/jul) conta como
        ~1 mês, e não como 2. Para períodos menores que 1, o valor vira uma
        projeção (ex.: 15 dias ≈ 0,49 mês)."""
        d = df.dropna(subset=["_DataDT"])
        if d.empty:
            return 0.0
        dias = (d["_DataDT"].max() - d["_DataDT"].min()).days + 1
        if dias < 1:
            dias = 1
        divisor = 365.25 if gran == "Ano" else 30.417
        return dias / divisor

    def _atualizar_card_destaque(self, df, n_periodos):
        # saldo médio por período = saldo acumulado (soma de tudo) ÷ nº períodos.
        # Simulação: aplica os % das caixas sobre faturamento (positivos) e
        # despesas (negativos). Com 0/0 o resultado é o saldo real.
        faturamento = df[df["Valor"] > 0]["Valor"].sum()
        despesas    = df[df["Valor"] < 0]["Valor"].sum()   # já é negativo
        f = self._sp_fat.value()  / 100.0
        d = self._sp_desp.value() / 100.0
        total_sim = faturamento * (1 + f) + despesas * (1 + d)
        media = total_sim / n_periodos if n_periodos else 0.0
        cor = "#1b5e20" if media >= 0 else "#c62828"
        self._card_tend_saldo._lbl.setText(f"{fmt_valor(media)} por período")
        self._card_tend_saldo.setStyleSheet(
            f"QFrame{{background:#f5f5f5;border:2px solid {cor};border-radius:8px;}}")
        self._card_tend_saldo._lbl.setStyleSheet(
            f"font-size:22px;font-weight:bold;color:{cor};border:none;")
        # subtítulo: só quando há simulação ativa, mostra o saldo real de referência
        sub = self._card_tend_saldo._lbl_sub
        if f != 0 or d != 0:
            real = (faturamento + despesas) / n_periodos if n_periodos else 0.0
            sub.setText(f"simulação (faturamento {self._sp_fat.value():+.2f}%, "
                        f"despesas {self._sp_desp.value():+.2f}%)  •  "
                        f"saldo real: {fmt_valor(real)} por período")
            sub.setVisible(True)
        else:
            sub.setVisible(False)

    def _atualizar_card_painel(self, painel, df, n_periodos):
        col, lst, card = painel["col"], painel["lst"], painel["card"]
        selecionados = [
            lst.item(i).text() for i in range(lst.count())
            if lst.item(i).checkState() == Qt.Checked
        ]
        df_sel = df[df[col].isin(selecionados)] if selecionados else df.iloc[0:0]
        total = df_sel["Valor"].sum()
        media = total / n_periodos if n_periodos else 0.0
        cor = "#1b5e20" if media >= 0 else "#c62828"
        card._lbl_media.setStyleSheet(f"font-size:16px;font-weight:bold;color:{cor};border:none;")
        card._lbl_media.setText(fmt_valor(media))
        card._lbl_total.setText(f"Total no período: {fmt_valor(total)}")

    def _preencher(self):
        if not hasattr(self, "_df_full"):
            return
        df = self._df_full.copy()
        if self._f_ano.currentText() != "(todos)":
            df = df[df["Ano"] == int(self._f_ano.currentText())]
        mes_sel = self._f_mes.currentText()
        if mes_sel != "(todos)":
            df = df[df["Mes"] == int(mes_sel.split(" – ")[0])]
        if self._chk_periodo.isChecked():
            de  = self._dt_de.date().toPyDate()
            ate = self._dt_ate.date().toPyDate()
            df = df[(df["_DataDT"].dt.date >= de) & (df["_DataDT"].dt.date <= ate)]

        gran = self._cb_gran.currentText()
        n_periodos = self._qte_periodos(df, gran)
        self._atualizar_card_destaque(df, n_periodos)
        for painel in self._paineis:
            self._atualizar_card_painel(painel, df, n_periodos)

        # aviso de projeção quando há menos de 1 período completo de dados
        if 0 < n_periodos < 1:
            unidade = "um ano" if gran == "Ano" else "um mês"
            self._lbl_previsao.setText(
                f"⚠ Há menos de {unidade} de dados: os valores acima são uma "
                f"projeção (estimativa para {unidade} inteiro, mantido o ritmo atual).")
            self._lbl_previsao.setVisible(True)
        else:
            self._lbl_previsao.setVisible(False)


# ═══════════════════════════════════════════════════════════
#  JANELAS DA PROTEÇÃO COM SENHA
# ═══════════════════════════════════════════════════════════

def _campo_senha(dica=""):
    ed = QLineEdit()
    ed.setEchoMode(QLineEdit.Password)
    ed.setPlaceholderText(dica)
    return ed


class DialogoNovaSenha(QDialog):
    """Pede senha atual, chave de recuperação e/ou senha nova (com a repetição).
    `acao(dlg)` roda ao clicar no botão; um ErroSenha aparece na própria janela."""

    def __init__(self, titulo, texto, acao, parent=None, pedir_atual=False,
                 pedir_recuperacao=False, pedir_nova=True, mostrar_lembrar=False,
                 botao="Continuar", cor_botao="#1b5e20"):
        super().__init__(parent)
        self._acao = acao
        self.setWindowTitle(titulo)
        self.setModal(True)
        self.setMinimumWidth(480)
        lay = QVBoxLayout(self)
        lay.addWidget(_rotulo(texto))
        form = QFormLayout()
        self._atual = _campo_senha() if pedir_atual else None
        self._recuperacao = None
        if pedir_recuperacao:
            self._recuperacao = QLineEdit()
            self._recuperacao.setPlaceholderText("XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX")
            self._recuperacao.setFont(QFont("Consolas", 11))
        self._nova = _campo_senha(f"pelo menos {SENHA_MINIMA} letras ou números") if pedir_nova else None
        self._repetir = _campo_senha() if pedir_nova else None
        if self._atual is not None:
            form.addRow("Senha atual:", self._atual)
        if self._recuperacao is not None:
            form.addRow("Chave de recuperação:", self._recuperacao)
        if self._nova is not None:
            form.addRow("Senha nova:" if (pedir_atual or pedir_recuperacao) else "Senha:", self._nova)
            form.addRow("Repita a senha:", self._repetir)
        lay.addLayout(form)
        self._lembrar = QCheckBox("Lembrar neste computador (não pedir a senha ao abrir o programa)")
        self._lembrar.setVisible(mostrar_lembrar and _pode_lembrar())
        lay.addWidget(self._lembrar)
        self._erro = _rotulo("")
        self._erro.setStyleSheet("color:#c62828;")
        lay.addWidget(self._erro)
        botoes = QHBoxLayout()
        botoes.addStretch()
        cancelar = QPushButton("Cancelar")
        cancelar.clicked.connect(self.reject)
        botoes.addWidget(cancelar)
        self._ok = _btn(botao, cor_botao, self._confirmar, 120)
        self._ok.setDefault(True)
        botoes.addWidget(self._ok)
        lay.addLayout(botoes)
        primeiro = next(c for c in (self._atual, self._recuperacao, self._nova) if c is not None)
        primeiro.setFocus()

    def senha_atual(self):
        return self._atual.text() if self._atual is not None else ""

    def recuperacao(self):
        return self._recuperacao.text() if self._recuperacao is not None else ""

    def senha(self):
        return self._nova.text() if self._nova is not None else ""

    def lembrar(self):
        return not self._lembrar.isHidden() and self._lembrar.isChecked()

    def _confirmar(self):
        if self._atual is not None and not self._atual.text():
            self._erro.setText("Digite a senha atual.")
            return
        if self._recuperacao is not None and len(_normalizar_codigo(self._recuperacao.text())) != 30:
            self._erro.setText("A chave de recuperação tem 30 letras e números (6 grupos de 5).")
            return
        if self._nova is not None:
            if len(self._nova.text()) < SENHA_MINIMA:
                self._erro.setText(f"A senha precisa ter pelo menos {SENHA_MINIMA} letras ou números.")
                return
            if self._nova.text() != self._repetir.text():
                self._erro.setText("As duas senhas não são iguais.")
                return
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            self._acao(self)
        except ErroSenha as e:
            self._erro.setText(str(e))
            return
        except (OSError, sqlite3.Error) as e:
            self._erro.setText(f"Não deu certo: {e}")
            return
        finally:
            QApplication.restoreOverrideCursor()
        self.accept()


class DialogoChaveRecuperacao(QDialog):
    """Mostra a chave de recuperação; só continua depois de a pessoa dizer que guardou."""

    def __init__(self, chave, parent=None):
        super().__init__(parent)
        self._chave = chave
        self.setWindowTitle("Guarde a chave de recuperação")
        self.setModal(True)
        self.setMinimumWidth(560)
        lay = QVBoxLayout(self)
        lay.addWidget(_rotulo(
            "Esta é a <b>chave de recuperação</b> da sua base. Se você esquecer a senha, é com "
            "ela que a base abre. <b>Sem a senha e sem esta chave, ninguém consegue abrir a "
            "base — nem você.</b>"))
        rot = QLabel(chave)
        rot.setTextInteractionFlags(Qt.TextSelectableByMouse)
        rot.setAlignment(Qt.AlignCenter)
        rot.setStyleSheet("font-family:Consolas,'Courier New',monospace; font-size:20px; "
                          "font-weight:bold; letter-spacing:1px; padding:14px; "
                          "background:#f1f8e9; border:1px solid #aed581; border-radius:6px;")
        lay.addWidget(rot)
        lay.addWidget(_rotulo(
            "Anote num papel ou imprima e guarde num lugar seguro. Se salvar em arquivo, não "
            "deixe junto da base (nem na mesma pasta da nuvem)."))
        linha = QHBoxLayout()
        linha.addWidget(_btn("Copiar", "#1565C0", self._copiar, 100))
        linha.addWidget(_btn("Salvar em arquivo...", "#1565C0", self._salvar, 170))
        linha.addStretch()
        lay.addLayout(linha)
        self._msg = QLabel("")
        self._msg.setStyleSheet("color:#1b5e20;")
        lay.addWidget(self._msg)
        self._guardei = QCheckBox("Guardei a chave de recuperação num lugar seguro")
        lay.addWidget(self._guardei)
        botoes = QHBoxLayout()
        botoes.addStretch()
        cancelar = QPushButton("Cancelar")
        cancelar.clicked.connect(self.reject)
        botoes.addWidget(cancelar)
        self._ok = _btn("Continuar", "#1b5e20", self.accept, 120)
        self._ok.setEnabled(False)
        self._guardei.toggled.connect(self._ok.setEnabled)
        botoes.addWidget(self._ok)
        lay.addLayout(botoes)

    def _copiar(self):
        QApplication.clipboard().setText(self._chave)
        self._msg.setText("Copiada. Cole num lugar seguro (e não deixe só na área de transferência).")

    def _salvar(self):
        pasta = os.path.join(os.path.expanduser("~"), "Documents")
        if not os.path.isdir(pasta):
            pasta = os.path.expanduser("~")
        destino, _ = QFileDialog.getSaveFileName(
            self, "Salvar a chave de recuperação",
            os.path.join(pasta, "Chave de recuperação - Fluxo de Caixa.txt"), "Texto (*.txt)")
        if not destino:
            return
        if os.path.normcase(os.path.dirname(os.path.abspath(destino))) == \
                os.path.normcase(os.path.dirname(os.path.abspath(DB_PATH))):
            QMessageBox.warning(self, "Chave de recuperação",
                                "Não salve a chave na mesma pasta da base: quem pegar a pasta "
                                "teria a base e a chave. Escolha outro lugar.")
            return
        with open(destino, "w", encoding="utf-8") as f:
            f.write("Fluxo de Caixa — chave de recuperação da base\n"
                    f"Base: {os.path.basename(DB_PATH)}\n"
                    f"Criada em: {datetime.datetime.now():%d/%m/%Y %H:%M}\n\n"
                    f"{self._chave}\n\n"
                    "Use esta chave se esquecer a senha (botão \"Esqueci a senha\").\n")
        self._msg.setText(f"Salva em {destino}.")


class DialogoAbrirBase(QDialog):
    """Pede a senha da base protegida (ao abrir o programa ou ao trocar de base)."""

    def __init__(self, caminho, parent=None, texto=None, descartar_atual=False):
        super().__init__(parent)
        self._caminho = caminho
        self._descartar = descartar_atual
        self.setWindowTitle("Base protegida com senha")
        self.setModal(True)
        self.setMinimumWidth(440)
        lay = QVBoxLayout(self)
        lay.addWidget(_rotulo(texto or f"A base <b>{html_escape(os.path.basename(caminho))}</b> está "
                              "protegida. Digite a senha para abrir."))
        self._senha = _campo_senha("senha")
        self._senha.returnPressed.connect(self._abrir)
        lay.addWidget(self._senha)
        self._lembrar = QCheckBox("Lembrar neste computador")
        self._lembrar.setVisible(_pode_lembrar())
        lay.addWidget(self._lembrar)
        self._erro = _rotulo("")
        self._erro.setStyleSheet("color:#c62828;")
        lay.addWidget(self._erro)
        botoes = QHBoxLayout()
        esqueci = QPushButton("Esqueci a senha")
        esqueci.setFlat(True)
        esqueci.setCursor(Qt.PointingHandCursor)
        esqueci.setStyleSheet("QPushButton{color:#1565C0; text-decoration:underline; border:none;}")
        esqueci.clicked.connect(self._recuperar)
        botoes.addWidget(esqueci)
        botoes.addStretch()
        cancelar = QPushButton("Cancelar")
        cancelar.clicked.connect(self.reject)
        botoes.addWidget(cancelar)
        self._ok = _btn("Abrir", "#1b5e20", self._abrir, 100)
        botoes.addWidget(self._ok)
        lay.addLayout(botoes)
        self._senha.setFocus()

    def _abrir(self):
        if not self._senha.text():
            self._erro.setText("Digite a senha.")
            return
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            abrir_base_protegida(self._caminho, senha=self._senha.text(), descartar_atual=self._descartar)
        except ErroSenha as e:
            self._erro.setText(str(e))
            self._senha.selectAll()
            self._senha.setFocus()
            return
        except (OSError, sqlite3.Error) as e:
            self._erro.setText(f"Não consegui abrir o arquivo: {e}")
            return
        finally:
            QApplication.restoreOverrideCursor()
        if not self._lembrar.isHidden() and self._lembrar.isChecked():
            lembrar_chave_aqui(True)
        self.accept()

    def _recuperar(self):
        caminho, descartar = self._caminho, self._descartar

        def acao(dlg):
            abrir_base_protegida(caminho, recuperacao=dlg.recuperacao(), descartar_atual=descartar)
            trocar_senha(dlg.senha())
            if dlg.lembrar():
                lembrar_chave_aqui(True)

        dlg = DialogoNovaSenha(
            "Esqueci a senha",
            "Digite a <b>chave de recuperação</b> (a que você guardou quando protegeu a base) "
            "e escolha uma senha nova. A chave de recuperação continua a mesma.",
            acao, self, pedir_recuperacao=True, mostrar_lembrar=True, botao="Abrir")
        if dlg.exec_() == QDialog.Accepted:
            self.accept()


def preparar_base(parent=None) -> bool:
    """Antes de usar o DB_PATH: se é uma base protegida, abre com a chave lembrada
    neste computador ou pedindo a senha. False = a pessoa desistiu."""
    if not arquivo_protegido(DB_PATH):
        return True
    if _BASE is not None and _mesmo_arquivo(_BASE.caminho, DB_PATH):
        return True
    erro = cripto_indisponivel()
    if erro:
        QMessageBox.critical(parent, "Base protegida com senha",
                             f"O arquivo {os.path.basename(DB_PATH)} está protegido com senha, "
                             f"mas este programa não consegue abri-lo.\n\n{erro}")
        return False
    if abrir_com_chave_lembrada(DB_PATH) or DialogoAbrirBase(DB_PATH, parent).exec_() == QDialog.Accepted:
        adotar_protecao()
        return True
    return False


# ═══════════════════════════════════════════════════════════
#  ABA CONFIGURAÇÕES
# ═══════════════════════════════════════════════════════════

def _rotulo(texto):
    """Texto explicativo que quebra a linha conforme a largura da janela."""
    lbl = QLabel(texto)
    lbl.setWordWrap(True)
    return lbl


class AbaConfiguracoes(QWidget):

    def __init__(self, on_db_trocado=None, on_celular_gravou=None):
        super().__init__()
        self._on_db_trocado = on_db_trocado
        self._servidor = _ServidorCelular(self)
        self._tailscale = _Tailscale(self)
        if on_celular_gravou:
            self._servidor.gravou.connect(on_celular_gravou)
        self._build()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(20, 16, 20, 16)
        root.setSpacing(18)

        # ── Banco de dados ─────────────────────────────────
        grp_db = QGroupBox("Banco de Dados")
        lay_db = QHBoxLayout(grp_db)
        self._ed_db_path = QLineEdit(DB_PATH)
        self._ed_db_path.setReadOnly(True)
        lay_db.addWidget(self._ed_db_path, 1)
        lay_db.addWidget(_btn("Procurar...", "#1565C0", self._procurar_banco, 110))
        root.addWidget(grp_db)

        # ── Celular (Tailscale) ─────────────────────────────
        root.addWidget(self._montar_celular())

        # ── Proteção com senha ──────────────────────────────
        root.addWidget(self._montar_protecao())

        # ── Senha de acesso (só sem a proteção disponível) ──
        grp_senha = QGroupBox("Senha de Acesso ao Programa")
        lay_senha = QFormLayout(grp_senha)
        self._ed_senha1 = QLineEdit(); self._ed_senha1.setEchoMode(QLineEdit.Password)
        self._ed_senha2 = QLineEdit(); self._ed_senha2.setEchoMode(QLineEdit.Password)
        lay_senha.addRow("Nova senha:", self._ed_senha1)
        lay_senha.addRow("Confirmar senha:", self._ed_senha2)
        botoes_senha = QHBoxLayout()
        botoes_senha.addWidget(_btn("Definir senha", "#1b5e20", self._definir_senha, 130))
        botoes_senha.addWidget(_btn("Remover senha", "#c62828", self._remover_senha, 130))
        botoes_senha.addStretch()
        lay_senha.addRow("", botoes_senha)
        self._lbl_status_senha = QLabel()
        lay_senha.addRow("", self._lbl_status_senha)
        root.addWidget(grp_senha)
        grp_senha.setVisible(bool(cripto_indisponivel()))   # com a proteção, ela não é preciso
        self._atualizar_status_senha()

        # ── Backup ───────────────────────────────────────────
        grp_backup = QGroupBox("Backup")
        lay_backup = QVBoxLayout(grp_backup)

        # backup manual (já existente)
        row_man = QHBoxLayout()
        row_man.addWidget(QLabel("Salva uma cópia completa do banco de dados atual."))
        row_man.addStretch()
        row_man.addWidget(_btn("Fazer backup...", "#6A1B9A", self._fazer_backup, 140))
        lay_backup.addLayout(row_man)

        # backup automático ao fechar
        self._chk_backup_auto = QCheckBox("Fazer backup automático ao fechar o programa")
        self._chk_backup_auto.setChecked(bool(cfg_load().get("backup_auto")))
        self._chk_backup_auto.toggled.connect(self._toggle_backup_auto)
        lay_backup.addWidget(self._chk_backup_auto)

        row_pasta = QHBoxLayout()
        row_pasta.addWidget(QLabel("Pasta dos backups automáticos:"))
        self._ed_backup_dir = QLineEdit(self._pasta_backup_auto())
        self._ed_backup_dir.setReadOnly(True)
        row_pasta.addWidget(self._ed_backup_dir, 1)
        row_pasta.addWidget(_btn("Escolher pasta...", "#1565C0", self._escolher_pasta_backup, 140))
        lay_backup.addLayout(row_pasta)

        lay_backup.addWidget(_rotulo(
            "Mantém automaticamente os 10 backups mais recentes (os mais antigos "
            "são apagados)."))
        root.addWidget(grp_backup)

        # ── Validação de datas (aba Dados) ────────────────────
        grp_dt = QGroupBox("Validação de datas (aba Dados)")
        lay_dt = QVBoxLayout(grp_dt)
        lay_dt.addWidget(_rotulo(
            "Ao salvar um lançamento, o programa avisa se a data digitada estiver "
            "muito longe de hoje (ajuda a pegar erros como o ano trocado)."))
        cfg = cfg_load()
        r1 = QHBoxLayout()
        r1.addWidget(QLabel("Avisar se a data estiver mais de"))
        self._sp_pas = QSpinBox(); self._sp_pas.setRange(0, 100000)
        self._sp_pas.setValue(int(cfg.get("data_aviso_passado", 400)))
        self._sp_pas.setSuffix(" dias")
        self._sp_pas.valueChanged.connect(
            lambda v: cfg_save({"data_aviso_passado": int(v)}))
        r1.addWidget(self._sp_pas)
        r1.addWidget(QLabel("no passado")); r1.addStretch()
        lay_dt.addLayout(r1)
        r2 = QHBoxLayout()
        r2.addWidget(QLabel("Avisar se a data estiver mais de"))
        self._sp_fut = QSpinBox(); self._sp_fut.setRange(0, 100000)
        self._sp_fut.setValue(int(cfg.get("data_aviso_futuro", 0)))
        self._sp_fut.setSuffix(" dias")
        self._sp_fut.valueChanged.connect(
            lambda v: cfg_save({"data_aviso_futuro": int(v)}))
        r2.addWidget(self._sp_fut)
        r2.addWidget(QLabel("no futuro  (0 = qualquer data futura avisa)")); r2.addStretch()
        lay_dt.addLayout(r2)
        root.addWidget(grp_dt)

        # ── Desempenho da aba Dados ──────────────────────────
        grp_perf = QGroupBox("Desempenho (aba Dados)")
        lay_perf = QVBoxLayout(grp_perf)
        lay_perf.addWidget(_rotulo(
            "Para a tela continuar rápida mesmo com muitos lançamentos, a aba Dados "
            "exibe apenas os mais recentes. Os filtros e as somas continuam usando "
            "a base inteira; para ver tudo, use Exportar XLSX/CSV."))
        r3 = QHBoxLayout()
        r3.addWidget(QLabel("Exibir no máximo"))
        self._sp_linhas = QSpinBox(); self._sp_linhas.setRange(0, 1000000)
        self._sp_linhas.setValue(int(cfg.get("dados_max_linhas", 500)))
        self._sp_linhas.setSingleStep(100)
        self._sp_linhas.setSuffix(" lançamentos")
        self._sp_linhas.valueChanged.connect(
            lambda v: cfg_save({"dados_max_linhas": int(v)}))
        r3.addWidget(self._sp_linhas)
        r3.addWidget(QLabel("na tabela  (0 = sem limite; mudança vale ao reabrir a aba)"))
        r3.addStretch()
        lay_perf.addLayout(r3)
        root.addWidget(grp_perf)

        root.addStretch()

    # ── celular (sincronização pelo Tailscale) ────────────
    def _montar_celular(self):
        grp = QGroupBox("Celular — sincronização pelo Tailscale")
        lay = QVBoxLayout(grp)
        txt = _rotulo(
            "O celular (versão web do Fluxo de Caixa) usa o mesmo dados.db deste computador, "
            "sem Google Drive: os dois conversam direto pelo Tailscale, com o programa aberto aqui. "
            "Precisa do Tailscale instalado e ligado no computador e no celular, com a mesma conta "
            "(veja o manual).")
        lay.addWidget(txt)

        cfg = cfg_load()
        self._chk_celular = QCheckBox("Permitir que o celular sincronize com este computador")
        self._chk_celular.setChecked(bool(cfg.get("celular_ligado")))
        self._chk_celular.toggled.connect(self._toggle_celular)
        lay.addWidget(self._chk_celular)

        self._box_celular = QWidget()
        form = QFormLayout(self._box_celular)
        form.setContentsMargins(0, 0, 0, 0)
        r_end = QHBoxLayout()
        self._ed_celular_end = QLineEdit(cfg.get("celular_endereco", ""))
        self._ed_celular_end.setReadOnly(True)
        self._ed_celular_end.setPlaceholderText("(aparece quando o Tailscale publicar o endereço)")
        r_end.addWidget(self._ed_celular_end, 1)
        r_end.addWidget(_btn("Copiar", "#1565C0", self._copiar_endereco, 90))
        form.addRow("Endereço:", r_end)
        r_cod = QHBoxLayout()
        self._lbl_celular_cod = QLabel()
        self._lbl_celular_cod.setTextInteractionFlags(Qt.TextSelectableByMouse)
        self._lbl_celular_cod.setStyleSheet(
            "font-family: Consolas, 'Courier New', monospace; font-size: 15pt; "
            "font-weight: bold; letter-spacing: 2px; color:#0d47a1;")
        r_cod.addWidget(self._lbl_celular_cod)
        r_cod.addSpacing(12)
        r_cod.addWidget(_btn("Novo código", "#6A1B9A", self._novo_codigo, 120))
        r_cod.addStretch()
        form.addRow("Código:", r_cod)
        self._lbl_celular_sit = QLabel()
        self._lbl_celular_sit.setWordWrap(True)
        self._lbl_celular_sit.setTextFormat(Qt.RichText)
        self._lbl_celular_sit.linkActivated.connect(self._link_celular)
        form.addRow("Situação:", self._lbl_celular_sit)
        self._lbl_celular_contato = QLabel("—")
        form.addRow("Último contato:", self._lbl_celular_contato)
        lay.addWidget(self._box_celular)

        self._servidor.contato.connect(self._contato_celular)
        self._tailscale.publicado.connect(self._ts_publicado)
        self._tailscale.link.connect(self._ts_link)
        self._tailscale.falhou.connect(self._ts_falhou)
        self._ts_ok = False
        self._box_celular.setVisible(self._chk_celular.isChecked())
        if self._chk_celular.isChecked():
            QTimer.singleShot(0, self._ligar_celular)
        return grp

    def _codigo_celular(self):
        cod = cfg_load().get("celular_codigo")
        if not cod or len(_normalizar_codigo(cod)) < 8:
            cod = _novo_codigo_celular()
            cfg_save({"celular_codigo": cod})
        return cod

    def _situacao_celular(self, html, cor="#424242"):
        self._lbl_celular_sit.setText(f"<span style='color:{cor}'>{html}</span>")

    def _toggle_celular(self, ligado):
        cfg_save({"celular_ligado": bool(ligado)})
        self._box_celular.setVisible(ligado)
        if ligado:
            self._ligar_celular()
        else:
            self._servidor.parar()
            self._tailscale.despublicar()
            self._ts_ok = False
            self._lbl_celular_contato.setText("—")

    def _ligar_celular(self):
        cod = self._codigo_celular()
        self._lbl_celular_cod.setText(cod)
        try:
            self._servidor.iniciar(cod)
        except OSError:
            self._situacao_celular(
                f"⚠️ A porta {PORTA_CELULAR} deste computador já está em uso. O programa está aberto "
                "duas vezes (ou o teste_tailscale.py está rodando)? Feche o outro e "
                "<a href='#tentar'>tente de novo</a>.", "#c62828")
            return
        self._ts_ok = False
        self._situacao_celular("⏳ Conferindo o Tailscale…")
        self._tailscale.publicar()

    def _ts_publicado(self, endereco):
        if not self._chk_celular.isChecked():
            return
        self._ts_ok = True
        self._ed_celular_end.setText(endereco)
        cfg_save({"celular_endereco": endereco})
        self._situacao_celular(
            "✅ Pronto. No celular, abra o Fluxo de Caixa (versão web), vá em <b>Configurações → "
            "Sincronização → Conectar ao computador</b> e digite o endereço e o código acima. "
            "Deixe o programa aberto: o celular só sincroniza enquanto ele está aberto.", "#1b5e20")

    def _ts_link(self, url):
        if not self._chk_celular.isChecked():
            return
        self._situacao_celular(
            "⚠️ Falta ligar o HTTPS na sua conta Tailscale (é só uma vez): "
            f"<a href='{url}'>clique aqui</a>, entre na conta e confirme. "
            "Depois disso, esta tela fica pronta sozinha.", "#e65100")

    def _ts_falhou(self, tipo, detalhe):
        if not self._chk_celular.isChecked():
            return
        tentar = " <a href='#tentar'>Tentar de novo</a>"
        if tipo == "nao-instalado":
            msg = ("⚠️ O Tailscale não está instalado neste computador. Instale-o "
                   "(<a href='https://tailscale.com/download'>tailscale.com/download</a>), "
                   "entre com a mesma conta do celular e" + tentar.lower() + ".")
        elif tipo == "desligado":
            msg = ("⚠️ O Tailscale está desligado (ou sem conta) neste computador. Ligue-o pelo "
                   "ícone perto do relógio e entre na sua conta." + tentar)
        elif tipo == "sem-nome":
            msg = ("⚠️ O Tailscale não informou o nome deste computador. Confira, no painel do "
                   "Tailscale (DNS), se o <b>MagicDNS</b> está ligado." + tentar)
        else:
            msg = ("⚠️ O Tailscale não publicou o endereço: "
                   f"<i>{html_escape(detalhe)}</i><br>Se a mensagem fala de permissão (\"Access "
                   "denied\"), abra o Prompt de Comando como administrador e rode "
                   f"<b>tailscale serve --bg {PORTA_CELULAR}</b> uma vez." + tentar)
        self._situacao_celular(msg, "#c62828")

    def _link_celular(self, url):
        if url == "#tentar":
            self._ligar_celular()
        else:
            QDesktopServices.openUrl(QUrl(url))

    def _contato_celular(self, aparelho):
        self._lbl_celular_contato.setText(
            f"{aparelho} às {datetime.datetime.now():%H:%M:%S}")

    def _copiar_endereco(self):
        end = self._ed_celular_end.text()
        if end:
            QApplication.clipboard().setText(end)

    def _novo_codigo(self):
        resp = QMessageBox.question(
            self, "Novo código",
            "Trocar o código de pareamento?\n\nOs celulares já conectados vão pedir o código "
            "novo para continuar sincronizando.", QMessageBox.Yes | QMessageBox.No)
        if resp != QMessageBox.Yes:
            return
        cod = _novo_codigo_celular()
        cfg_save({"celular_codigo": cod})
        self._lbl_celular_cod.setText(cod)
        self._servidor.codigo = _normalizar_codigo(cod)

    def encerrar(self):
        """Ao fechar o programa."""
        self._servidor.parar()
        self._tailscale.cancelar()

    # ── banco de dados ────────────────────────────────────
    def _procurar_banco(self):
        global DB_PATH
        caminho, _ = QFileDialog.getOpenFileName(
            self, "Selecionar banco de dados", os.path.dirname(DB_PATH),
            "Banco de dados (*.db);;Todos os arquivos (*)")
        if not caminho:
            return
        resp = QMessageBox.question(
            self, "Trocar banco de dados",
            f"Trocar para o banco:\n{caminho}\n\n"
            "O programa vai recarregar todos os dados. Continuar?",
            QMessageBox.Yes | QMessageBox.No)
        if resp != QMessageBox.Yes:
            return
        antigo = DB_PATH
        DB_PATH = caminho
        if arquivo_protegido(caminho):
            if not preparar_base(self):
                DB_PATH = antigo            # desistiu: continua na base de antes
                return
        else:
            fechar_base_protegida()
        cfg_save({"db_path": caminho})
        init_db()
        trazer_pluggy_de_volta_para_o_programa()
        self._ed_db_path.setText(DB_PATH)
        self._mostrar_protecao()
        if self._on_db_trocado:
            self._on_db_trocado()
        QMessageBox.information(self, "Banco de dados", "Banco de dados trocado com sucesso.")

    # ── proteção com senha ─────────────────────────────────
    def _montar_protecao(self):
        grp = QGroupBox("Proteger a base com senha")
        lay = QVBoxLayout(grp)
        self._lbl_protecao = _rotulo("")
        lay.addWidget(self._lbl_protecao)
        linha = QHBoxLayout()
        self._bt_proteger = _btn("Proteger com senha...", "#1b5e20", self._proteger, 180)
        self._bt_trocar_senha = _btn("Trocar a senha...", "#1565C0", self._trocar_senha_base, 150)
        self._bt_nova_chave = _btn("Nova chave de recuperação...", "#1565C0", self._nova_chave, 230)
        self._bt_desproteger = _btn("Tirar a proteção...", "#c62828", self._desproteger, 160)
        for bt in (self._bt_proteger, self._bt_trocar_senha, self._bt_nova_chave, self._bt_desproteger):
            linha.addWidget(bt)
        linha.addStretch()
        lay.addLayout(linha)
        self._chk_lembrar = QCheckBox("Lembrar a senha neste computador (não pedir ao abrir o programa)")
        self._chk_lembrar.toggled.connect(self._mudou_lembrar)
        lay.addWidget(self._chk_lembrar)
        self._linha_antiga = QWidget()
        hl = QHBoxLayout(self._linha_antiga)
        hl.setContentsMargins(0, 0, 0, 0)
        hl.addWidget(_rotulo("Há também uma <b>senha de acesso</b> antiga: ela só impede de abrir o "
                             "programa, e o dados.db continua legível por fora."), 1)
        hl.addWidget(_btn("Remover a senha antiga", "#c62828", self._remover_senha, 190))
        lay.addWidget(self._linha_antiga)
        self._mostrar_protecao()
        return grp

    def _mostrar_protecao(self):
        erro = cripto_indisponivel()
        prot = base_protegida()
        if prot:
            txt = ("<b style='color:#1b5e20'>A base está protegida.</b> O dados.db é gravado "
                   "embaralhado: só abre com a senha ou com a chave de recuperação, mesmo numa "
                   "pasta da nuvem. O pluggy.json e as cópias de backup também.")
        else:
            txt = ("<b>A base não está protegida:</b> quem tiver o arquivo dados.db (por exemplo, "
                   "numa pasta da nuvem) consegue ler os seus lançamentos. Com a senha, ele passa "
                   "a ser gravado embaralhado.")
            if erro:
                txt += f"<br><span style='color:#c62828'>{html_escape(erro)}</span>"
        self._lbl_protecao.setText(txt)
        self._bt_proteger.setVisible(not prot)
        self._bt_proteger.setEnabled(not erro)
        for bt in (self._bt_trocar_senha, self._bt_nova_chave, self._bt_desproteger):
            bt.setVisible(prot)
        self._chk_lembrar.setVisible(prot and _pode_lembrar())
        self._chk_lembrar.blockSignals(True)
        self._chk_lembrar.setChecked(chave_lembrada_aqui())
        self._chk_lembrar.blockSignals(False)
        self._linha_antiga.setVisible(bool(cfg_load().get("auth")) and not erro)

    def _proteger(self):
        dlg = DialogoNovaSenha(
            "Proteger a base com senha",
            "O dados.db passa a ser gravado <b>embaralhado</b>: sem a senha, o arquivo não serve "
            "para nada, mesmo numa pasta da nuvem. Depois, o programa mostra uma "
            "<b>chave de recuperação</b>, que abre a base se você esquecer a senha.",
            lambda d: None, self, mostrar_lembrar=True)
        if dlg.exec_() != QDialog.Accepted:
            return
        chave = nova_chave_de_recuperacao()
        if DialogoChaveRecuperacao(chave, self).exec_() != QDialog.Accepted:
            return
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            n = ligar_protecao(dlg.senha(), chave, dlg.lembrar())
        except (ErroSenha, OSError, sqlite3.Error) as e:
            QApplication.restoreOverrideCursor()
            QMessageBox.critical(self, "Proteger a base", f"Não deu certo: {e}")
            return
        QApplication.restoreOverrideCursor()
        self._mostrar_protecao()
        msg = "Pronto: a base está protegida com senha."
        if n:
            msg += f"\n\nAs cópias da pasta backups ({n}) também foram protegidas."
        msg += ("\n\nNo celular, atualize a versão web antes de sincronizar: ela vai pedir a "
                "mesma senha.\n\nSe o dados.db fica numa pasta do Google Drive (ou do OneDrive), "
                "a nuvem ainda guarda por alguns dias as versões antigas do arquivo, sem a "
                "proteção. Para apagá-las, no site do Drive: botão direito no dados.db > "
                "Informações do arquivo > Gerenciar versões.")
        QMessageBox.information(self, "Proteger a base", msg)

    def _conferir_atual(self, dlg):
        if not confere_senha(dlg.senha_atual()):
            raise ErroSenha("A senha atual está errada.")

    def _trocar_senha_base(self):
        def acao(dlg):
            self._conferir_atual(dlg)
            trocar_senha(dlg.senha())

        dlg = DialogoNovaSenha("Trocar a senha", "A chave de recuperação continua a mesma.",
                               acao, self, pedir_atual=True, botao="Trocar")
        if dlg.exec_() == QDialog.Accepted:
            QMessageBox.information(self, "Trocar a senha",
                                    "Senha trocada. No celular, use a senha nova.")

    def _nova_chave(self):
        dlg = DialogoNovaSenha(
            "Nova chave de recuperação",
            "Uma chave de recuperação nova substitui a antiga, que deixa de abrir a base. "
            "Digite a senha atual para continuar.",
            self._conferir_atual, self, pedir_atual=True, pedir_nova=False)
        if dlg.exec_() != QDialog.Accepted:
            return
        chave = nova_chave_de_recuperacao()
        if DialogoChaveRecuperacao(chave, self).exec_() != QDialog.Accepted:
            return
        try:
            trocar_chave_de_recuperacao(chave)
        except (ErroSenha, OSError) as e:
            QMessageBox.critical(self, "Nova chave de recuperação", f"Não deu certo: {e}")
            return
        QMessageBox.information(self, "Nova chave de recuperação",
                                "Pronto: vale a chave nova. A antiga não abre mais a base.")

    def _desproteger(self):
        def acao(dlg):
            self._conferir_atual(dlg)
            desligar_protecao()

        dlg = DialogoNovaSenha(
            "Tirar a proteção",
            "O dados.db volta a ser gravado <b>sem embaralhar</b>: quem tiver o arquivo consegue "
            "ler os seus lançamentos. As cópias da pasta backups continuam protegidas (abrem com "
            "a senha). Digite a senha atual para continuar.",
            acao, self, pedir_atual=True, pedir_nova=False, botao="Tirar a proteção",
            cor_botao="#c62828")
        if dlg.exec_() == QDialog.Accepted:
            self._mostrar_protecao()
            QMessageBox.information(self, "Tirar a proteção",
                                    "Pronto: a base não está mais protegida com senha.")

    def _mudou_lembrar(self, sim):
        lembrar_chave_aqui(sim)

    # ── senha de acesso ────────────────────────────────────
    def _atualizar_status_senha(self):
        if hasattr(self, "_linha_antiga"):
            self._mostrar_protecao()
        if cfg_load().get("auth"):
            self._lbl_status_senha.setText("Senha de acesso está ATIVA.")
            self._lbl_status_senha.setStyleSheet("color:#1b5e20; font-weight:bold;")
        else:
            self._lbl_status_senha.setText("Nenhuma senha configurada (acesso livre).")
            self._lbl_status_senha.setStyleSheet("color:#888;")

    def _definir_senha(self):
        s1 = self._ed_senha1.text()
        s2 = self._ed_senha2.text()
        if not s1:
            QMessageBox.warning(self, "Senha", "Digite a nova senha.")
            return
        if s1 != s2:
            QMessageBox.warning(self, "Senha", "As senhas não coincidem.")
            return
        if len(s1) < 4:
            QMessageBox.warning(self, "Senha", "A senha deve ter ao menos 4 caracteres.")
            return
        salt = os.urandom(16).hex()
        cfg_save({"auth": {"salt": salt, "hash": _hash_senha(s1, salt)}})
        self._ed_senha1.clear(); self._ed_senha2.clear()
        self._atualizar_status_senha()
        QMessageBox.information(
            self, "Senha",
            "Senha definida com sucesso. Será exigida na próxima abertura do programa.")

    def _remover_senha(self):
        cfg = cfg_load()
        if not cfg.get("auth"):
            QMessageBox.information(self, "Senha", "Não há senha configurada.")
            return
        resp = QMessageBox.question(self, "Remover senha", "Remover a senha de acesso?",
                                      QMessageBox.Yes | QMessageBox.No)
        if resp != QMessageBox.Yes:
            return
        cfg.pop("auth", None)
        import json
        with open(CFG_PATH, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)
        self._atualizar_status_senha()
        QMessageBox.information(self, "Senha", "Senha removida.")

    # ── backup ─────────────────────────────────────────────
    def _fazer_backup(self):
        pasta = cfg_load().get("backup_dir") or os.path.dirname(DB_PATH)
        sugestao = f"backup_dados_{datetime.datetime.now():%Y%m%d_%H%M%S}.db"
        destino, _ = QFileDialog.getSaveFileName(
            self, "Salvar backup", os.path.join(pasta, sugestao),
            "Banco de dados (*.db)")
        if not destino:
            return
        try:
            shutil.copy2(DB_PATH, destino)
            cfg_save({"backup_dir": os.path.dirname(destino)})
            QMessageBox.information(self, "Backup", f"Backup salvo em:\n{destino}")
        except Exception as e:
            QMessageBox.critical(self, "Backup", f"Erro ao salvar backup:\n{e}")

    # ── backup automático ao fechar ────────────────────────
    def _pasta_backup_auto(self):
        return cfg_load().get("backup_auto_dir") or os.path.join(
            os.path.dirname(DB_PATH), "backups")

    def _toggle_backup_auto(self, ligado):
        cfg_save({"backup_auto": bool(ligado)})

    def _escolher_pasta_backup(self):
        pasta = QFileDialog.getExistingDirectory(
            self, "Escolher pasta dos backups automáticos", self._pasta_backup_auto())
        if not pasta:
            return
        cfg_save({"backup_auto_dir": pasta})
        self._ed_backup_dir.setText(pasta)


class DialogoConflito(QDialog):
    """Mostra os lançamentos que só existem na cópia de conflito da nuvem
    e deixa escolher quais trazer para o dados.db."""

    def __init__(self, caminho_copia, linhas, parent=None):
        super().__init__(parent)
        self.setWindowTitle("Cópia de conflito da nuvem")
        self.resize(780, 460)
        self._linhas = linhas
        lay = QVBoxLayout(self)
        n = len(linhas)
        txt = QLabel(
            f"A nuvem (Google Drive ou OneDrive) encontrou duas versões diferentes do dados.db — "
            f"provavelmente o arquivo "
            f"foi alterado aqui e em outro aparelho ao mesmo tempo (por exemplo, com este computador "
            f"sem internet). Ela guardou a outra versão como "
            f"<b>{os.path.basename(caminho_copia)}</b>.<br><br>"
            f"{'Este lançamento está' if n == 1 else f'Estes {n} lançamentos estão'} só nessa cópia. "
            f"Marque o que deve ser trazido para o dados.db:")
        txt.setWordWrap(True)
        lay.addWidget(txt)
        cab = ["Data", "Categoria", "Sub-Categoria", "Transação", "Descrição", "Valor"]
        self._tab = QTableWidget(n, len(cab))
        self._tab.setHorizontalHeaderLabels(cab)
        self._tab.verticalHeader().setVisible(False)
        self._tab.setEditTriggers(QAbstractItemView.NoEditTriggers)
        for i, r in enumerate(linhas):
            for j, v in enumerate(r):
                it = QTableWidgetItem(fmt_valor(v) if j == 5 else str(v or ""))
                if j == 0:
                    it.setFlags(it.flags() | Qt.ItemIsUserCheckable)
                    it.setCheckState(Qt.Checked)
                if j == 5:
                    it.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                self._tab.setItem(i, j, it)
        self._tab.resizeColumnsToContents()
        self._tab.horizontalHeader().setStretchLastSection(True)
        lay.addWidget(self._tab, 1)
        obs = QLabel("A cópia vai para a pasta “backups”, ao lado do dados.db, e não é oferecida de novo.")
        obs.setStyleSheet("color:#607d8b;")
        lay.addWidget(obs)
        bts = QDialogButtonBox()
        self._bt_trazer = bts.addButton("Trazer os marcados", QDialogButtonBox.AcceptRole)
        bts.addButton("Agora não", QDialogButtonBox.RejectRole)
        bts.accepted.connect(self.accept)
        bts.rejected.connect(self.reject)
        lay.addWidget(bts)

    def marcados(self):
        return [self._linhas[i] for i in range(self._tab.rowCount())
                if self._tab.item(i, 0).checkState() == Qt.Checked]


class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Fluxo de Caixa")
        self.setMinimumSize(800, 560)

        # restaurar geometria salva
        cfg = cfg_load().get("janela", {})
        if cfg.get("maximizado"):
            self.resize(cfg.get("largura", 1100), cfg.get("altura", 720))
            self.showMaximized()
        else:
            self.resize(cfg.get("largura", 1100), cfg.get("altura", 720))
            if "x" in cfg and "y" in cfg:
                self.move(cfg["x"], cfg["y"])

        tabs = QTabWidget()
        tabs.setDocumentMode(True)
        tabs.setFont(QFont("Segoe UI", 10))
        tabs.setObjectName("abas")                    # a faixa azul do visual (aplicar_tema)
        tabs.setAttribute(Qt.WA_StyledBackground, True)
        tabs.tabBar().setDrawBase(False)

        self._aba_form       = AbaForm()
        self._aba_import     = AbaImport(self._aba_form)
        self._aba_categorias = AbaCategorias(self._aba_form)
        self._aba_pivot      = AbaPivot()
        self._aba_dash       = AbaDashboard()
        self._aba_tendencias = AbaTendencias()
        self._aba_config     = AbaConfiguracoes(on_db_trocado=self._refresh_tudo,
                                                on_celular_gravou=self._celular_gravou)
        rolagem_config = QScrollArea()
        rolagem_config.setWidgetResizable(True)
        rolagem_config.setFrameShape(QFrame.NoFrame)
        rolagem_config.setWidget(self._aba_config)

        tabs.addTab(self._aba_form,       "  Dados  ")
        tabs.addTab(self._aba_import,     "  Importar  ")
        tabs.addTab(self._aba_categorias, "  Categorias  ")
        tabs.addTab(self._aba_pivot,      "  Tabela Dinâmica  ")
        tabs.addTab(self._aba_dash,       "  Dashboard  ")
        tabs.addTab(self._aba_tendencias, "  Médias  ")
        tabs.addTab(rolagem_config,       "  Configurações  ")
        tabs.currentChanged.connect(self._on_tab)

        self.setCentralWidget(tabs)
        self.statusBar().showMessage("Pronto")

        # vigia o dados.db: com ele na nuvem, o celular pode alterá-lo
        _marcar_arquivo_visto()
        self._sig_vista = None
        self._conflitos_adiados = set()
        self._voltas = 0
        self._vigia = QTimer(self)
        self._vigia.timeout.connect(self._vigiar_arquivo)
        self._vigia.start(2000)
        QTimer.singleShot(1500, self._procurar_copias_de_conflito)

    def closeEvent(self, event):
        maximizado = self.isMaximized()
        if maximizado:
            self.showNormal()  # para capturar tamanho restaurado
        cfg_save({"janela": {
            "maximizado": maximizado,
            "largura":    self.width(),
            "altura":     self.height(),
            "x":          self.x(),
            "y":          self.y(),
        }})
        self._aba_config.encerrar()
        fazer_backup_automatico()
        try:
            fechar_base_protegida()         # grava o que faltou (se faltou)
        except (ErroSenha, OSError, sqlite3.Error):
            pass
        event.accept()

    def _on_tab(self, idx):
        if idx == 2:
            self._aba_categorias.recarregar()
        if idx == 3:
            self._aba_pivot._gerar()
        if idx == 4:
            self._aba_dash.atualizar()
        if idx == 5:
            self._aba_tendencias.atualizar()

    def _refresh_tudo(self):
        """Recarrega todas as abas (troca de banco, ou o arquivo mudou por fora)."""
        self._aba_form._carregar()
        self._aba_categorias.recarregar()
        self._aba_pivot._gerar()
        self._aba_dash.atualizar()
        self._aba_tendencias.atualizar()
        _marcar_arquivo_visto()

    def _celular_gravou(self):
        """O celular acabou de mandar o dados.db (pelo Tailscale): mostra o que chegou."""
        if QApplication.activeModalWidget() is not None:
            return                      # o vigia recarrega quando a janela fechar
        self._sig_vista = None
        self._refresh_tudo()
        self.statusBar().showMessage(
            f"Dados atualizados às {datetime.datetime.now():%H:%M}: vieram do celular.", 15000)

    def _vigiar_arquivo(self):
        """A cada 2 s: se o dados.db mudou sem ter sido este programa (a nuvem
        trazendo o que foi feito no celular), recarrega as abas."""
        self._voltas += 1
        if self._voltas % 15 == 0:
            self._procurar_copias_de_conflito()
        sig = _assinatura_db()
        if sig is None:
            return                      # a nuvem pode estar trocando o arquivo
        if sig == _assinatura_propria and not _mudanca_de_fora:
            self._sig_vista = None
            return
        if sig != self._sig_vista:      # espera o arquivo parar de mudar
            self._sig_vista = sig
            return
        if QApplication.activeModalWidget() is not None:
            return                      # não recarrega por baixo de uma janela aberta
        if _BASE is None and arquivo_protegido(DB_PATH):
            self._pedir_senha_de_fora(outra_senha=False)   # protegida em outro aparelho
            return
        protegida_antes = base_protegida()
        try:
            if _BASE is not None:       # protegida: lê o arquivo embaralhado de novo
                con = conectar()
            else:
                con = sqlite3.connect(DB_PATH, timeout=1)
            con.execute("SELECT COUNT(*) FROM registros").fetchone()
            con.close()
        except ErroSenha as e:
            if "outra senha" in str(e):
                self._pedir_senha_de_fora(outra_senha=True)
            return                      # ainda sendo gravado: tenta na próxima
        except sqlite3.Error:
            return                      # ainda sendo gravado: tenta na próxima
        self._sig_vista = None
        self._refresh_tudo()
        if protegida_antes and not base_protegida():
            self._aba_config._mostrar_protecao()
            msg = "A proteção da base foi tirada em outro aparelho: o dados.db voltou a ser gravado sem senha."
        else:
            self._aba_config._mostrar_protecao()
            msg = (f"Dados atualizados às {datetime.datetime.now():%H:%M}: o dados.db foi alterado "
                   "em outro aparelho.")
        self.statusBar().showMessage(msg, 15000)
        self._procurar_copias_de_conflito()

    def _pedir_senha_de_fora(self, outra_senha):
        """A proteção foi ligada (ou ligada de novo, com outra senha) em outro aparelho,
        como a versão web pelo Google Drive: pede a senha e segue com a base embaralhada."""
        if getattr(self, "_pedindo_senha", False):
            return
        self._pedindo_senha = True
        try:
            estado_pluggy = pluggy_load() if _BASE is not None else None   # (com a chave de antes)
            nome = html_escape(os.path.basename(DB_PATH))
            texto = (f"A base <b>{nome}</b> foi protegida de novo em outro aparelho, com <b>outra "
                     "senha</b>. Digite a senha nova para continuar." if outra_senha else
                     f"A base <b>{nome}</b> foi protegida com senha em outro aparelho (por exemplo, "
                     "na versão web). Digite a senha para continuar.")
            dlg = DialogoAbrirBase(DB_PATH, self, texto=texto, descartar_atual=True)
            if dlg.exec_() != QDialog.Accepted:
                QMessageBox.information(
                    self, "Base protegida com senha",
                    "Sem a senha, o programa não consegue usar a base. Ele vai fechar agora: abra "
                    "de novo quando tiver a senha (ou a chave de recuperação).")
                self.close()
                return
            n = adotar_protecao(estado_pluggy)
            self._sig_vista = None
            self._refresh_tudo()
            self._aba_config._mostrar_protecao()
            msg = "A base está protegida com senha (a proteção veio de outro aparelho)."
            if n:
                msg += f" As cópias da pasta backups ({n}) também foram protegidas."
            self.statusBar().showMessage(msg, 20000)
        finally:
            self._pedindo_senha = False

    def _procurar_copias_de_conflito(self):
        if QApplication.activeModalWidget() is not None:
            return
        for copia in _copias_de_conflito():
            if copia in self._conflitos_adiados:
                continue
            try:
                extras = lancamentos_so_na_copia(copia)
            except (sqlite3.Error, OSError):
                continue                # ainda não dá para ler: tenta depois
            except ErroSenha:
                self._conflitos_adiados.add(copia)  # de outra base protegida: não é desta
                continue
            if not extras:
                try:
                    guardar_copia_de_conflito(copia)
                    self.statusBar().showMessage(
                        f"A nuvem criou {os.path.basename(copia)}, mas não havia nada novo nela: "
                        "guardada na pasta backups.", 15000)
                except OSError:
                    self._conflitos_adiados.add(copia)
                continue
            dlg = DialogoConflito(copia, extras, self)
            if dlg.exec_() != QDialog.Accepted:
                self._conflitos_adiados.add(copia)     # pergunta de novo na próxima abertura
                continue
            marcados = dlg.marcados()
            if marcados:
                trazer_lancamentos(marcados)
            try:
                guardar_copia_de_conflito(copia)
            except OSError:
                self._conflitos_adiados.add(copia)
            self._refresh_tudo()
            QMessageBox.information(
                self, "Cópia de conflito",
                f"{len(marcados)} lançamento(s) trazido(s) para o dados.db.\n\n"
                "A cópia foi guardada na pasta backups.")


# ═══════════════════════════════════════════════════════════

if __name__ == "__main__":
    _cfg_inicial = cfg_load()
    _db_salvo = _cfg_inicial.get("db_path")
    if _db_salvo and os.path.isfile(_db_salvo):
        DB_PATH = _db_salvo

    app = QApplication(sys.argv)
    app.setStyle("Fusion")
    aplicar_tema(app)

    if not preparar_base():         # base protegida: pede a senha (ou usa a lembrada)
        sys.exit(0)
    init_db()
    trazer_pluggy_de_volta_para_o_programa()
    if not base_protegida() and not _verificar_login():
        sys.exit(0)

    win = montar_janela(app)
    win.show()
    sys.exit(app.exec_())

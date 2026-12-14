"""
Teste: o celular consegue falar com este computador pelo Tailscale?

Como usar (no computador, com o Tailscale ligado):
  1. Rode:  python teste_tailscale.py
     (o script tenta publicar o endereço com "tailscale serve" sozinho)
  2. No celular, com o Tailscale ligado, abra
       https://psrs2000.github.io/Fluxo-de-Caixa/web/teste-tailscale.html
     e digite o endereço e o código que aparecem aqui.
  3. Para encerrar: Ctrl+C nesta janela.

Só usa o Python padrão (nada para instalar). O servidor escuta apenas em
127.0.0.1 (este computador); quem leva até ele, com HTTPS, é o Tailscale,
e só os aparelhos da sua conta Tailscale chegam lá.
"""
import hashlib
import http.server
import json
import os
import platform
import secrets
import shutil
import subprocess
import sys
import threading
import time

PORTA = 8765
TAMANHO = 2 * 1024 * 1024          # 2 MB, mais ou menos o tamanho de um dados.db grande
LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CODIGO = "".join(secrets.choice(LETRAS) for _ in range(6))

trava = threading.Lock()
arquivo = {"bytes": os.urandom(TAMANHO), "versao": 1}


def etag():
    return f'"v{arquivo["versao"]}"'


def sha(b):
    return hashlib.sha256(b).hexdigest()


def achar_tailscale():
    candidatos = [shutil.which("tailscale"), r"C:\Program Files\Tailscale\tailscale.exe",
                  "/Applications/Tailscale.app/Contents/MacOS/Tailscale"]
    for c in candidatos:
        if c and os.path.exists(c):
            return c
    return None


def nome_no_tailscale(ts):
    try:
        r = subprocess.run([ts, "status", "--json"], capture_output=True, text=True, timeout=15)
        eu = json.loads(r.stdout).get("Self") or {}
        return (eu.get("DNSName") or "").rstrip(".")
    except Exception:
        return ""


def publicar(ts):
    """tailscale serve --bg 8765: publica https://<este-computador>.ts.net/ -> 127.0.0.1:8765"""
    print(f"\n[tailscale] Publicando: tailscale serve --bg {PORTA}")
    try:
        p = subprocess.Popen([ts, "serve", "--bg", str(PORTA)], stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, text=True)
        for linha in p.stdout:
            print("[tailscale]", linha.rstrip())
        p.wait()
        if p.returncode == 0:
            print("[tailscale] Publicado.")
            return True
    except Exception as e:
        print("[tailscale] Erro:", e)
    print(f"[tailscale] Não deu certo. Abra o Prompt de Comando COMO ADMINISTRADOR e rode:\n"
          f"              tailscale serve --bg {PORTA}\n"
          f"            (se ele mostrar um link para ligar o HTTPS, abra o link e confirme).")
    return False


class Atende(http.server.BaseHTTPRequestHandler):
    server_version = "FluxoTeste/1"

    def log_message(self, fmt, *args):
        pass                                   # o registro é feito em responder()

    def cors(self):
        origem = self.headers.get("Origin")
        if origem:
            self.send_header("Access-Control-Allow-Origin", origem)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, PUT, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "authorization, content-type, if-match")
        self.send_header("Access-Control-Expose-Headers", "ETag, X-Sha256")
        self.send_header("Access-Control-Max-Age", "600")
        if self.headers.get("Access-Control-Request-Private-Network"):
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def responder(self, status, corpo=b"", tipo="application/json", extra=None):
        if isinstance(corpo, (dict, list)):
            corpo = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(corpo)
        ua = self.headers.get("User-Agent", "")
        quem = ("iPhone" if "iPhone" in ua else "iPad" if "iPad" in ua else "Android" if "Android" in ua
                else "Windows" if "Windows" in ua else "Mac" if "Macintosh" in ua else "?")
        print(f"{time.strftime('%H:%M:%S')}  {quem:8} {self.command:7} {self.path:10} -> {status}")

    def autorizado(self):
        return self.headers.get("Authorization", "") == f"Bearer {CODIGO}"

    def do_OPTIONS(self):
        self.responder(204, tipo="text/plain")

    def do_GET(self):
        if self.path.startswith("/ping"):
            if not self.autorizado():
                return self.responder(401, {"erro": "código de pareamento errado ou ausente"})
            return self.responder(200, {"ok": True, "computador": platform.node(),
                                        "hora": time.strftime("%H:%M:%S"), "python": sys.version.split()[0]})
        if self.path.startswith("/baixar"):
            if not self.autorizado():
                return self.responder(401, {"erro": "código errado"})
            with trava:
                b, e = arquivo["bytes"], etag()
            return self.responder(200, b, "application/octet-stream", {"ETag": e, "X-Sha256": sha(b)})
        return self.responder(404, {"erro": "não existe"})

    def do_PUT(self):
        if not self.path.startswith("/enviar"):
            return self.responder(404, {"erro": "não existe"})
        n = int(self.headers.get("Content-Length") or 0)
        corpo = self.rfile.read(n) if n else b""
        if not self.autorizado():
            return self.responder(401, {"erro": "código errado"})
        with trava:
            if self.headers.get("If-Match") != etag():
                return self.responder(412, {"erro": "o arquivo mudou desde que você baixou", "versao_atual": etag()})
            arquivo["bytes"] = corpo
            arquivo["versao"] += 1
            e = etag()
        return self.responder(200, {"tamanho": len(corpo), "sha256": sha(corpo), "etag": e}, extra={"ETag": e})


def main():
    try:
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORTA), Atende)
    except OSError as e:
        print(f"Não consegui usar a porta {PORTA} ({e}). Feche o que estiver usando essa porta e tente de novo.")
        input("Enter para sair...")
        return
    print("=" * 66)
    print(" Teste do Fluxo de Caixa pelo Tailscale")
    print("=" * 66)
    ts = achar_tailscale()
    nome = ""
    if ts:
        nome = nome_no_tailscale(ts)
        publicar(ts)
    else:
        print("\nNão achei o Tailscale neste computador (ele está instalado e ligado?).")
        print(f"Se estiver, rode num Prompt de Comando como administrador: tailscale serve --bg {PORTA}")
    print("\n" + "-" * 66)
    print(" No celular (com o Tailscale ligado), abra:")
    print("   https://psrs2000.github.io/Fluxo-de-Caixa/web/teste-tailscale.html")
    print(" e digite:")
    print(f"   Endereço:  {nome or '<nome-do-computador>.<sua-rede>.ts.net'}")
    print(f"   Código:    {CODIGO}")
    print("-" * 66)
    print(" Cada pedido que chegar aparece abaixo. Para encerrar: Ctrl+C.")
    print(f" Para desligar a publicação depois:  tailscale serve --https=443 off\n")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrado.")


if __name__ == "__main__":
    main()

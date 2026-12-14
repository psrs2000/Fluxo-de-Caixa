# Guia técnico — versão web e sincronização

Este guia é para quem quer **entender como a versão web funciona**, **publicar a sua própria cópia** dela ou **mexer no código**.

Para só **usar** o app, não é preciso nada disto: veja o manual do usuário (**[MANUAL.md](MANUAL.md)**), seções **12** (versão web) e **13** (sincronização pelo Google Drive).

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Onde está o código](#2-onde-está-o-código)
3. [Publicar a sua cópia no GitHub Pages](#3-publicar-a-sua-cópia-no-github-pages)
4. [Cadastro no Google (sincronização com o Google Drive)](#4-cadastro-no-google-sincronização-com-o-google-drive)
5. [Cadastro na Microsoft (OneDrive, opcional)](#5-cadastro-na-microsoft-onedrive-opcional)
6. [O aviso "Site perigoso" e o Google Search Console](#6-o-aviso-site-perigoso-e-o-google-search-console)
7. [Como a sincronização funciona por dentro](#7-como-a-sincronização-funciona-por-dentro)
8. [O programa do computador e a nuvem](#8-o-programa-do-computador-e-a-nuvem)
9. [Publicando uma versão nova do app](#9-publicando-uma-versão-nova-do-app)
10. [Rodando no próprio computador](#10-rodando-no-próprio-computador)

---

## 1. Visão geral

A versão web é um **PWA** (*Progressive Web App*): um site estático, sem servidor e sem etapa de compilação — só HTML, CSS e JavaScript (módulos ES). Ele pode ser instalado no celular ou no computador e funciona sem internet.

| Peça | Como é feita |
|---|---|
| **Banco de dados** | O mesmo arquivo SQLite do programa do computador (`dados.db`), aberto no navegador com o **[sql.js](https://github.com/sql-js/sql.js)** (SQLite compilado para WebAssembly). Mesmo esquema de tabelas: `registros`, `categorias`, `subcategorias`, `transacoes` |
| **Onde os dados ficam** | O arquivo inteiro é guardado no **IndexedDB** do navegador. Preferências (filtros, senha, estado da sincronização) ficam no `localStorage` |
| **Planilhas** | Importação e exportação de Excel/CSV com o **[SheetJS](https://sheetjs.com/)** |
| **Sem internet** | Um *service worker* (`sw.js`) guarda todos os arquivos do app no cache do navegador |
| **Sincronização** | O navegador conversa **direto** com o Google (login OAuth + Google Drive API v3) ou com a Microsoft (Microsoft Graph). Não há servidor intermediário nem senha/segredo guardado no código |

Arquivos da pasta `web/`:

| Arquivo | Função |
|---|---|
| `index.html`, `css/` | A tela (todas as abas e janelas) |
| `js/app.js` | Início: carrega o banco, a senha e as abas |
| `js/db.js` | O banco SQLite no navegador (abrir, gravar no IndexedDB, exportar) |
| `js/dados.js`, `pivot.js`, `dashboard.js`, `medias.js`, `categorias.js` | As abas (os cálculos seguem os do programa do computador) |
| `js/arquivo.js`, `backup.js`, `config.js`, `senha.js` | Aba Arquivo, backup automático, Configurações e senha de acesso |
| `js/nuvem.js` | Motor de sincronização e as telas dela (genérico, serve às duas nuvens) |
| `js/gdrive.js`, `js/onedrive.js` | Conversa com o Google Drive e com o OneDrive (login, listar, baixar, enviar) |
| `js/juntar.js` | Junção de três vias de dois `dados.db` (sem tela; dá para testar fora do navegador) |
| `js/nuvem-erros.js`, `ui.js`, `util.js`, `mostrar.js` | Erros da nuvem, avisos, utilidades, janela "Mostrar itens" |
| `vendor/` | sql.js e SheetJS (com as licenças) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Service worker, dados de instalação e ícones |
| `privacidade.html` | Política de privacidade (exigida pelo Google para publicar o cadastro) |

---

## 2. Onde está o código

- **Programa do computador:** `tabela_dinamica.py`, no ramo `main`.
- **Versão web:** pasta **`web/`** do ramo **`prototipo-pwa`** — **[github.com/psrs2000/Fluxo-de-Caixa/tree/prototipo-pwa/web](https://github.com/psrs2000/Fluxo-de-Caixa/tree/prototipo-pwa/web)**. É desse ramo que o GitHub Pages publica o site.
- **Endereço publicado:** **https://psrs2000.github.io/Fluxo-de-Caixa/web/**
- Na raiz do ramo `prototipo-pwa` (e também em `web/`) fica o arquivo de verificação do Google Search Console (`google….html`, seção 6). Não apague: o Google confere de tempos em tempos se ele continua lá.

---

## 3. Publicar a sua cópia no GitHub Pages

Qualquer pessoa pode publicar a sua própria cópia do app, de graça.

1. **Copie o repositório:** no GitHub, **Fork**. Desmarque *"Copy the main branch only"*, para vir também o ramo `prototipo-pwa`.
2. **Ligue o GitHub Pages:** no seu repositório, **Settings → Pages → Build and deployment**:
    - *Source:* **Deploy from a branch**;
    - *Branch:* **`prototipo-pwa`**, pasta **`/ (root)`** → **Save**.
3. Em 1 ou 2 minutos o app fica no ar em `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/web/` (o andamento aparece na aba **Actions**). **Maiúsculas e minúsculas importam** no caminho.
4. **Troque o que aponta para o endereço original:**
    - `web/js/gdrive.js` → `CLIENT_ID`: o ID que está no código só funciona no endereço `psrs2000.github.io`. Ponha o seu (seção 4) ou deixe vazio (`""`);
    - `web/js/onedrive.js` → `CLIENT_ID`: opcional (seção 5); vazio deixa o OneDrive escondido;
    - `web/privacidade.html` → os endereços do site, do código e do contato;
    - apague os arquivos `google….html` (são da verificação do endereço original).

**Sem nenhum ID, o app funciona normalmente** — só o bloco de sincronização fica escondido nas Configurações.

Qualquer outra hospedagem de sites estáticos também serve (Netlify, Cloudflare Pages, domínio próprio…), desde que seja **HTTPS** (o service worker e o login do Google exigem). O endereço de retorno do login (seções 4 e 5) tem de ser exatamente o endereço do app.

---

## 4. Cadastro no Google (sincronização com o Google Drive)

O Google só deixa um app acessar o Drive de alguém se esse app estiver cadastrado num projeto do **Google Cloud**. O cadastro é **gratuito, não pede cartão e não expira**. Dele sai um **ID do cliente** (`….apps.googleusercontent.com`), que é **público** e vai dentro do código.

> A **chave secreta do cliente** (*client secret*) **não é usada**: o login acontece todo no navegador. Não coloque nenhum segredo no código.

### 4.1 Passo a passo (uns 10 minutos)

Em **[console.cloud.google.com](https://console.cloud.google.com/)**, entre com a sua conta Google:

1. **Projeto:** *Selecionar projeto* → **Novo projeto** → nome (ex.: "Fluxo de Caixa") → **Criar**. Confira se o projeto novo está selecionado no topo.
2. **Ative a API do Drive:** menu → **APIs e serviços → Biblioteca** → procure **Google Drive API** → **Ativar**.
3. **Tela de consentimento:** menu → **Google Auth Platform** → **Primeiros passos** (ou *Visão geral → Começar*):
    - *Nome do app:* Fluxo de Caixa; *E-mail para suporte do usuário:* o seu;
    - *Público:* **Externo**;
    - *Dados de contato:* o seu e-mail → aceite a política → **Criar**.
4. **Usuários de teste:** **Público-alvo → Usuários de teste → Add users** → os Gmails que vão usar o app (enquanto o cadastro estiver em teste, só eles conseguem conectar; até 100).
5. **Permissão:** **Acesso a dados → Adicionar ou remover escopos** → marque **`.../auth/drive.file`** (*"ver, editar, criar e excluir apenas os arquivos específicos do Google Drive que você usa com este app"*) → **Atualizar** → **Salvar**.
6. **Cliente OAuth:** **Clientes → Criar cliente**:
    - *Tipo de aplicativo:* **Aplicativo da Web**; *Nome:* qualquer um;
    - *Origens JavaScript autorizadas:* `https://SEU_USUARIO.github.io`
    - *URIs de redirecionamento autorizados:* `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/web/` — **exatamente** o endereço do app, com as mesmas maiúsculas e **com a barra no final** (o app usa como retorno o próprio endereço da página);
    - **Criar** e copie o **ID do cliente**.
7. **No código:** em `web/js/gdrive.js`, ponha o ID:
    ```js
    export const CLIENT_ID = "1234567890-abc...xyz.apps.googleusercontent.com";
    ```
    Depois, publique uma versão nova (seção 9).
8. **Teste:** no app → **Configurações → ☁️ Conectar ao Google Drive**. Enquanto o cadastro estiver em teste, o Google mostra *"O Google não verificou este app"*: é o seu próprio cadastro, clique em **Continuar**.

> O Google avisa que mudanças no cliente OAuth podem levar de alguns minutos a algumas horas para valer. Se o login der *"redirect_uri_mismatch"*, confira o endereço do passo 6 letra por letra.

### 4.2 Modo de teste × publicado

| | **Em teste** | **Publicado (em produção)** |
|---|---|---|
| Quem consegue conectar | Só os usuários de teste (passo 4) | Qualquer conta Google |
| Duração da autorização | **7 dias** — depois disso o app mostra *Entrar de novo* uma vez por semana | Não expira sozinha |
| Aviso "app não verificado" | Aparece no login | Some (desde que o Google não exija verificação) |

Para publicar: **Google Auth Platform → Público-alvo → Publicar app**. O botão só fica disponível depois de preencher o **Branding**:

- *Página inicial do aplicativo:* `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/web/`
- *Link da Política de Privacidade:* `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/web/privacidade.html`
- *Link dos Termos de Serviço:* pode ficar em branco
- *Domínios autorizados:* `SEU_USUARIO.github.io`
- *Logotipo:* deixe sem — com logotipo, o Google passa a exigir a verificação da marca.

Como o app pede só o escopo `drive.file`, que o Google classifica como **não sensível**, em geral não há análise de escopos. Se o Google pedir alguma verificação, siga as instruções da própria tela.

A política de privacidade (`web/privacidade.html`) já traz a declaração de **"Uso Limitado"** exigida pela *Google API Services User Data Policy*. Na sua cópia, troque os endereços e o contato.

### 4.3 O que a permissão `drive.file` implica

- O app **só enxerga os arquivos que ele mesmo criou** no Drive da pessoa. Por isso o `dados.db` precisa ser **criado pelo app** (botão *➕ Criar o dados.db no Google Drive*, que cria `Meu Drive/Fluxo de Caixa/dados.db`). Um arquivo copiado para o Drive de outro jeito não aparece na lista — e o app criaria outra pasta "Fluxo de Caixa" se a pessoa tivesse criado uma à mão.
- Pelos relatos de outros projetos, a "posse" do arquivo fica com o **cadastro** (o ID do cliente): **uma cópia do app com outro ID não enxerga o arquivo criado por outra**. Ao trocar de cópia, abra o `dados.db` na nova (Arquivo → Abrir dados.db) e crie o arquivo de novo.
- O programa do computador **não depende disso**: ele usa o arquivo pela pasta do *Google Drive para computador*, que enxerga tudo.

### 4.4 Como o login funciona

- **Fluxo de token no navegador** (*OAuth 2.0 implicit flow*, `response_type=token`), por **redirecionamento da página inteira** — funciona também no app instalado do iPhone, onde janelas *pop-up* falham.
- O token vale **1 hora** e não há *refresh token* num app só de navegador. Quando ele vence, o app vai ao Google com `prompt=none` e `login_hint` (a conta já usada) e volta sem pedir nada — ao abrir o app, ao voltar para ele e quando a internet volta, nunca com um formulário aberto. Uma trava de 2 minutos impede repetições em sequência.
- Se o Google responder que precisa de interação (*interaction_required*), o app mostra **Entrar de novo** uma vez, sem insistir.
- **Desconectar** só apaga o token deste aparelho; não revoga a autorização no Google (os outros aparelhos continuam funcionando). Para revogar: **[myaccount.google.com/permissions](https://myaccount.google.com/permissions)**.

---

## 5. Cadastro na Microsoft (OneDrive, opcional)

O código do OneDrive (`web/js/onedrive.js`) está pronto e foi testado contra um OneDrive simulado, mas **ainda não com o login real da Microsoft**. Enquanto `CLIENT_ID` estiver vazio, o botão do OneDrive não aparece. Com os dois IDs preenchidos, as Configurações mostram um botão para cada nuvem.

1. Desde 2024, uma conta Microsoft **pessoal** não consegue cadastrar apps sozinha: é preciso um diretório do Azure. O caminho mais simples é criar uma **conta gratuita do Azure** em **[portal.azure.com](https://portal.azure.com/)** (ela pede cartão só para verificação).
2. **Microsoft Entra ID → Registros de aplicativo → Novo registro**:
    - *Nome:* Fluxo de Caixa;
    - *Tipos de conta com suporte:* **Somente contas pessoais da Microsoft**;
    - *URI de redirecionamento:* plataforma **Aplicativo de página única (SPA)**, endereço `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/web/`.
3. Copie o **ID do aplicativo (cliente)** para `CLIENT_ID` em `web/js/onedrive.js` e publique uma versão nova (seção 9).

Diferenças em relação ao Google:

- Login com **código + PKCE** (sem segredo). A Microsoft limita a **24 horas** a renovação automática em apps de página única; depois disso pede para entrar de novo (normalmente sem digitar nada).
- Permissão **`Files.ReadWrite`**: o app navega pelas pastas do OneDrive e pode usar um `dados.db` que já esteja lá (inclusive o que o programa do computador usa pela pasta do OneDrive).
- **Risco:** há relatos de que o cadastro pode ser apagado quando o período gratuito do Azure termina; não há confirmação oficial.

---

## 6. O aviso "Site perigoso" e o Google Search Console

O **Google Safe Browsing** (a lista usada pelo Chrome, pelo Safari e pelo Firefox) às vezes marca endereços `github.io` como **"site enganoso"**, por engano. Páginas de golpe costumam ficar nesse tipo de endereço, e um app que leva ao login do Google pode ser confundido com elas. O navegador então mostra uma tela vermelha (*"Site perigoso"*) em vez do app.

**Para usar enquanto isso:** na tela vermelha, **Detalhes** (ou *Saiba mais*) → **acessar este site não seguro**.

**Para pedir a revisão (quem publica o app):**

1. **Denúncia de alerta incorreto** (rápida, sem login): **[safebrowsing.google.com/safebrowsing/report_error](https://safebrowsing.google.com/safebrowsing/report_error/?hl=pt-BR)**, informando o endereço do app.
2. **Google Search Console** (o caminho oficial):
    1. Em **[search.google.com/search-console](https://search.google.com/search-console)** → *Adicionar propriedade* → **Prefixo do URL** → `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/`.
    2. Método de verificação **Arquivo HTML**: baixe o arquivo (`google….html`) e coloque-o na **raiz do ramo publicado** (`prototipo-pwa`). Ele fica em `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/google….html`. Espere a publicação e clique em **Verificar**.
    3. **Segurança e ações manuais → Problemas de segurança**: aparece o problema (ex.: *Páginas enganosas*). Clique em **Solicitar revisão**, marque *"Todos os problemas foram corrigidos"*, explique e **Enviar solicitação**. A mensagem *"Análise solicitada"* aparece rapidamente; a página pode continuar mostrando o botão. Não envie de novo: o resultado chega por e-mail e pelo sininho do Search Console, em geral em alguns dias.

Texto que pode ser usado na explicação:

> App pessoal de controle financeiro, de código aberto (github.com/SEU_USUARIO/SEU_REPOSITORIO). Site estático, sem servidor. Não pede senhas nem dados de cartão; o único login é o OAuth oficial do Google (accounts.google.com, permissão drive.file), para gravar o arquivo do próprio usuário no Drive dele. Trata-se de um falso positivo.

**Solução definitiva**, se o problema voltar: um **domínio próprio** apontando para o GitHub Pages (*Settings → Pages → Custom domain*). Aí o app não depende da reputação compartilhada do `github.io`. Lembre de atualizar os endereços do cadastro no Google (seção 4) e da política de privacidade.

---

## 7. Como a sincronização funciona por dentro

### 7.1 O que fica guardado no aparelho

| Onde | Chave | Conteúdo |
|---|---|---|
| IndexedDB | `dados.db` | O banco atual deste aparelho |
| IndexedDB | `nuvem-base` | A **última versão em comum** com a nuvem (a "base" da junção) |
| IndexedDB | `nuvem-v0` | Temporário: a versão da nuvem antes de um envio em que outro aparelho gravou junto (Google Drive) |
| localStorage | `fluxo.nuvem` | Nuvem escolhida, arquivo (id, nome, caminho), versão conhecida (`versao`/`cTag`), se há alterações pendentes, hora da última conferência, se é preciso entrar de novo |
| localStorage | `fluxo.gdrive` / `fluxo.onedrive` | Token e conta de cada nuvem |

### 7.2 Uma rodada de sincronização

1. Lê os **metadados** do arquivo na nuvem (pequeno). Se a versão é a mesma já conhecida, não baixa nada.
2. Se mudou, **baixa** o arquivo e confere se é mesmo um banco do Fluxo de Caixa.
3. Se este aparelho **não tem alterações pendentes**, simplesmente adota a versão da nuvem. Se **tem**, faz a **junção de três vias** (seção 7.3) entre a base, o local e a nuvem.
4. Se ficou algo para enviar, **envia** o arquivo inteiro (acima de 5 MB no Google ou 4 MB no OneDrive, em partes).
5. Guarda o resultado como a nova **base**.

**Quando roda:** cerca de 1,5 s depois de cada alteração (alterações seguidas vão num envio só); ao abrir o app; ao voltar para ele (foco ou tela visível); a cada **15 s** com o app na tela; e, sem internet, a cada 30 s até a conexão voltar.

**Duas gravações ao mesmo tempo:**

- **OneDrive:** o envio leva o `If-Match` com a versão conhecida; se outro aparelho gravou antes, a Microsoft recusa (412) e o app refaz a junção.
- **Google Drive:** a API não tem `If-Match`. O app relê os metadados logo antes de enviar (se a versão mudou, refaz a junção) e, logo depois, consulta o **histórico de versões**: se a versão anterior à sua não é a que ele conhecia, outro aparelho gravou no meio. O app guarda a versão antiga em `nuvem-v0` e, na rodada seguinte, baixa aquela revisão e junta o que ela tinha.

### 7.3 Regras da junção (`juntar.js`)

O resultado é **a versão da nuvem com as alterações deste aparelho aplicadas por cima**:

- Os lançamentos são comparados **pelo `id`**: o SQLite nunca reaproveita um id (`AUTOINCREMENT`), e os dois lados saíram da mesma base.
- Lançamento **novo** de um lado → entra no resultado. **Excluído** de um lado → sai do resultado.
- O **mesmo campo** do **mesmo lançamento** alterado dos dois lados → **fica o deste aparelho** (e o app avisa).
- **Categorias, sub-categorias e transações** são comparadas pelo **nome** (sem diferenciar maiúsculas). Renomear de um lado aplica o nome novo também aos lançamentos, como faz o programa do computador.
- O registro "vazio" que o programa do computador cria (ano 1900) é ignorado.

---

## 8. O programa do computador e a nuvem

O programa do computador **não conversa com o Google**: quem leva e traz o arquivo é o **Google Drive para computador** (ou o OneDrive do Windows). O programa só precisa usar o `dados.db` da pasta sincronizada (ex.: `G:\Meu Drive\Fluxo de Caixa\dados.db`).

- **Percebe mudanças de fora:** a cada 2 s ele compara a data e o tamanho do arquivo (uma consulta ao sistema, sem abrir o banco — cerca de 2 milionésimos de segundo). As gravações do próprio programa não contam. Quando o arquivo muda por fora e **para de mudar** (duas conferências iguais), ele recarrega todas as abas e avisa na barra de status. Não recarrega por baixo de uma janela aberta.
- **Cópias de conflito:** a cada 30 s (e logo depois de uma recarga) procura, ao lado do `dados.db`, cópias criadas pela nuvem quando o arquivo mudou em dois lugares sem conexão:
    - Google Drive: `dados (1).db`, `dados (2).db`…;
    - nomes com "conflict"/"conflito" (`dados (Conflict …).db`, `dados [conflicted copy].db`…);
    - OneDrive: `dados-NOMEDOPC.db`.

  Se a cópia tem lançamentos que não estão no `dados.db`, o programa mostra quais são e traz os que a pessoa marcar. Depois, guarda a cópia na pasta `backups`.

---

## 9. Publicando uma versão nova do app

O service worker guarda os arquivos do app no cache. Para os aparelhos receberem uma alteração:

1. Em `web/sw.js`, mude **`VERSAO`** (ex.: `"fluxo-web-0.6.3"` → `"fluxo-web-0.6.4"`). Se criou um arquivo novo, inclua-o na lista **`ARQUIVOS`**.
2. Em `web/js/config.js`, mude **`VERSAO_APP`** (é o número que aparece em Configurações).
3. Grave no ramo publicado (`prototipo-pwa`). O GitHub Pages publica em 1 ou 2 minutos.

Ao abrir, o app instalado percebe a versão nova e mostra *"Nova versão do app disponível"*, com o botão **Atualizar**. Os dados não são afetados.

---

## 10. Rodando no próprio computador

Como é um site estático, basta servir a pasta `web/` com qualquer servidor local:

```bash
cd web
python -m http.server 8765
```

e abrir **http://localhost:8765/** no navegador. Tudo funciona, menos o login das nuvens: o cadastro no Google e na Microsoft só aceita os endereços registrados. Para testar a sincronização localmente, cadastre também `http://localhost:8765` (origem) e `http://localhost:8765/` (retorno) no cliente OAuth — o Google aceita `localhost` com `http`.

> Abrir o `index.html` direto do disco (`file://`) **não funciona**: os módulos JavaScript e o service worker exigem um endereço `http://` ou `https://`.

# Guia técnico — versão web e sincronização

Este guia é para quem quer **entender como a versão web funciona**, **publicar a sua própria cópia** dela ou **mexer no código**.

Para só **usar** o app, não é preciso nada disto: veja o manual do usuário (**[MANUAL.md](MANUAL.md)**), seções **12** (versão web), **13** (sincronização pelo Google Drive) e **14** (sincronização direta com o computador, pelo Tailscale).

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Onde está o código](#2-onde-está-o-código)
3. [Publicar a sua cópia no GitHub Pages](#3-publicar-a-sua-cópia-no-github-pages)
4. [Cadastro no Google (sincronização com o Google Drive)](#4-cadastro-no-google-sincronização-com-o-google-drive)
5. [Cadastro na Microsoft (OneDrive, opcional)](#5-cadastro-na-microsoft-onedrive-opcional)
6. [O aviso "Site perigoso" e o Google Search Console](#6-o-aviso-site-perigoso-e-o-google-search-console)
7. [Como a sincronização funciona por dentro](#7-como-a-sincronização-funciona-por-dentro)
8. [O programa do computador e a nuvem](#8-o-programa-do-computador-e-a-nuvem)
9. [Sincronização direta com o computador (Tailscale)](#9-sincronização-direta-com-o-computador-tailscale)
10. [Publicando uma versão nova do app](#10-publicando-uma-versão-nova-do-app)
11. [Rodando no próprio computador](#11-rodando-no-próprio-computador)

---

## 1. Visão geral

A versão web é um **PWA** (*Progressive Web App*): um site estático, sem servidor e sem etapa de compilação — só HTML, CSS e JavaScript (módulos ES). Ele pode ser instalado no celular ou no computador e funciona sem internet.

| Peça | Como é feita |
|---|---|
| **Banco de dados** | O mesmo arquivo SQLite do programa do computador (`dados.db`), aberto no navegador com o **[sql.js](https://github.com/sql-js/sql.js)** (SQLite compilado para WebAssembly). Mesmo esquema de tabelas: `registros`, `categorias`, `subcategorias`, `transacoes` |
| **Onde os dados ficam** | O arquivo inteiro é guardado no **IndexedDB** do navegador. Preferências (filtros, senha, estado da sincronização) ficam no `localStorage` |
| **Planilhas** | Importação e exportação de Excel/CSV com o **[SheetJS](https://sheetjs.com/)** |
| **Sem internet** | Um *service worker* (`sw.js`) guarda todos os arquivos do app no cache do navegador |
| **Sincronização** | O navegador conversa **direto** com o Google (login OAuth + Google Drive API v3), com a Microsoft (Microsoft Graph) ou com o **programa do computador**, pela rede do Tailscale (seção 9). Não há servidor intermediário nem senha/segredo guardado no código |

Arquivos da pasta `web/`:

| Arquivo | Função |
|---|---|
| `index.html`, `css/` | A tela (todas as abas e janelas) |
| `js/app.js` | Início: carrega o banco, a senha e as abas |
| `js/db.js` | O banco SQLite no navegador (abrir, gravar no IndexedDB, exportar) |
| `js/dados.js`, `pivot.js`, `dashboard.js`, `medias.js`, `categorias.js` | As abas (os cálculos seguem os do programa do computador) |
| `js/desfazer.js` | Desfazer da aba Dados: até 20 passos, botão ↶ Desfazer e Ctrl+Z. Antes de desfazer, confere se o lançamento ainda está como ficou (se mudou depois, pela sincronização, fica como está) |
| `js/arquivo.js`, `backup.js`, `config.js`, `senha.js` | Aba Arquivo, backup automático, Configurações e senha de acesso |
| `js/boasvindas.js` | Tela de boas-vindas (primeira vez num aparelho sem lançamentos e sem sincronização) |
| `js/nuvem.js` | Motor de sincronização e as telas dela (genérico, serve a todos os provedores) |
| `js/gdrive.js`, `js/onedrive.js` | Conversa com o Google Drive e com o OneDrive (login, listar, baixar, enviar) |
| `js/computador.js` | Conversa com o programa do computador, pelo Tailscale (pareamento, baixar, enviar) |
| `js/juntar.js` | Junção de três vias de dois `dados.db` (sem tela; dá para testar fora do navegador) |
| `js/cripto.js` | Base protegida com senha: o mesmo formato do programa do computador, com WebCrypto (seção 7.5). Sem tela; dá para usar no Node |
| `js/cofre.js` | A tela que pede a senha da base protegida (e a trava depois de 5 minutos fora da tela) |
| `js/protecao.js` | O quadro **Base protegida com senha** das Configurações: proteger, trocar a senha, nova chave de recuperação e tirar a proteção (janelas `#dlg-prot` e `#dlg-prot-chave`) |
| `js/nuvem-erros.js`, `ui.js`, `util.js`, `mostrar.js` | Erros da nuvem, avisos, utilidades, janela "Mostrar itens" |
| `vendor/` | sql.js e SheetJS (com as licenças) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Service worker, dados de instalação e ícones |
| `privacidade.html` | Política de privacidade (exigida pelo Google para publicar o cadastro) |

---

## 2. Onde está o código

Tudo fica no ramo **`main`**:

- **Programa do computador:** `tabela_dinamica.py`, na raiz.
- **Versão web:** pasta **`web/`** — **[github.com/psrs2000/Fluxo-de-Caixa/tree/main/web](https://github.com/psrs2000/Fluxo-de-Caixa/tree/main/web)**. O GitHub Pages publica o site a partir do `main`.
- **Endereço publicado:** **https://psrs2000.github.io/Fluxo-de-Caixa/web/**
- **Endereço curto:** **https://psrs2000.github.io/Fluxo-de-Caixa/** — o `index.html` da raiz do repositório só redireciona para `web/`. O endereço oficial continua sendo o de `web/`: é ele que fica no app instalado e no cadastro do login do Google.
- Na raiz do repositório (e também em `web/`) fica o arquivo de verificação do Google Search Console (`google….html`, seção 6). Não apague: o Google confere de tempos em tempos se ele continua lá.

---

## 3. Publicar a sua cópia no GitHub Pages

Qualquer pessoa pode publicar a sua própria cópia do app, de graça.

1. **Copie o repositório:** no GitHub, **Fork** (basta o ramo `main`).
2. **Ligue o GitHub Pages:** no seu repositório, **Settings → Pages → Build and deployment**:
    - *Source:* **Deploy from a branch**;
    - *Branch:* **`main`**, pasta **`/ (root)`** → **Save**.
3. Em 1 ou 2 minutos o app fica no ar em `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/web/` (o andamento aparece na aba **Actions**). **Maiúsculas e minúsculas importam** no caminho. O endereço curto `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/` também funciona: o `index.html` da raiz manda para `web/` sem precisar mudar nada.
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

### 4.1 Entendendo antes de fazer

Os passos do Console (seção 4.2) ficam fáceis quando se sabe **para que serve cada peça no momento do login**.

**A comparação: um prestador de serviço num condomínio.** O **Google** é um condomínio enorme. O **Google Drive de cada pessoa** é o apartamento dela. O **app** é um prestador de serviço que quer entrar no apartamento para mexer num único armário: o `dados.db` que ele mesmo montou. A portaria (`accounts.google.com`) não deixa entrar qualquer um. A empresa do prestador precisa estar registrada, com ficha, crachá e autorização do morador. O **Google Cloud Console** é a administração do condomínio, onde se faz esse registro.

| No condomínio | No Google Cloud Console |
|---|---|
| Registrar a empresa | **Projeto** (ex.: "Fluxo de Caixa") |
| Dizer que serviço ela presta | **Ativar a API** (Google Drive API) |
| Ficha da empresa: nome, contato | **Google Auth Platform → Branding** |
| Quem pode chamar o prestador | **Público-alvo** (em teste: só a lista de usuários de teste) |
| Em que ele pode mexer | **Acesso a dados → escopo** (`drive.file` = só os arquivos que o app criou) |
| Crachá, com o endereço da empresa | **Cliente OAuth** → o **ID do cliente** + o endereço de volta |
| Chave temporária entregue pela portaria | **Token** (vale 1 hora) |

> A antiga **"Tela de consentimento OAuth"**, citada em tutoriais mais velhos, hoje é a **Google Auth Platform**. As partes dela são Branding, Público-alvo, Acesso a dados e Clientes.

**O que acontece num login:**

1. A pessoa toca **☁️ Conectar ao Google Drive**.
2. O app leva o navegador até a portaria e mostra três coisas:
    - o **crachá**: o ID do cliente;
    - **para onde devolver a pessoa**: o endereço do app;
    - **o que quer**: o escopo `drive.file`.
3. A portaria confere:
    - esse crachá existe?
    - o endereço de volta é o que está registrado no crachá?
    - se o app está em teste, essa conta está na lista de usuários de teste?
4. A portaria mostra a **tela de consentimento**: o nome do app, que vem do Branding, e o que ele pede, que vem do escopo.
5. A pessoa aceita, e a portaria a devolve ao app com uma **chave de 1 hora**, o token.
6. Com a chave, o app chama o Google Drive. O Drive confere se a chave é válida e se o **serviço foi ativado** no projeto.

**Por que os passos estão nessa ordem.** Cada passo da seção 4.2 prepara um desses momentos:

| Passo (4.2) | O que você está fazendo | Se faltar ou errar… |
|---|---|---|
| 1. Projeto | Registrando a empresa. Tudo o que vem depois fica dentro dele | Nada existe. Confira sempre se o projeto certo está selecionado no topo da página |
| 2. Ativar a API | Ligando o serviço. Num projeto novo, tudo vem desligado | O login funciona, mas o Drive recusa (erro 403: a *Google Drive API* não foi usada no projeto ou está desativada) |
| 3. Tela de consentimento | Preenchendo a ficha (nome, e-mail de suporte) e escolhendo **Externo** (qualquer conta Google, não só as de uma empresa) | O Google não deixa criar o crachá sem a ficha |
| 4. Usuários de teste | Fazendo a lista de convidados enquanto o app está em teste | Conta fora da lista: *"Acesso bloqueado"* (erro 403: `access_denied`) |
| 5. Permissão (escopo) | Dizendo em que o app vai mexer: só no que ele criar | A tela de consentimento não mostra a permissão certa, e o Drive recusa o acesso |
| 6. Cliente OAuth | Fazendo o crachá, com o endereço para onde a portaria pode devolver a pessoa | `redirect_uri_mismatch`: o endereço não bate letra por letra, com a barra no final |
| 7. No código | Dando o crachá ao app (`CLIENT_ID`) | Sem o ID, o botão do Google Drive nem aparece |
| Depois: publicar (4.3) | Abrindo a portaria para qualquer conta | Em teste, só os convidados entram, aparece *"O Google não verificou este app"* e o *Entrar de novo* volta toda semana |

**E o Search Console?** Ele não faz parte do Cloud. É outro serviço do Google, uma espécie de cartório que prova que **você é o dono do site** (`SEU_USUARIO.github.io/...`). Serve para pedir a revisão do aviso "Site perigoso" (seção 6). É também a prova que o Google pode pedir quando o Branding aponta para páginas do seu site, como a página inicial e a política de privacidade.

**Mini-glossário:**

- **ID do cliente:** o crachá. É público e vai no código, sem problema.
- **Segredo do cliente** (*client secret*): uma senha da empresa. Este app **não usa**, porque o login acontece todo no navegador.
- **Escopo:** a lista de portas que o app pede para abrir.
- **Token:** a chave temporária. Quando vence, o app volta à portaria e retorna sem perguntar nada (seção 4.5).
- **Em teste × publicado:** portaria com lista de convidados × portaria aberta (seção 4.3).

> **Precisa mesmo?** O cadastro no Google só é necessário para sincronizar pelo **Google Drive**. Quem usa só a sincronização direta com o computador, pelo **Tailscale** (seção 9), não precisa de nada disso.

### 4.2 Passo a passo (uns 10 minutos)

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
    Depois, publique uma versão nova (seção 10).
8. **Teste:** no app → **Configurações → ☁️ Conectar ao Google Drive**. Enquanto o cadastro estiver em teste, o Google mostra *"O Google não verificou este app"*: é o seu próprio cadastro, clique em **Continuar**.

> O Google avisa que mudanças no cliente OAuth podem levar de alguns minutos a algumas horas para valer. Se o login der *"redirect_uri_mismatch"*, confira o endereço do passo 6 letra por letra.

### 4.3 Modo de teste × publicado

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

### 4.4 O que a permissão `drive.file` implica

- O app **só enxerga os arquivos que ele mesmo criou** no Drive da pessoa. Por isso o `dados.db` precisa ser **criado pelo app** (botão *➕ Criar o dados.db no Google Drive*, que cria `Meu Drive/Fluxo de Caixa/dados.db`). Um arquivo copiado para o Drive de outro jeito não aparece na lista — e o app criaria outra pasta "Fluxo de Caixa" se a pessoa tivesse criado uma à mão.
- Pelos relatos de outros projetos, a "posse" do arquivo fica com o **cadastro** (o ID do cliente): **uma cópia do app com outro ID não enxerga o arquivo criado por outra**. Ao trocar de cópia, abra o `dados.db` na nova (Arquivo → Abrir dados.db) e crie o arquivo de novo.
- O programa do computador **não depende disso**: ele usa o arquivo pela pasta do *Google Drive para computador*, que enxerga tudo.

### 4.5 Como o login funciona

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
3. Copie o **ID do aplicativo (cliente)** para `CLIENT_ID` em `web/js/onedrive.js` e publique uma versão nova (seção 10).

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
    2. Método de verificação **Arquivo HTML**: baixe o arquivo (`google….html`) e coloque-o na **raiz do ramo publicado** (`main`). Ele fica em `https://SEU_USUARIO.github.io/SEU_REPOSITORIO/google….html`. Espere a publicação e clique em **Verificar**.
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
| IndexedDB | `cripto-chave` | Só com a base protegida e **Lembrar neste aparelho**: `{id, chave}`, a chave dos dados como `CryptoKey` **não extraível** (seção 7.5) |
| IndexedDB | `cripto-anterior` | Temporário: depois de **Tirar a proteção**, a chave de antes (`{id, chave}`, não extraível), para ainda ler o `dados.db` protegido da nuvem até o envio (seção 7.5) |
| localStorage | `fluxo.nuvem` | Nuvem escolhida, arquivo (id, nome, caminho), versão conhecida (`versao`/`cTag`), se há alterações pendentes, hora da última conferência, se é preciso entrar de novo |
| localStorage | `fluxo.gdrive` / `fluxo.onedrive` | Token e conta de cada nuvem (nome e e-mail, lidos no login; o e-mail aparece no topo, em `#nv-quem`, enquanto a sincronização está ligada) |
| localStorage | `fluxo.nuvem.troca` | Temporário: a conexão anterior (o `fluxo.nuvem` de antes), durante a troca para uma nuvem cujo login sai do app |
| localStorage | `fluxo.computador` | Endereço do computador, código de pareamento e nome do computador (`fluxo.computador.endereco` guarda o último endereço, para preencher a janela depois de desconectar) |
| localStorage | `fluxo.nuvem.inicio` | Temporário: o login começou na tela de boas-vindas (seção 7.4) |
| localStorage | `fluxo.cripto.aEnviar` | Temporário: a proteção foi ligada, trocada ou tirada neste aparelho e ainda não foi para a nuvem (uma marca de hora; seção 7.5) |
| localStorage | `fluxo.boasVindas` | `{"semConta": true}` depois de **Começar sem conta**: a tela de boas-vindas não aparece mais neste aparelho |

Com a base protegida com senha, `dados.db`, `nuvem-base` e `nuvem-v0` ficam guardados **embaralhados** (no mesmo formato do arquivo).

### 7.2 Uma rodada de sincronização

1. Lê os **metadados** do arquivo na nuvem (pequeno). Se a versão é a mesma já conhecida, não baixa nada.
2. Se mudou, **baixa** o arquivo e confere se é mesmo um banco do Fluxo de Caixa.
3. Se este aparelho **não tem alterações pendentes**, simplesmente adota a versão da nuvem. Se **tem**, faz a **junção de três vias** (seção 7.3) entre a base, o local e a nuvem.
4. Se ficou algo para enviar, **envia** o arquivo inteiro (acima de 5 MB no Google ou 4 MB no OneDrive, em partes).
5. Guarda o resultado como a nova **base**.

**Quando roda:** cerca de 1,5 s depois de cada alteração (alterações seguidas vão num envio só); ao abrir o app; ao voltar para ele (foco ou tela visível); a cada **15 s** com o app na tela; e, sem internet, a cada 30 s até a conexão voltar.

**Duas gravações ao mesmo tempo:**

- **OneDrive** e **computador:** o envio leva o `If-Match` com a versão conhecida; se outro aparelho (ou o próprio programa do computador) gravou antes, o envio é recusado (412) e o app refaz a junção.
- **Google Drive:** a API não tem `If-Match`. O app relê os metadados logo antes de enviar (se a versão mudou, refaz a junção) e, logo depois, consulta o **histórico de versões**: se a versão anterior à sua não é a que ele conhecia, outro aparelho gravou no meio. O app guarda a versão antiga em `nuvem-v0` e, na rodada seguinte, baixa aquela revisão e junta o que ela tinha.

### 7.3 Regras da junção (`juntar.js`)

O resultado é **a versão da nuvem com as alterações deste aparelho aplicadas por cima**:

- Os lançamentos são comparados **pelo `id`**: o SQLite nunca reaproveita um id (`AUTOINCREMENT`), e os dois lados saíram da mesma base.
- Lançamento **novo** de um lado → entra no resultado. **Excluído** de um lado → sai do resultado.
- O **mesmo campo** do **mesmo lançamento** alterado dos dois lados → **fica o deste aparelho** (e o app avisa).
- **Categorias, sub-categorias e transações** são comparadas pelo **nome** (sem diferenciar maiúsculas). Renomear de um lado aplica o nome novo também aos lançamentos, como faz o programa do computador.
- O registro "vazio" que o programa do computador cria (ano 1900) é ignorado.

### 7.4 A tela de boas-vindas (`js/boasvindas.js`)

Aparece ao abrir o app (depois da senha, se houver) quando o aparelho **não tem lançamentos**, **não tem sincronização ligada** e a pessoa não escolheu **Começar sem conta** — ou quando um login começado nela foi cancelado ou deu erro. As opções vêm de `provedoresParaInicio()` (só as **nuvens** configuradas — o computador/Tailscale fica de fora de propósito, nas Configurações, para não confundir quem não o conhece; a primeira é o botão principal), mais **Abrir um arquivo dados.db** e **Começar sem conta**.

**Continuar com Google** (`conectarDoInicio` em `js/nuvem.js`) grava `fluxo.nuvem.inicio` e faz o mesmo "conectar" das Configurações. Na volta do login, `comecarNuvem` lê e apaga essa marca: fica na aba **Dados** (e não em Configurações) e abre o seletor com `sozinho: true` — havendo **um** `dados.db` criado pelo app, ele é usado sem esperar o toque; vários, a lista; nenhum, o botão de criar. Se a conta já estava conectada sem arquivo (a pessoa fechou o seletor), o botão abre o seletor direto, sem novo login. A tela fecha quando surgem lançamentos (`db.aoMudar`) ou a sincronização liga (evento `nuvem-ligada`, disparado por `usarArquivo` e `criarArquivo`).

### 7.5 A base protegida com senha (`js/cripto.js`)

A proteção é ligada no programa do computador ou na própria web (`js/protecao.js`, menos com a sincronização pelo Tailscale), **no mesmo formato**:

```
FLUXOCX1 | tamanho do cabeçalho (4 bytes, big-endian) | cabeçalho (JSON) | iv (12 bytes) | SQLite cifrado
```

- **Dados:** AES-256-GCM com a **chave dos dados** (32 bytes aleatórios). O AAD é tudo o que vem antes do iv (a marca, o tamanho e o cabeçalho): mexer no cabeçalho também invalida o arquivo. Cada gravação usa um iv novo.
- **Cabeçalho:** `{"formato":1,"id":…,"chaves":[…]}`. A chave dos dados vai cifrada duas vezes: uma pela **senha** e outra pela **chave de recuperação** (`tipo`: `senha` / `recuperacao`), cada uma com PBKDF2-SHA256 (600.000 iterações, sal de 16 bytes) e AES-GCM (AAD `FLUXOCX1-chave`). A senha é normalizada em NFC; a chave de recuperação, em maiúsculas, só letras e números. Trocar a senha muda só o cabeçalho; o `id` muda só quando a proteção é ligada de novo.
- **No navegador:** a chave dos dados é importada como `CryptoKey` **não extraível** (`crypto.subtle`), e só ela fica na memória. Com **Lembrar neste aparelho**, essa `CryptoKey` é guardada no IndexedDB (`cripto-chave`): o navegador a usa, mas nem o próprio app consegue ler o valor.
- **Onde entra:** `db.js` grava no IndexedDB com `cripto.selar()` e, ao iniciar, abre com `cripto.abrir()` (chave em uso → chave lembrada → pede a senha pelo `cofre.js`). `exportarArquivo()` dá o arquivo para a aba Arquivo e o backup automático. Em `nuvem.js`, `baixarAberto` abre o que vem da nuvem e `enviarSelado`/`criar` mandam embaralhado com o **cabeçalho do arquivo mais recente**; o motor de sincronização e a junção (`juntar.js`) só veem a base aberta.
- **A proteção segue o arquivo:** se o `dados.db` da sincronização chega protegido, o aparelho passa a guardar e enviar protegido; se chega comum (proteção tirada em outro aparelho), volta a guardar comum; se chega com outro `id` (protegido de novo, com outra senha), pede a senha. Com o cabeçalho novo (senha trocada), a cópia do aparelho é regravada com ele.
- **Ligar, trocar e tirar na web:** `cripto.ligar` sorteia a chave dos dados e um `id` novo; `trocarSenha` e `trocarRecuperacao` refazem só o cabeçalho (o `id` fica); `tirar` confere a senha e volta ao SQLite comum. As três chamam `marcarAEnviar`, que grava `fluxo.cripto.aEnviar`. **Enquanto essa marca existe, vale a proteção deste aparelho**, e não a do arquivo: `baixarAberto` abre o que vem da nuvem com a chave em uso, a lembrada ou, depois de tirar, a `cripto-anterior`, e o envio seguinte manda o arquivo do jeito deste aparelho (juntando o que os outros gravaram). Depois de `gravarBase`, `mudancaEnviada(marca)` apaga a marca, se ela não mudou no meio, e a `cripto-anterior`. Ao escolher um arquivo (`usarArquivo`), o de lá vence se é protegido; se é comum, fica a proteção deste aparelho, menos com o computador (Tailscale), onde o app pergunta antes de tirar a deste aparelho.
- **O programa do computador (1.09) acompanha** a proteção mudada por fora (o `dados.db` numa pasta do Google Drive): `_vigiar_arquivo` vê o arquivo mudar; se ficou protegido, `conectar()` recusa com `ErroBaseProtegidaDeFora` (sem gravar nada) e `_pedir_senha_de_fora` mostra a janela da senha (`DialogoAbrirBase`, com `descartar_atual=True`). Com a senha, `adotar_protecao` embaralha o `pluggy.json` e as cópias da pasta **backups**; sem ela, o programa fecha. Senha trocada (mesmo `id`) e proteção tirada já eram seguidas por `recarregar_de_fora`.
- **Sem a senha:** se a pessoa cancela, a situação vira `senha` (**Falta a senha**) e as conferências automáticas não pedem de novo; o botão **Digitar a senha** (ou **Sincronizar agora**) pede.
- **No programa do computador** (`_BaseProtegida` em `tabela_dinamica.py`): a base fica numa única conexão SQLite **em memória** (`deserialize`, Python 3.11+); cada `commit` regrava o arquivo inteiro, embaralhado, de forma atômica (arquivo temporário + `os.replace`). O servidor do Tailscale devolve e recebe o arquivo embaralhado e recusa um arquivo sem a proteção (versão web antiga) ou com outra chave. A biblioteca é a `cryptography`.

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

## 9. Sincronização direta com o computador (Tailscale)

Nesta opção não há nuvem: o **programa do computador faz o papel da nuvem**, e a versão web conversa com ele pela rede particular do **[Tailscale](https://tailscale.com/)**. Como usar: manual, seção 14.

```
celular (app web, https://psrs2000.github.io/...)
   │  HTTPS, só dentro da rede Tailscale da pessoa
   ▼
https://<computador>.<rede>.ts.net      ← "tailscale serve --bg 8765"
   │  http://127.0.0.1:8765
   ▼
tabela_dinamica.py (servidor embutido, só escuta em 127.0.0.1)
```

**Por que o Tailscale:** o app é publicado em HTTPS, e o Safari do iPhone não deixa uma página HTTPS falar com um endereço `http://` da rede local (o Chrome pede uma permissão a mais, de *acesso à rede local*). O `tailscale serve` resolve tudo de uma vez: dá ao computador um endereço `https://…ts.net` com certificado válido (Let's Encrypt), que só os aparelhos da conta Tailscale alcançam, e funciona fora de casa sem abrir portas no roteador. Na primeira vez, o HTTPS precisa ser ligado na conta (o próprio `tailscale serve` mostra o link).

### 9.1 No programa (`tabela_dinamica.py`)

As classes `_ServidorCelular` (servidor), `_AtendeCelular` (pedidos) e `_Tailscale` (linha de comando do Tailscale), e o quadro **Celular** em `AbaConfiguracoes`.

| Pedido | Resposta |
|---|---|
| `GET /` | Página simples dizendo que o celular chegou ao computador (sem dados e sem código; serve de teste) |
| `GET /ping` | `{ ok, app: "fluxo-de-caixa", api: 1, computador }` — usado no pareamento |
| `GET /meta` | `{ id, nome, versao, cTag, tamanho, modificado, caminho, computador }` |
| `GET /dados.db` | O arquivo, com os cabeçalhos `ETag`, `X-Versao` e `X-Banco` |
| `PUT /dados.db` | Grava, com `If-Match: "<versao>"` e `X-Banco: <id>`. Respostas: `200` (meta nova), `412` (o arquivo mudou: meta atual), `404` (o programa usa outro arquivo), `400` (não é um `dados.db` válido), `428` (sem `If-Match`) |

- **Código de pareamento:** todo pedido (menos `/`) leva `Authorization: Bearer <código>`. São 8 caracteres de um alfabeto sem 0/O/1/I (mostrados como `ABCD-EFGH`; traço, espaços e minúsculas são ignorados), guardados no `config.json` (`celular_codigo`). 20 erros em 10 minutos → `429` por alguns minutos.
- **Versão e identidade:** `versao` = os primeiros 32 dígitos do SHA-256 do arquivo, lido com o banco travado para leitura (nenhuma gravação no meio). `id` = hash do caminho do arquivo: se o programa trocar de `dados.db`, o app percebe.
- **Gravação:** o arquivo recebido passa por `PRAGMA quick_check` e precisa ter as 4 tabelas. Depois é copiado para o `dados.db` com a API de backup do SQLite (com diário: se faltar luz no meio, o arquivo antigo volta). Antes, uma cópia em `backups/antes_do_celular_*.db` — uma por dia e sempre que o número de lançamentos cairia mais de 20% (no mínimo 10); ficam 5.
- **Um de cada vez:** o servidor atende num fio separado, mas tudo o que lê ou grava o banco é executado no **fio da tela** (por um sinal Qt), como o resto do programa — nunca no meio de uma gravação da própria tela. Depois de gravar, a tela recarrega.
- **CORS:** responde à origem que pediu (`Access-Control-Allow-Origin` = `Origin`), com `Allow-Headers: authorization, content-type, if-match, x-banco`, `Expose-Headers: ETag, X-Versao, X-Banco` e `Access-Control-Allow-Private-Network: true`. Cópias do app publicadas em outros endereços funcionam sem mudar nada.
- **Tailscale:** ao ligar a opção, o programa roda `tailscale status --json` (estado e nome DNS do computador) e `tailscale serve --bg 8765`, sem abrir janela. Se o HTTPS não está ligado na conta, o Tailscale mostra um link `login.tailscale.com/f/serve?…` e espera; o programa mostra o link na tela. Ao desmarcar a opção: `tailscale serve --https=443 off`. A configuração do `serve` fica guardada no próprio Tailscale; com o programa fechado, o endereço responde `502`.
- **Porta:** 8765, só em `127.0.0.1`. No Windows o servidor não usa `SO_REUSEADDR`: com o programa aberto duas vezes, o segundo avisa que a porta está em uso.

### 9.2 No app (`js/computador.js`)

O computador é mais um provedor do motor de sincronização (seção 7), com algumas diferenças, marcadas por campos do próprio provedor:

- `semRedirecionar`: "conectar" não sai do app para um login; abre a janela de **endereço + código**, que confere tudo com `/ping` antes de guardar.
- `umArquivo`: a lista de arquivos tem um só (o que o programa usa), e ele é aberto sem esperar o toque. `podeCriar = false`.
- `textos`: os textos que mudam (o computador não é "internet": *Aguardando o computador*, *Código novo*, *Digitar o código*…).
- `rotulo`: o nome no botão de troca (*Trocar para o computador (Tailscale)*).

**Trocar de caminho sem desconectar** (`trocar` em `js/nuvem.js`): com a sincronização ligada, o quadro mostra um botão **Trocar para o …** para cada outro provedor configurado. A conexão atual só é largada quando a nova dá certo:

- para o computador (`semRedirecionar`): a janela de pareamento abre **antes**; se for cancelada, nada muda. Se der certo, o app sai do provedor anterior e abre o seletor (como num "conectar" novo);
- para uma nuvem (login fora do app): o `fluxo.nuvem` atual vai para `fluxo.nuvem.troca` e o app vai ao login. Na volta (`concluirTroca`, no início de `comecarNuvem`), se a nuvem nova está conectada, larga a anterior; se o login foi cancelado, deu erro ou a pessoa fechou a página e abriu o app de novo, o `fluxo.nuvem` anterior volta (a base `nuvem-base` não foi apagada, então a sincronização continua de onde estava).

Erros: `412` → junta de novo; `401` → **Código novo**; falha de rede, `502` ou `504` → **Sem conexão** (tenta de novo em 30 s); `503` → ocupado; `id` diferente → **Usar o dados.db do computador**. O `baixar` atualiza a versão com o `X-Versao` do que veio, porque o arquivo pode ter mudado entre o `/meta` e o download.

**Testar sem Tailscale:** marque a opção no programa (sem o Tailscale, a Situação reclama, mas o servidor sobe mesmo assim), rode a versão web localmente (seção 11) e conecte com o endereço `http://127.0.0.1:8765` e o código.

---

## 10. Publicando uma versão nova do app

O service worker guarda os arquivos do app no cache. Para os aparelhos receberem uma alteração:

1. Em `web/sw.js`, mude **`VERSAO`** (ex.: `"fluxo-web-0.8.2"` → `"fluxo-web-0.8.3"`). Se criou um arquivo novo, inclua-o na lista **`ARQUIVOS`**.
2. Em `web/js/config.js`, mude **`VERSAO_APP`** (é o número que aparece em Configurações).
3. Grave no ramo publicado (`main`). O GitHub Pages publica em 1 ou 2 minutos.

**Planilha modelo:** o botão *Baixar planilha modelo* (aba Arquivo) entrega o arquivo pronto `web/modelo_importacao.xlsx`, que é gerado pela função `gerar_modelo_importacao` do programa do computador. Se mudar essa função (colunas, instruções, exemplos), gere o arquivo de novo, na pasta do repositório:

```bash
python -c "import tabela_dinamica as t; t.gerar_modelo_importacao('web/modelo_importacao.xlsx')"
```

Ao abrir, o app instalado percebe a versão nova e mostra *"Nova versão do app disponível"*, com o botão **Atualizar**. Os dados não são afetados.

---

## 11. Rodando no próprio computador

Como é um site estático, basta servir a pasta `web/` com qualquer servidor local:

```bash
cd web
python -m http.server 8080
```

e abrir **http://localhost:8080/** no navegador (a porta 8765 fica para o programa do computador, que a usa para atender o celular). Tudo funciona, menos o login das nuvens: o cadastro no Google e na Microsoft só aceita os endereços registrados. Para testar a sincronização com o Google Drive localmente, cadastre também `http://localhost:8080` (origem) e `http://localhost:8080/` (retorno) no cliente OAuth — o Google aceita `localhost` com `http`. A sincronização com o computador funciona localmente sem cadastro nenhum (seção 9.2).

> Abrir o `index.html` direto do disco (`file://`) **não funciona**: os módulos JavaScript e o service worker exigem um endereço `http://` ou `https://`.

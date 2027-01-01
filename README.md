# 💰 Fluxo de Caixa

**Controle financeiro pessoal e de pequenos negócios — com o poder de uma Tabela Dinâmica do Excel, sem escrever uma única fórmula.**

[![Abrir a versão web](https://img.shields.io/badge/Abrir_a_versão_web-no_celular_ou_no_navegador-1565C0?style=for-the-badge)](https://psrs2000.github.io/Fluxo-de-Caixa/web/)

📱 **Para usar agora, sem instalar nada:** **[psrs2000.github.io/Fluxo-de-Caixa](https://psrs2000.github.io/Fluxo-de-Caixa/)** — abre direto a versão web, no celular ou em qualquer navegador.

![Licença MIT](https://img.shields.io/badge/licença-MIT-green) ![Python](https://img.shields.io/badge/Python-3.11%2B-blue) ![Plataforma](https://img.shields.io/badge/Windows-desktop-lightgrey) ![Sem servidor](https://img.shields.io/badge/dados-sem%20servidor-success)

![Tela principal do programa](manual_assets/01_aba_dados.png)

## O que é

Você registra suas **entradas e saídas de dinheiro** e o programa cruza esses dados de todas as formas possíveis — por categoria, por mês, por ano, por tipo de transação — **automaticamente**.

Foi feito pensando em quem **não tem intimidade com planilhas**: tudo se faz escolhendo opções em menus, sem fórmulas, sem configuração complicada.

## Para que serve

- *Quanto gastei em Alimentação no mês passado?*
- *Qual foi minha maior despesa do ano?*
- *Em média, quanto sobra por mês?*
- *Se eu aumentar o faturamento em 10%, como fica meu saldo?*

## Principais recursos

| | |
|---|---|
| 📊 **Tabela Dinâmica** | Cruze qualquer dimensão (categoria × mês, transação × ano…), com totais, percentuais e exportação |
| 📈 **Dashboard** | Visão rápida do mês: entradas, saídas, saldo e os maiores gastos |
| 🧮 **Médias** | Quanto você gasta/recebe por mês em média — com simulador de metas |
| 📥 **Importação** | Traga lançamentos de planilhas Excel ou CSV de uma vez |
| 🛟 **À prova de erros** | Confirmações, desfazer (Ctrl+Z), aviso de data suspeita e backup automático |
| 📱 **Também no celular** | Versão web para Android, iPhone e qualquer navegador — os mesmos cálculos, com o mesmo arquivo `dados.db` |
| ☁️ **Sincronização** | Opcional: o mesmo `dados.db` no computador, no celular e no navegador — guardado no **seu** Google Drive, ou direto com o programa do computador, pelo **Tailscale** (sem nuvem). O que muda num aparelho aparece nos outros |
| 🔐 **Base com senha** | Opcional: o `dados.db` gravado embaralhado (AES-256). Sem a senha ou a chave de recuperação, o arquivo não serve para nada — nem numa pasta da nuvem, nem num backup. O celular abre com a mesma senha |
| 🔒 **Privado** | Seus dados ficam no seu aparelho (arquivo SQLite) e, se você ligar a sincronização, no seu Google Drive ou no seu computador. Não existe servidor do Fluxo de Caixa |

## Como usar

### Opção 1 — Executável pronto (recomendado)

Baixe o programa na página de **[Releases](../../releases)** e execute. Não precisa instalar Python nem nada.

### Opção 2 — Rodando pelo código

```bash
pip install -r requirements.txt
python tabela_dinamica.py
```

### Opção 3 — No celular ou no navegador (versão web)

Abra **https://psrs2000.github.io/Fluxo-de-Caixa/web/** — funciona no celular (Android e iPhone) e em qualquer navegador, e pode ser instalado como app. Veja a seção 12 do manual; para usar os mesmos dados no computador e no celular, a seção 13 (sincronização pelo Google Drive) ou a seção 14 (direto com o computador, pelo Tailscale).

## Documentação

O **manual completo do usuário** está logo abaixo neste README — e também em PDF: **[Manual_Tabela_Dinamica.pdf](Manual_Tabela_Dinamica.pdf)**.

Para quem quer publicar a sua própria cópia da versão web, fazer o cadastro no Google (sincronização com o Google Drive) ou entender como tudo funciona por dentro: **[Guia técnico da versão web](GUIA_TECNICO_WEB.md)**. O código da versão web fica na pasta **[web/](web)**.

## Licença

Distribuído sob a licença **[MIT](LICENSE)** — use, modifique e distribua à vontade.

---


## Sumário

1. [O que é este programa e para quem ele serve](#1-o-que-é-este-programa-e-para-quem-ele-serve)
2. [Visão geral da tela principal](#2-visão-geral-da-tela-principal)
3. [Aba "Dados" — lançando suas receitas e despesas](#3-aba-dados--lançando-suas-receitas-e-despesas)
4. [Aba "Importar" — trazendo dados de uma planilha ou do banco](#4-aba-importar--trazendo-dados-de-uma-planilha-ou-do-banco)
5. [Aba "Categorias" — cadastrando Categoria, Sub-Categoria e Transação](#5-aba-categorias--cadastrando-categoria-sub-categoria-e-transação)
6. [Aba "Tabela Dinâmica" — o coração do programa](#6-aba-tabela-dinâmica--o-coração-do-programa)
7. [Aba "Dashboard" — o resumo visual das suas finanças](#7-aba-dashboard--o-resumo-visual-das-suas-finanças)
8. [Aba "Médias" — quanto por mês, em média](#8-aba-médias--quanto-por-mês-em-média)
9. [Aba "Configurações" — senha, banco de dados e backup](#9-aba-configurações--senha-banco-de-dados-e-backup)
10. [Exportando para Excel e CSV](#10-exportando-para-excel-e-csv)
11. [Onde ficam seus dados e como fazer backup](#11-onde-ficam-seus-dados-e-como-fazer-backup)
12. [Versão web — no celular e no navegador](#12-versão-web--no-celular-e-no-navegador)
13. [Sincronização pelo Google Drive — computador, celular e navegador](#13-sincronização-pelo-google-drive--computador-celular-e-navegador)
14. [Sincronização direta com o computador, pelo Tailscale](#14-sincronização-direta-com-o-computador-pelo-tailscale)
15. [Perguntas frequentes e dicas](#15-perguntas-frequentes-e-dicas)
16. [Glossário rápido](#16-glossário-rápido)

---

## 1. O que é este programa e para quem ele serve

O **Fluxo de Caixa** é um programa de controle financeiro pessoal (ou de pequenos negócios) que funciona como um "Excel especializado": você lança suas entradas e saídas de dinheiro, e o programa cruza esses dados de todas as formas possíveis — por categoria, por mês, por ano, por tipo de transação — automaticamente, sem você precisar escrever nenhuma fórmula.

Se você já usou uma **Tabela Dinâmica** (Pivot Table) no Excel, vai se sentir em casa. Se nunca usou, não se preocupe: este manual explica tudo do zero, com exemplos práticos.

> 📱 **Também no celular:** além do programa para o computador, existe uma **versão web**, que funciona no celular (Android e iPhone) e em qualquer navegador, com as mesmas abas e os mesmos cálculos. Veja a **seção 12**.

### O que você consegue responder com o programa

- Quanto gastei em Alimentação no mês passado?
- Qual foi minha categoria de despesa mais cara em 2026?
- Minhas entradas estão maiores que minhas saídas este mês?
- Quais foram meus 5 maiores gastos do ano?
- Como minhas despesas de "Cartão de Crédito" evoluíram mês a mês?

Tudo isso sem precisar montar fórmulas — só escolher o que você quer ver em alguns menus.

### A estrutura dos seus dados

Cada lançamento (cada linha que você registra) tem estes campos:

| Campo | O que significa | Exemplo |
|---|---|---|
| **Data** | Data (e opcionalmente hora) do lançamento | `15/06/2026 10:30:00` |
| **Categoria** | O grupo principal do gasto/receita | `Alimentação`, `Moradia`, `Renda` |
| **Sub-Categoria** | Um detalhamento da categoria | `Supermercado`, `Aluguel`, `Salário` |
| **Transação** | Como o dinheiro entrou/saiu | `Cartão de Crédito`, `Débito`, `Transferência` |
| **Descrição** | Um texto livre para você lembrar do que se tratou | `Compras do mês`, `Conta de luz - junho` |
| **Valor** | O valor em reais. **Negativo = saída, Positivo = entrada** | `-350,90` ou `3500,00` |

> **Regra de ouro:** despesas (dinheiro saindo) sempre entram com **valor negativo**; receitas (dinheiro entrando) sempre com **valor positivo**. É essa regra que faz todo o resto do programa (cores, somas, Dashboard) funcionar corretamente.

---

## 2. Visão geral da tela principal

O programa é organizado em **7 abas**, no topo da janela:

| Aba | Para que serve |
|---|---|
| **Dados** | Cadastrar, editar, excluir e pesquisar seus lançamentos, um por um |
| **Importar** | Trazer uma grande quantidade de lançamentos de uma vez, a partir de uma planilha Excel/CSV — ou direto do banco, pelo Open Finance |
| **Categorias** | Cadastrar as Categorias, Sub-Categorias e Transações que aparecem como sugestão na aba Dados |
| **Tabela Dinâmica** | Cruzar e analisar os dados em qualquer combinação (a parte mais poderosa) |
| **Dashboard** | Um painel visual de resumo, com cartões e mini-tabelas, para uma visão rápida |
| **Médias** | Valor médio por mês (ou ano) de Categoria, Sub-Categoria, Transação e do Saldo |
| **Configurações** | Senha de acesso ao programa, troca do banco de dados e backup |

Você pode alternar entre elas a qualquer momento — os dados são os mesmos, vistos de formas diferentes.

---

## 3. Aba "Dados" — lançando suas receitas e despesas

Esta é a aba onde a "matéria-prima" do programa é alimentada: cada lançamento financeiro individual.

![Aba Dados](manual_assets/01_aba_dados.png)

A aba é dividida em três partes, de cima para baixo:

### 3.1 Formulário de registro (topo)

É aqui que você cadastra um novo lançamento ou edita um já existente.

![Formulário preenchido com um exemplo](manual_assets/02_aba_dados_formulario.png)

**Campos do formulário:**

- **Data** — digite no formato `dd/mm/aaaa` (ex: `15/06/2026`) ou, se quiser registrar também o horário, `dd/mm/aaaa hh:mm:ss` (ex: `15/06/2026 10:30:00`). É o único campo obrigatório. Ao lado do campo há a caixa **"Hoje"**: quando marcada (padrão), o programa **preenche a data de hoje automaticamente e trava o campo**, evitando erros de digitação — ideal para lançar o dia a dia. Para registrar algo de **outra data**, basta **desmarcar** a caixa e digitar a data desejada. Se você digitar uma data muito distante de hoje (por exemplo, com o ano trocado), o programa avisa e pede confirmação antes de salvar (veja a seção 9.4).
- **Categoria / Sub-Categoria / Transação** — listas com os nomes cadastrados na aba **Categorias** (seção 5), para você manter um padrão (evitando, por exemplo, "Alimentacao" numa linha e "Alimentação" em outra).
    - A lista de **Sub-Categoria** mostra só as da Categoria escolhida; ao trocar a Categoria, ela passa a mostrar as da nova.
    - Com a lista fechada, **digite as primeiras letras** do nome para ir direto a ele (por exemplo, `pad` vai para *Padaria*).
    - Um lançamento antigo cuja categoria ou sub-categoria não está mais no cadastro aparece **como está**, e o **Atualizar** não troca o que você não mexeu.
- **Descrição** — texto livre, opcional, para você lembrar do que se tratou aquele lançamento.
- **Valor** — o valor em reais. Lembre-se: **negativo para saídas, positivo para entradas**. Aceita tanto `350,90` quanto `350.90`.

**Os botões do formulário:**

| Botão | O que faz |
|---|---|
| **Salvar** | Grava o lançamento novo no banco de dados (ou atualiza, se você estiver editando um existente — nesse caso o botão muda o texto para "Atualizar"). Ao **atualizar** um registro, o programa **pede confirmação** antes de aplicar a mudança, para evitar alterações acidentais |
| **Limpar** | Limpa o formulário. Ao limpar, o programa já **pré-preenche Data, Categoria, Sub-Categoria e Transação com os mesmos valores do último lançamento salvo**, deixando só Descrição e Valor em branco — isso agiliza muito quando você está lançando vários gastos parecidos em sequência (ex: vários itens de supermercado no mesmo dia) |
| **Excluir Selecionado** | Exclui o(s) registro(s) atualmente selecionados na tabela abaixo (pede confirmação) |
| **Duplicar Selecionado** | Copia **todos** os campos (inclusive Descrição e Valor) do registro selecionado na tabela para o formulário, como se fosse um novo lançamento. Útil quando você tem um gasto idêntico a um já cadastrado (ex: o mesmo aluguel todo mês) — você só ajusta a data e salva |
| **Aplicar a Selecionados** | Aparece quando você seleciona **mais de um** registro na tabela. Permite alterar um ou mais campos (ex: trocar a Categoria de vários lançamentos de uma vez) em lote |
| **↶ Desfazer** | Desfaz a **última operação** feita na aba Dados — seja uma inclusão, uma edição, uma exclusão ou uma edição em lote. Fica disponível logo após a operação (o atalho de teclado **Ctrl+Z** faz o mesmo). É a sua rede de segurança: excluiu ou editou algo sem querer? Um clique e volta ao que era |

> 💡 **Desfazer (Ctrl+Z):** o programa guarda **a última** operação. Se você fizer uma exclusão e depois uma edição, o "Desfazer" reverte a edição (a mais recente). Para exclusões que esvaziaram vários registros, o Desfazer traz todos de volta com os mesmos dados.

> **Como editar um lançamento já existente?** Basta clicar nele na tabela abaixo — o formulário é preenchido automaticamente com os dados daquele registro e o botão muda para "Atualizar". Faça as alterações e clique em "Atualizar".

### 3.2 Filtros / Pesquisa

Logo abaixo do formulário, uma barra permite filtrar a lista de lançamentos exibida na tabela:

- **Data** — filtra por texto contido na data (ex: digitar `06/2026` mostra tudo de junho de 2026)
- **Categoria / Sub-Categoria / Transação / Descrição** — filtros de texto livre (não precisa ser exato, basta conter o texto digitado)
- **Ano** e **Mês** — combos para filtrar por período
- **✕ Limpar** — remove todos os filtros de uma vez

Os filtros funcionam **em conjunto** (E lógico): se você preencher Categoria = "Alimentação" e Ano = "2026", só aparecem lançamentos que atendem às duas condições.

### 3.3 Tabela de lançamentos

Mostra todos os lançamentos que passam pelo filtro atual. Você pode:

- **Clicar em uma coluna do cabeçalho** para ordenar por ela (clique novamente para inverter a ordem)
- **Arrastar a borda de uma coluna** para redimensioná-la — o programa lembra essa largura na próxima vez que você abrir
- **Clicar em uma linha** para selecioná-la (carrega no formulário para edição)
- **Selecionar várias linhas** (Ctrl+clique ou Shift+clique) para excluir ou editar em lote

No cabeçalho da coluna **Valor**, o programa sempre mostra a **soma de todos os lançamentos que passaram pelo filtro** — ou seja, se você aplicar um filtro, a soma se atualiza para refletir só o que está filtrado. Isso é uma forma rápida de, por exemplo, saber "quanto gastei em Alimentação em junho" sem nem precisar ir à Tabela Dinâmica.

Abaixo da tabela, uma linha de status mostra quantos registros estão sendo exibidos do total.

> ⚡ **Por que a tabela mostra só os lançamentos mais recentes?**
> Para a tela continuar rápida mesmo quando a sua base cresce muito, a aba Dados exibe por padrão os **500 lançamentos mais recentes**. Isso é apenas um limite **de exibição** — nada é perdido nem escondido do programa:
>
> - Os **filtros continuam procurando na base inteira**. Se você filtrar por "Aluguel", ele varre todos os lançamentos e mostra os resultados (os mais recentes, se forem muitos).
> - A **soma do cabeçalho considera todos os encontrados**, não só os que aparecem na tela.
> - Todas as outras abas (Tabela Dinâmica, Dashboard, Médias) usam **sempre a base completa**.
> - Para ver ou trabalhar com a base inteira de uma vez, use **Exportar XLSX/CSV** (e, se quiser, edite fora e traga de volta pela aba Importar). A exportação leva **todos os lançamentos encontrados pelo filtro**, não só os que aparecem na tela.
>
> Quando a exibição está limitada, a linha de status avisa (ex.: *"Exibindo os 500 lançamentos mais recentes de 24.915 encontrados"*). Você pode mudar esse limite — ou desligá-lo — na aba **Configurações** (seção 9.5).

---

## 4. Aba "Importar" — trazendo dados de uma planilha ou do banco

Se você já tem seus lançamentos em uma planilha Excel ou CSV (por exemplo, extrato de cartão de crédito exportado pelo banco), não precisa digitar tudo de novo: importe o arquivo de uma vez. E, no quadro **Buscar no banco**, o programa pode trazer os lançamentos **direto do seu banco**, pelo Open Finance (seção 4.4).

![Aba Importar, com a planilha modelo preenchida na pré-visualização](manual_assets/03_aba_importar.png)

### 4.1 Planilha modelo

Não tem uma planilha pronta, ou não sabe como montá-la? Clique em **Baixar planilha modelo…** e salve o arquivo (o programa oferece abri-lo no Excel em seguida). Ele tem duas abas:

- **Lançamentos** — só com os nomes das colunas. Digite (ou cole) os seus lançamentos aqui, um por linha, e depois importe o arquivo normalmente (passo a passo abaixo).
- **Como preencher** — as instruções e alguns exemplos. Esta aba **não** é importada.

Ao preencher:

- **Data** no formato `dd/mm/aaaa` (com a hora, se quiser: `dd/mm/aaaa hh:mm`);
- **Valor** negativo para saída e positivo para entrada;
- **Categoria, Sub-Categoria, Transação e Descrição** podem ficar em branco. Nomes que ainda não existem são cadastrados sozinhos na aba **Categorias** (seção 5).

### 4.2 Passo a passo

1. Clique em **"..."** ao lado de "Arquivo" e selecione seu arquivo `.csv`, `.xls` ou `.xlsx`.
2. Se for um `.csv`, confira o **Separador CSV** (geralmente `;` no Brasil, mas pode ser `,` dependendo de como o arquivo foi gerado).
3. Uma **pré-visualização** das 20 primeiras linhas aparece automaticamente, para você confirmar que o arquivo foi lido corretamente.
4. Escolha o **modo de importação**:
   - **Acrescentar ao banco existente** (padrão, seguro) — os novos lançamentos são adicionados aos que já existem. O programa pede confirmação antes de importar e, depois de importar, limpa o arquivo selecionado. Assim, clicar em **Importar** de novo não duplica os lançamentos: para repetir, é preciso escolher o arquivo outra vez.
   - **Sobrescrever banco (apaga tudo antes)** — ⚠️ **apaga todos os lançamentos atuais** antes de importar os novos. Use com cuidado; o programa pede uma confirmação extra antes de executar essa opção. É o jeito de **recomeçar a base a partir de uma planilha** (por exemplo, uma planilha em que você corrigiu as categorias): as **Categorias, Sub-Categorias e Transações** cadastradas também são apagadas e criadas de novo a partir da planilha, com a grafia dela. Se der algum erro no meio, nada é apagado. Antes, faça um backup (aba **Configurações**, **Fazer backup**) para guardar a base antiga; se você usa o celular sincronizado, abra o app no celular e espere ele sincronizar antes de sobrescrever, para não ficar nada pendente lá. Depois, se você usa o **Buscar no banco**, faça-o esquecer o que aprendeu com a base antiga (veja a seção 4.4).
5. Clique em **Importar**.

### 4.3 Como o programa identifica as colunas

O programa procura, no cabeçalho da sua planilha, colunas com nomes parecidos com: `Data`, `Categoria`, `Sub_Categoria`/`Sub-Categoria`, `Transação`, `Descrição` e `Valor` (não precisa ser exatamente igual — maiúsculas/minúsculas e pequenas variações de nome são reconhecidas). Se uma coluna não for encontrada, ela é importada vazia (ou zero, no caso do Valor). Colunas a mais são ignoradas — por isso, um arquivo gerado pelo **Exportar** da aba Dados (que traz também `id`, `Mês` e `Ano`) também pode ser importado.

**Células e linhas em branco:** uma célula vazia fica vazia no lançamento, e uma linha inteira em branco é pulada. Se a planilha não tiver nenhum lançamento (por exemplo, o modelo sem nada preenchido), o programa avisa e não importa nada — nem apaga, no modo *Sobrescrever*.

**Datas:** qualquer que seja o formato da planilha (por exemplo, `2026-11-03 19:47:00`, comum em arquivos Excel), a data é gravada no padrão brasileiro `03/11/2026 19:47`, igual aos lançamentos digitados. Datas sem hora ficam só como `03/11/2026`.

> **Dica:** antes de importar uma planilha grande pela primeira vez, teste com uma cópia pequena (5 a 10 linhas) para garantir que as colunas estão sendo reconhecidas corretamente, e só depois importe o arquivo completo.

### 4.4 Buscar no banco (Open Finance pelo Pluggy)

Em vez de baixar o extrato e importar, o programa pode **buscar os lançamentos direto no banco**, pelo **Open Finance** — o sistema do Banco Central em que você autoriza um serviço a ler os dados da sua conta. Quem faz essa ponte é o **Pluggy Passport**, que é **grátis para ler as suas próprias contas**.

- **Só leitura:** o programa lê o extrato e mais nada. Ele não faz pagamentos nem transferências, e nem teria como.
- **Direto do seu computador:** o programa fala com o Pluggy sem passar por nenhum outro lugar.
- **Só no programa do computador.** A versão web recebe os lançamentos pela sincronização (seções 13 e 14), como qualquer outro lançamento.
- **Só contas suas.** O Pluggy Passport é para as contas do próprio titular, conectadas com o seu CPF.

![O quadro Buscar no banco, na aba Importar](manual_assets/24_quadro_buscar_banco.png)

#### Preparar (uma vez só)

1. **Conecte os bancos no Pluggy Passport.** Entre em [passport.pluggy.ai](https://passport.pluggy.ai/connections) e, na **Carteira**, conecte cada banco: o Pluggy pede o seu CPF e manda você autorizar no app ou no site do banco. Lá você escolhe o que compartilhar — para o programa, basta a **conta corrente** (e o **cartão de crédito**, se quiser trazer as compras dele).
2. **Crie o acesso pela API.** Ainda no Passport, abra **Acesso via API** (o botão **Abrir o Pluggy Passport**, no programa, já vai direto para lá). Confirme o CPF se ele pedir, crie uma **equipe pessoal** (ou escolha uma que seja sua), marque os bancos e clique em **Criar acesso**.
3. **Copie os códigos.** Aparecem o **Client ID** e o **Client Secret**. ⚠️ O Client Secret aparece **uma vez só**: copie na hora (se perder, o botão **Gerar novo secret** faz outro). Use estes, e não os do painel de desenvolvedor do Pluggy, se você também criou uma conta lá. Depois, em **Conexões na API**, procure o status **Disponível na API** e copie o **Item ID** (`itemId`) que aparece embaixo de cada banco. Os IDs da Carteira não servem: tem de ser o de **Conexões na API**.
4. **Cole no programa.** Na aba **Importar**, no quadro **Buscar no banco**, clique em **Configurar…**, cole o Client ID, o Client Secret e os Item IDs (um por linha) e clique em **Testar conexão**. Se aparecer *"Tudo certo!"*, com os seus bancos, clique em **Salvar**.

![Configurar o Pluggy, depois de Testar conexão (códigos inventados)](manual_assets/22_configurar_pluggy.png)

> **Trate o Client Secret como uma senha.** Junto com o Client ID, ele dá acesso a todos os extratos que você compartilhou. No programa, ele fica guardado com a proteção do Windows, que só abre no seu usuário do Windows, neste computador. Não mande esse código por e-mail nem por mensagem. Se ele vazar, revogue o acesso no Passport (**Acesso via API**) e crie outro.

#### No dia a dia

1. Na aba **Importar**, confira a data em **Trazer a partir de** e clique em **Buscar no banco**. Na primeira vez, o programa sugere um mês antes do seu último lançamento, para aprender com o que você já lançou (veja *O programa aprende as suas categorias*, abaixo); depois, uma semana antes da última busca (o banco às vezes demora a lançar). Pode mudar a data à vontade: o que já foi trazido não vem de novo.
2. Abre a janela **Conferir os lançamentos do banco**, com tudo o que chegou:
   - **Categoria e Sub-Categoria:** o programa sugere com o que você já usou (veja *O programa aprende as suas categorias*, abaixo). Ao escolher a Categoria ou a Sub-Categoria de um lançamento, os outros com a mesma descrição que ainda estão em branco na lista vão junto.
   - **Transação:** vem pelo que o banco informa — Pix, Boleto, Transferência, Débito, ou Crédito para o cartão —, escrita do jeito que você já usa (por exemplo, *Débito* vira *Cartão de débito*, se é assim que estão os seus lançamentos). Quando o banco não informa (um salário, por exemplo), só diz que é uma saída, ou usa um nome que você não usa (*Transferência*, e você escreve *Transferência recebida*), vem a Transação que você costuma usar **naquela descrição** ou, se a descrição é nova, **naquela Categoria/Sub-Categoria** (Rendimentos / Salário → *Transferência recebida*). Ao escolher a Sub-Categoria de um lançamento com a Transação em branco, ela também é preenchida assim.
   - **Descrição:** vem do banco, com o nome de quem recebeu ou mandou o dinheiro, quando o banco informa. Dois cliques para mudar.
   - **Observação:** a categoria que o próprio banco deu (para ajudar a escolher a sua), ou o motivo de o lançamento ter vindo desmarcado.
   - **Vem desmarcado** o que **parece já lançado** (mesmo dia e mesmo valor de um lançamento que já está no programa). Se quiser gravar mesmo assim, é só marcar.
   - **Apagou na aba Dados um lançamento que veio do banco?** Na próxima busca (com a data de antes dele em *Trazer a partir de*) ele volta, desmarcado e com as categorias que tinha, com *Apagado do programa depois de gravado* na Observação. Marque para gravar de novo. Se deixar desmarcado, ele não volta mais (só com **Mostrar de novo os que deixei de fora**). Mudar a Descrição ou a Categoria na aba Dados não faz ele voltar; mudar a data ou o valor, sim.
   - **Pagamento da fatura do cartão:** as compras do cartão já entram uma a uma, com a Categoria de cada uma; gravar também o pagamento da fatura contaria o mesmo gasto duas vezes. Por isso, embaixo da lista, a opção **Tirar os pagamentos de fatura do cartão** (que só aparece quando há algum) deixa esses pagamentos desmarcados, com *Pagamento da fatura do cartão* na Observação. Desligue a opção se o cartão **não** está conectado no Pluggy: aí o pagamento da fatura é o único registro desse gasto. O programa lembra a sua escolha na próxima busca.
   - **O programa não reconheceu um pagamento de fatura** (por exemplo, um Pix ou boleto para o banco do cartão), **ou se enganou?** Clique na linha com o botão direito e escolha **É pagamento de fatura do cartão** ou **Não é pagamento de fatura**. Os outros com a mesma descrição vão junto, e o programa lembra nas próximas buscas.
   - **Marcar ou desmarcar vários de uma vez:**
     - **Marcar todos** e **Desmarcar todos**, para a lista inteira;
     - **Shift:** clique na caixinha do primeiro e, segurando **Shift**, na do último: todos entre os dois ficam como o último clicado (marcados ou desmarcados);
     - **Só o mês…** (aparece quando vieram lançamentos de mais de um mês): escolha o mês, e só ele fica marcado — o que parece já lançado e o pagamento da fatura continuam desmarcados;
     - **Selecionar linhas:** clique na Data do primeiro e, com **Shift**, na do último (ou use **Ctrl** para escolher uma a uma). Depois, a barra de **espaço** inverte a marcação delas, e o **botão direito** oferece *Marcar* e *Desmarcar as linhas selecionadas*.
3. Clique em **Gravar os marcados**. Os lançamentos entram na aba **Dados**, como se tivessem sido digitados. **Cancelar** não grava nada: os lançamentos voltam na próxima busca.

![Conferir os lançamentos do banco (dados inventados)](manual_assets/23_conferir_banco.png)

#### O programa aprende as suas categorias

O Open Finance não traz a categoria que o app do banco mostra (nem a que vinha na planilha do banco): traz a data, a descrição, o valor e o tipo (Pix, boleto…). Quem dá uma categoria é o Pluggy, com a lista dele — é a que aparece na **Observação** (*No banco: Restaurantes*). Por isso, o programa preenche a Categoria, a Sub-Categoria e a Transação com o que **você** já usa, nesta ordem:

1. **O mesmo lançamento, que já está no programa.** Mesmo dia e mesmo valor de um lançamento que você já tem (vindo de uma planilha do banco, por exemplo): é o mesmo gasto. Ele vem desmarcado, com as categorias dele e, na Observação, *Parece já lançado:* seguido da descrição do que já está no programa. Se for outro gasto, é só marcar.
2. **A mesma descrição** que você já gravou numa busca anterior, ou que já aparece em outro lançamento desta mesma busca que bateu com o item 1.
3. **A mesma descrição na sua base** (o que você lançou ou importou):
   - a descrição é reconhecida pelas **palavras que dizem quem é**, sem os números e sem as palavras que aparecem em todo lançamento (*PIX*, *TRANSF*, *ENVIADO*, *COMPRA*, *CARTAO*, *LTDA*…). Assim, *PIX TRANSF MARIA 21/11*, *Maria* e *PIX ENVIADO – Maria dos Santos* contam como o mesmo pagamento;
   - vale a Categoria e a Sub-Categoria que você **mais usou nas últimas vezes**, pela **data** (as mais recentes contam mais). Um lançamento diferente no meio (um presente para a mesma pessoa, por exemplo) não muda a sugestão;
   - se a Sub-Categoria varia, vem só a Categoria; se nem a Categoria é a mesma na maioria das vezes (um *PIX ENVIADO* sem nome, que cada vez é uma coisa), fica **em branco** — melhor do que sugerir errado.
4. **A mesma categoria do Pluggy** a que você já deu uma categoria sua (por exemplo, tudo o que o Pluggy chama de *Restaurantes*).
5. **O mesmo nome:** se a categoria do Pluggy tem o nome de uma Categoria ou Sub-Categoria sua (*Supermercado*, *Salário*…), ela é usada.

Tudo o que você grava (e o que fica desmarcado por já estar lançado) ensina o programa: a cada busca, menos coisa fica em branco.

**Mudou a base?** O que o programa aprendeu nas buscas passa na frente do que está na base. Se você recomeçou a base com uma planilha corrigida (aba Importar, *Sobrescrever*) ou mudou muitas categorias, abra **Configurar…** do Buscar no banco e clique em **Esquecer o que aprendeu**. Só o aprendizado é apagado: a conexão com o Pluggy e a lista do que já veio do banco continuam (por isso **não apague o arquivo `pluggy.json`**). Nas próximas buscas, ele aprende de novo, com a base atual e com o que você confirmar.

> **Dica para começar:** se você já importava a planilha do banco, faça uma busca a partir de uma data que já está nela — por exemplo, três meses atrás — e marque **Mostrar de novo os que deixei de fora**. Os lançamentos que já estão no programa vêm desmarcados (nada é gravado em dobro) e ensinam ao programa as suas categorias. Se vierem marcados lançamentos antigos que você não quer gravar, use **Só o mês…** para deixar marcado só o mês mais recente; depois é só clicar em **Gravar os marcados**. Uma busca de um ano inteiro também funciona, mas a janela de conferência pode levar alguns segundos para abrir.

#### Como os lançamentos chegam

- **Sinal:** saída negativa e entrada positiva, como no resto do programa. No cartão, a compra entra como saída e o estorno como entrada.
- **Parcelas:** cada parcela entra com a data da compra avançada um mês por parcela — a 3ª parcela de uma compra feita em 15/10 entra em 15/12 — e com o número na descrição, por exemplo *(3/10)*.
- **Compras em outra moeda:** entram pelo valor em reais.
- **Pendentes:** o que o banco ainda não confirmou fica para a próxima busca.

O que você **desmarcou** não volta na próxima busca. Para ver esses lançamentos de novo, marque **Mostrar de novo os que deixei de fora** antes de clicar em **Buscar no banco**.

#### Avisos e problemas

- **"O banco pediu para renovar a autorização"** ou **"a autorização do banco vence em…"**: a autorização do Open Finance tem prazo. Entre no Passport e reconecte o banco.
- **"O Pluggy não aceitou o Client ID ou o Client Secret"**: confira se copiou os dois certinho, e se os dois são do mesmo acesso (**Acesso via API**, no Passport). Se não tiver mais o Client Secret, clique lá em **Gerar novo secret** e cole o novo em **Configurar…**.
- **"O Client Secret venceu"**: o acesso mostra a data em que o secret vence (*Vence em…*). Clique em **Gerar novo secret**, no Passport, e cole o novo em **Configurar…**.
- **"O Pluggy não achou esta conexão"**: confira o Item ID daquele banco (seção acima, passo 3).
- **"nenhuma conta"** no **Testar conexão**: quase sempre, o Client ID e o Client Secret não são os do Passport. Use os que aparecem em **Acesso via API** (se não tiver mais o Client Secret, clique lá em **Gerar novo secret**). Os do painel de desenvolvedor do Pluggy (a tela *Criar um Connect Token*) entram, mas não enxergam as conexões do Passport.
- **"Não consegui abrir o Client Secret guardado"**: o Client Secret só abre no computador e no usuário do Windows em que foi colado. Acontece quando o `pluggy.json` veio de outro computador ou de outro usuário do Windows (por exemplo, com o programa numa pasta da nuvem, usado em dois computadores). Clique em **Configurar…** e cole o Client Secret: cada computador guarda o seu, sem apagar o dos outros.
- **Não veio o lançamento de hoje:** o Pluggy não consulta o banco a cada busca do programa; ele atualiza os dados de tempos em tempos. O lançamento de hoje pode só chegar amanhã.
- **Parar de usar:** em **Configurar…**, o botão **Apagar estes dados** tira os códigos deste computador. Os lançamentos já gravados continuam no programa. Para cortar o acesso de vez, revogue também o acesso no Passport (**Acesso via API**).

---

## 5. Aba "Categorias" — cadastrando Categoria, Sub-Categoria e Transação

Esta aba é onde você administra as listas fechadas de **Categoria**, **Sub-Categoria** e **Transação** usadas nas listas do formulário da aba Dados, mantendo seus lançamentos sempre com nomes padronizados.

A tela é dividida em três colunas:

| Coluna | O que mostra |
|---|---|
| **Categorias** | Lista de todas as categorias cadastradas |
| **Sub-Categorias** | As sub-categorias da categoria selecionada na coluna ao lado (clique numa categoria para ver as suas) |
| **Transações** | Lista de todos os tipos de transação cadastrados (não dependem de categoria) |

Cada coluna tem três botões: **Adicionar**, **Renomear** e **Excluir**.

> **Importante:** renomear uma Categoria, Sub-Categoria ou Transação aqui **atualiza automaticamente todos os lançamentos já cadastrados** que usavam o nome antigo — você não precisa corrigir um por um na aba Dados.

> **Atenção ao excluir:** excluir um item desta aba não apaga os lançamentos que já o usam, mas ele deixa de aparecer como sugestão para novos lançamentos.

---

## 6. Aba "Tabela Dinâmica" — o coração do programa

Esta é a funcionalidade mais poderosa do programa: ela permite **cruzar seus dados em qualquer combinação**, exatamente como uma Tabela Dinâmica do Excel — mas sem precisar saber Excel.

![Tabela Dinâmica configurada](manual_assets/06_menu_exclusao.png)

### 6.1 A ideia por trás da Tabela Dinâmica

Imagine que você quer responder: **"quanto gastei em cada Categoria, mês a mês?"**

Em vez de você mesmo somar manualmente, você só diz ao programa:

- **Linha 1 (grupo):** `Categoria` → uma linha na tabela para cada categoria
- **Colunas:** `Mês` → uma coluna para cada mês
- **Agregar:** `sum` → soma os valores

E o programa monta automaticamente uma tabela cruzada como esta:

|  | 1 | 2 | 3 | 4 | 5 | 6 | **Total Geral** |
|---|---|---|---|---|---|---|---|
| **Alimentação** | -R$ 2.159,94 | -R$ 2.141,10 | -R$ 2.186,03 | ... | ... | ... | **-R$ 11.873,83** |
| **Moradia** | -R$ 3.269,90 | -R$ 3.263,21 | ... | ... | ... | ... | **-R$ 19.722,62** |
| **Renda** | R$ 8.500,00 | R$ 8.500,00 | ... | ... | ... | ... | **R$ 57.700,00** |
| **Total Geral** | R$ 493,87 | R$ 184,74 | ... | ... | ... | ... | **R$ 7.842,99** |

Esse é exatamente o resultado mostrado na imagem acima.

### 6.2 Os campos da seção "Estrutura"

| Campo | O que faz |
|---|---|
| **Linha 1 (grupo)** | A dimensão principal que vira uma linha na tabela (ex: Categoria) |
| **Mostrar itens ▼** (ao lado da Linha 1) | Abre uma lista com checkboxes para escolher **quais itens** daquela dimensão aparecem na análise: marcado aparece, desmarcado fica escondido (ex: desmarcar a categoria "Renda" para ver só as despesas) — veja a seção 6.4 |
| **Linha 2 (subgrupo)** | Uma segunda dimensão, opcional, que aparece "dentro" de cada grupo da Linha 1, como uma sub-linha expansível. Escolha `(nenhuma)` para não usar |
| **Mostrar itens ▼** (ao lado da Linha 2) | O mesmo recurso, mas para a dimensão da Linha 2 (lista só os itens dos grupos marcados na Linha 1) |
| **Colunas** | A dimensão que vira colunas da tabela (ex: Mês). Escolha `(nenhuma)` para ter uma única coluna de valor |
| **Agregar** | Como os valores são calculados dentro de cada célula: `sum` (soma), `count` (contagem de lançamentos), `mean` (média), `min` (mínimo) ou `max` (máximo) |
| **Total Geral** | Mostra/esconde a linha (e coluna) de Total Geral, em verde |
| **Mostrar como %** | Em vez do valor em reais, mostra a porcentagem que aquela célula representa do Total Geral |

> **Importante sobre "Agregar":** quando você muda de `sum` para `mean`, `min`, `max` ou `count`, a coluna/linha **Total Geral também respeita essa escolha** — ou seja, se você escolher `mean`, o Total Geral mostra a média geral, e não a soma das médias. Isso garante que os números sempre fazem sentido matemático, independente da agregação escolhida.

### 6.3 As dimensões disponíveis

Você pode usar qualquer um destes campos em Linha 1, Linha 2 ou Colunas:

`Ano`, `Mês`, `Categoria`, `Sub-Categoria`, `Transação`, `Descrição`

### 6.4 Escolhendo quais itens mostrar

Às vezes você quer analisar só as despesas, sem a Renda aparecendo misturada — ou quer comparar só algumas categorias específicas. Para isso, clique em **"Mostrar itens ▼"** ao lado da Linha 1 (ou Linha 2):

Abre-se uma janelinha com uma lista de checkboxes, um para cada valor daquela dimensão. **Marcado = aparece na tabela; desmarcado = fica escondido.** No começo, tudo vem marcado. A tabela se atualiza na hora a cada clique.

<img src="manual_assets/11_mostrar_itens.png" width="320" alt="Janela Mostrar itens">

No topo da janela ficam dois botões, sempre visíveis, mesmo quando a lista é longa:

- **Marcar todos** — volta a mostrar tudo
- **Desmarcar todos** — esconde tudo de uma vez. É o jeito mais rápido de ver **só 1 ou 2 itens**: clique em *Desmarcar todos* e depois marque apenas os que você quer (ex.: só **Alimentação**)

Itens novos (por exemplo, uma categoria criada depois) já aparecem **marcados**, para nada ficar escondido sem você perceber.

Logo abaixo há um campo **Pesquisar…**: digite parte do nome (ex.: `pedágio`) e a lista mostra só os itens que combinam. Com uma pesquisa ativa, os botões passam a se chamar **Marcar encontrados** / **Desmarcar encontrados** e valem **só para os itens encontrados**. Listas longas ganham barra de rolagem.

A lista mostra **só os itens que podem aparecer na tabela**:

- Ela respeita os **Filtros de Relatório** (seção 6.5). Ex.: com o filtro Ano = 2026, só aparecem itens que têm lançamentos em 2026.
- Na **Linha 2**, ela respeita também o que está marcado na **Linha 1**. Ex.: se na Linha 1 você deixou marcada só **Alimentação**, o "Mostrar itens" da Linha 2 lista só as subcategorias de Alimentação (Supermercado, Restaurante, Padaria…), e não as de todas as categorias.
- Itens que você **escondeu** e que não aparecem com a seleção atual continuam no fim da lista, desmarcados, sob o título *"Escondidos, fora da seleção atual"*, para que você possa marcá-los de novo se quiser.

Essa escolha é **salva automaticamente** e restaurada na próxima vez que você abrir o programa.

### 6.5 Filtros de Relatório

Abaixo da Estrutura, mais um conjunto de filtros, que **restringe quais lançamentos entram na análise** (diferente do "Mostrar itens", que só esconde linhas/colunas do resultado já calculado):

| Filtro | O que faz |
|---|---|
| **Ano / Mês** | Restringe a um ano e/ou mês específico |
| **Categoria / Transação / Sub-Categoria** | Restringe a um valor específico dessas dimensões |
| **Valores: Todos / Somente positivos / Somente negativos** | Filtra só receitas, só despesas, ou tudo |
| **Filtrar por período: De / Até** | Quando marcado, restringe a um intervalo exato de datas (em vez de mês/ano inteiros). As datas começam sempre na data de hoje quando você liga o filtro — ajuste-as livremente depois |

### 6.6 Ordenando a tabela

Você pode **clicar em qualquer cabeçalho de coluna** da tabela de resultado para ordenar os grupos por aquela coluna (do maior para o menor valor). Clique de novo na mesma coluna para inverter a ordem (do menor para o maior). Uma pequena seta no cabeçalho indica a coluna e direção da ordenação atual.

Isso é ótimo, por exemplo, para responder rapidamente: **"qual foi minha categoria de despesa mais cara?"** — basta clicar na coluna "Total Geral".

### 6.7 Expandir e recolher grupos

Quando você usa uma "Linha 2 (subgrupo)", cada grupo da Linha 1 fica expansível (clique na seta ▶ ao lado dele, ou use os botões **"▼ Expandir Tudo"** / **"▶ Recolher Tudo"** no topo da tabela).

### 6.8 Ajustando a largura das colunas

Quando os valores são grandes, uma coluna pode ficar estreita demais e o número aparecer cortado (ex.: `3.300…`). Para deixar tudo na largura ideal, clique no botão **"↔ Ajustar Colunas"** (ao lado de "Recolher Tudo", no topo da tabela): ele ajusta **todas as colunas de uma vez** ao tamanho do conteúdo, deixando os números por inteiro — como se você desse um duplo-clique na borda de cada coluna.

Você também pode ajustar **uma** coluna específica: aponte o mouse na linha que separa dois títulos de coluna e **dê um duplo-clique** (ajusta ao conteúdo) ou **arraste** para a largura que preferir.

As larguras que você definir (pelo botão ou arrastando) ficam **salvas** e são **restauradas automaticamente** quando você muda um filtro, ordena, troca de dimensão ou reabre o programa — ou seja, você não precisa reajustar as colunas toda hora. Cada combinação de colunas guarda a sua própria configuração de larguras.

### 6.9 Tudo é salvo automaticamente

Toda a configuração desta aba — quais dimensões você escolheu, quais filtros, quais itens excluiu, a ordenação, as larguras das colunas e até quais grupos estavam expandidos — é **lembrada automaticamente** entre uma sessão e outra do programa, exceto as datas de período (que sempre voltam para a data de hoje, por segurança).

---

## 7. Aba "Dashboard" — o resumo visual das suas finanças

Se a Tabela Dinâmica é para uma análise profunda, o Dashboard é para uma **visão rápida do dia a dia**: abra o programa, vá direto a esta aba e veja como estão suas finanças num piscar de olhos.

![Aba Dashboard](manual_assets/07_aba_dashboard.png)

### 7.1 Filtros globais (topo da aba)

No topo, você pode restringir todo o Dashboard a um **Ano**, **Mês**, ou a um **período de datas** específico (igual ao filtro de período da Tabela Dinâmica). Tudo abaixo — cartões e tabelas — se atualiza de acordo.

### 7.2 Os cartões de resumo

Quatro cartões coloridos no topo, sempre visíveis:

| Cartão | Mostra |
|---|---|
| **Total Entradas** (verde) | Soma de tudo que entrou (valores positivos) no período filtrado |
| **Total Saídas** (vermelho) | Soma de tudo que saiu (valores negativos) no período filtrado |
| **Saldo** (azul ou vermelho) | Entradas + Saídas. Fica vermelho automaticamente se o saldo for negativo |
| **Registros** (roxo) | Quantidade de lançamentos no período filtrado |

### 7.3 As três tabelas configuráveis

Cada uma das três tabelas tem dois controles no topo:

1. **Dimensão** — por qual campo agrupar: Categoria, Sub-Categoria, Transação, Descrição, Mês ou Ano
2. **Entradas / Saídas** — se a dimensão escolhida **não** for Mês nem Ano, este combo escolhe se a tabela mostra o ranking de despesas ou de receitas naquela dimensão (ordenadas da maior para a menor, com a porcentagem que cada item representa do total)

> **Caso especial — Mês ou Ano:** quando você escolhe `Mês` ou `Ano` como dimensão, o combo "Entradas/Saídas" desaparece, e a tabela passa a mostrar automaticamente três colunas — **Entradas, Saídas e Saldo** — uma linha para cada mês/ano. Essa visão é mais útil para enxergar a evolução no tempo, em vez de um ranking.

![Dashboard com uma tabela configurada para mostrar a evolução mensal](manual_assets/08_aba_dashboard_temporal.png)

Você pode configurar livremente cada uma das três tabelas para mostrar o que for mais útil para você — por exemplo: a 1ª mostrando o ranking de Categorias de despesa, a 2ª o ranking de Sub-Categorias, e a 3ª a evolução mensal (Entradas/Saídas/Saldo).

### 7.4 Mostrar itens: escondendo itens da Dashboard

Ao lado do título de cada uma das três tabelas há um botão **"Mostrar itens ▼"**, igual ao da Tabela Dinâmica (seção 6.4): **marcado = aparece; desmarcado = fica escondido**. A janela tem os mesmos botões **Marcar todos / Desmarcar todos** no topo e o campo **Pesquisar…**.

Na Dashboard, o que você desmarca **some da aba inteira**, e não só daquela tabela. Exemplo: desmarcando **Investimentos** no painel *Categoria*:

- os cartões **Total Saídas**, **Saldo** e **Registros** passam a ser calculados sem os investimentos;
- os **percentuais** das tabelas são recalculados;
- o painel *Sub-Categoria* deixa de mostrar as subcategorias de Investimentos, e o painel *Mês* mostra cada mês sem esses valores;
- o **Maior gasto único** passa a ser o maior gasto entre o que sobrou.

![Dashboard com a categoria Investimentos oculta](manual_assets/12_dashboard_mostrar_itens.png)

É o jeito de ver o **gasto real do dia a dia**, sem aplicações, transferências entre contas e outros lançamentos que distorcem os totais.

Detalhes:

- Cada painel lista só o que **sobra com as escolhas dos outros painéis** (com só Alimentação marcada no painel Categoria, o painel Sub-Categoria lista só as subcategorias de Alimentação).
- Para você não esquecer que há algo escondido, o botão fica **laranja** e mostra quantos itens estão ocultos, por exemplo *"Mostrar itens (1 oculto)"*. Além disso, aparece no topo da aba o aviso **"⚠ Há itens ocultos — os totais não os incluem"**; parando o mouse sobre ele, você vê a lista do que está oculto.
- Só valem as escolhas das dimensões que estão **na tela**. Se você trocar o painel de *Categoria* para *Transação*, os itens de Categoria que estavam ocultos voltam a contar; voltando para *Categoria*, eles são escondidos de novo.
- Para mostrar tudo de novo, abra a janela e clique em **Marcar todos**.
- As escolhas da Dashboard são **independentes** das da Tabela Dinâmica.

### 7.5 "Maior gasto único"

No rodapé da aba, uma linha sempre mostra qual foi o **maior gasto único** (a despesa de maior valor) dentro do período filtrado, com data, categoria, descrição e valor — ótimo para identificar rapidamente aquele gasto fora da curva.

### 7.6 Configuração salva automaticamente

Assim como na Tabela Dinâmica, a configuração de cada tabela do Dashboard (qual dimensão e qual tipo escolhido), os itens ocultos pelo "Mostrar itens", o filtro de Ano/Mês e se o filtro por período está ligado — tudo é lembrado entre sessões. Apenas as datas exatas do período voltam sempre para a data de hoje, para evitar que você abra o programa meses depois e veja um período "esquecido" e desatualizado.

---

## 8. Aba "Médias" — quanto por mês, em média

Enquanto a Tabela Dinâmica mostra os números de forma analítica e o Dashboard dá um resumo rápido, a aba **Médias** responde a uma pergunta bem prática: **"em média, quanto eu gasto/recebo nisso por mês (ou por ano)?"** — por exemplo, *"quanto sobra por mês, em média?"* ou *"quanto gasto no açougue mensalmente?"*.

O cálculo é sempre o mesmo: **soma tudo do período e divide pela quantidade de meses (ou anos)** desse período. Essa quantidade é medida pelos **dias corridos** entre o primeiro e o último lançamento — dividindo por ~30,4 dias (para meses) ou ~365,25 dias (para anos). Assim, um intervalo que atravessa a virada do mês (por exemplo, **16/junho a 15/julho**) conta como **~1 mês** — e não como 2 —, dando uma média fiel.

> **Projeção para períodos curtos:** se você tiver **menos de um mês** de dados (no agrupamento por Mês) ou **menos de um ano** (por Ano), os valores mostrados passam a ser uma **projeção** — a estimativa para um mês/ano inteiro, mantido o ritmo atual. Nesse caso o programa exibe um **aviso em vermelho** logo abaixo do cartão do saldo, para você saber que aquele número é uma previsão, não um valor já realizado.

![Aba Médias](manual_assets/09_aba_tendencias.png)

### 8.1 Filtros e agrupamento (topo da aba)

Assim como nas demais abas, você pode restringir a análise por **Ano**, **Mês** ou por um **período de datas** específico. O combo **"Agrupar por: Mês / Ano"** define se a média é calculada por mês ou por ano (ou seja, qual é o "período" da divisão).

### 8.2 "Saldo Médio por Período" (cartão de destaque no topo)

Este cartão, em destaque, mostra o seu **saldo médio por período**: soma tudo (Entradas − Saídas) do intervalo filtrado e divide pelo número de meses (ou anos). Responde direto: *"em média, quanto sobra — ou falta — por mês?"* Fica **verde** quando é positivo (sobra) e **vermelho** quando é negativo (falta).

### 8.3 Os três painéis: Categoria, Sub-Categoria e Transação

Iguais em formato aos painéis do Dashboard, mas com **checkboxes** ao lado de cada item. Os itens começam **todos desmarcados** — assim você marca apenas o que quer analisar:

- Marque **um item** para ver a média só dele.
- Marque **vários itens** para que o programa **some os valores de todos os marcados** e calcule a média do conjunto, como se fosse um único grupo (ex: somar "Supermercado" + "Restaurante" para ver a média combinada de alimentação).
- Os botões **"Marcar todos"** e **"Nenhum"**, acima de cada lista, agilizam a seleção.

### 8.4 O cartão abaixo de cada painel

Mostra o **valor médio por período** (mês ou ano, conforme o agrupamento escolhido) somando os itens marcados naquele painel, com a cor automática:

- 🔴 **Vermelho** — valor médio negativo (mais saída do que entrada)
- 🟢 **Verde** — valor médio positivo (mais entrada do que saída)

Logo abaixo, em cinza, aparece também o **total acumulado** dos itens marcados no período (antes de dividir).

### 8.5 Simulador de meta (faturamento × despesas)

Logo abaixo dos filtros há a linha **"Simular meta ►"**, com dois campos de percentual: **Faturamento** e **Despesas**. Eles permitem responder à pergunta *"e se…?"* sem alterar nenhum lançamento:

- Com os dois em **0%**, o cartão mostra o **saldo médio real** (é o comportamento normal).
- Ao digitar um percentual, o programa **recalcula o saldo médio** aplicando aquela variação. Use **valores positivos para aumentar** e **negativos para reduzir**.

Exemplo: se o seu faturamento médio é R$ 100.000 e as despesas R$ 70.000 (saldo R$ 30.000), digitar **+10%** em Faturamento mostra o novo saldo de **R$ 40.000**; alternativamente, digitar **−14,29%** em Despesas chega ao mesmo saldo. Assim você descobre quanto precisa vender a mais (ou gastar a menos) para chegar onde quer.

Enquanto a simulação está ativa, aparece abaixo do valor uma linha lembrando os percentuais aplicados e o **saldo real** de referência. Esses campos **não são salvos**: sempre começam em 0% quando você abre o programa, para não confundir dados reais com simulação.

### 8.6 O que é lembrado entre sessões

O filtro de Ano/Mês e o agrupamento (Mês/Ano) escolhido são lembrados entre uma sessão e outra do programa, do mesmo jeito que nas outras abas. Já os **itens marcados** nos painéis e os **percentuais de simulação** **não** são guardados de propósito: cada vez que você abre o programa, os painéis começam **desmarcados** e a simulação zerada, para você marcar/simular apenas o que quer naquele momento.

---

## 9. Aba "Configurações" — senha, banco de dados e backup

Esta aba reúne os ajustes administrativos do programa: segurança de acesso, qual banco de dados está em uso, backup e a sincronização com o celular. Se a janela for pequena, aparece uma barra de rolagem.

![Aba Configurações](manual_assets/10_aba_configuracoes.png)

### 9.1 Banco de Dados

Mostra o caminho completo do arquivo `.db` que está em uso no momento. Clique em **"Procurar..."** para selecionar **outro arquivo `.db` já existente** e trocar para ele — útil, por exemplo, se você quiser abrir o banco de outra pessoa/empresa, ou voltar a um backup antigo.

> Ao trocar de banco, o programa pede confirmação e, em seguida, **recarrega todas as abas automaticamente** com os dados do novo arquivo.

> **Usando também no celular?** Com a sincronização pelo Google Drive, o programa deve apontar para o `dados.db` da pasta do Google Drive (`G:\Meu Drive\Fluxo de Caixa\dados.db`) — veja a seção 13. Com a sincronização direta pelo Tailscale (seção 14), o programa continua usando o `dados.db` de sempre, em qualquer pasta.

### 9.2 Proteger a base com senha

Normalmente o `dados.db` é um arquivo comum: quem tiver uma cópia dele — numa pasta do Google Drive, num pendrive, num backup — consegue abrir e ler os seus lançamentos. Com a **proteção com senha**, o programa passa a gravar o `dados.db` **embaralhado** (criptografia AES-256): sem a senha, o arquivo não serve para nada, mesmo que alguém o copie.

**Para ligar:**

1. Em **Configurações → Proteger a base com senha**, clique em **Proteger com senha...**.
2. Digite a senha duas vezes (pelo menos 6 letras ou números) e clique em **Continuar**. Marque **Lembrar neste computador** se não quiser digitá-la toda vez que abrir o programa (veja abaixo).
3. O programa mostra a **chave de recuperação**: 30 letras e números, em 6 grupos de 5. É ela que abre a base se você esquecer a senha. **Anote num papel ou imprima** e guarde num lugar seguro. Também dá para **Copiar** ou **Salvar em arquivo...** — mas não guarde esse arquivo junto da base (nem na mesma pasta da nuvem): quem pegasse a pasta teria a base e a chave. Marque **Guardei a chave de recuperação num lugar seguro** e clique em **Continuar**.
4. Pronto: daí em diante o `dados.db` é gravado embaralhado. As cópias que já existiam na pasta **backups** também são protegidas, e o `pluggy.json` (seção 4.4) passa a ser gravado embaralhado com a mesma chave.

![Escolhendo a senha da base](manual_assets/26_proteger_senha.png)

![A chave de recuperação (esta é inventada)](manual_assets/27_chave_recuperacao.png)

> **Atenção — não tem volta:** se você perder **a senha e a chave de recuperação**, ninguém consegue abrir a base: nem você, nem quem fez o programa. Não existe "porta dos fundos". Guarde bem a chave de recuperação.

**Ao abrir o programa**, ele pede a senha da base:

![Abrindo a base protegida](manual_assets/28_abrir_base.png)

- **Lembrar neste computador:** o programa guarda a chave da base protegida pelo Windows (ela só abre neste computador e neste usuário do Windows) e não pede mais a senha ao abrir. Dá para ligar ou desligar depois, na caixinha **Lembrar a senha neste computador** do quadro. Use só num computador que é só seu.
- **Esqueci a senha:** digite a **chave de recuperação** e escolha uma senha nova. A chave de recuperação continua a mesma.

**Os outros botões do quadro** (todos pedem a senha atual):

| Botão | O que faz |
|---|---|
| **Trocar a senha...** | Escolhe uma senha nova. A chave de recuperação continua a mesma. No celular, passe a usar a nova |
| **Nova chave de recuperação...** | Cria uma chave nova (por exemplo, se a anotação se perdeu ou alguém a viu). A antiga deixa de abrir a base |
| **Tirar a proteção...** | O `dados.db` volta a ser gravado sem embaralhar. As cópias da pasta **backups** feitas com a proteção ligada continuam protegidas (abrem com a senha ou com a chave de recuperação daquela época) |

**Bom saber:**

- **No celular (versão web):** a web abre a base protegida com a **mesma senha** (seção 12.7). A sincronização — pelo Google Drive ou pelo Tailscale — continua igual, só que o arquivo que vai e vem já sai embaralhado. **Atualize a versão web antes de ligar a proteção:** as versões anteriores à 0.8.0 não abrem a base protegida (o arquivo fica intacto, só não sincroniza).
- **Quem liga a proteção:** com a sincronização **pelo Tailscale** (seção 14), a proteção é ligada, trocada e tirada só aqui, no programa do computador, e o celular acompanha. Com a base **numa pasta do Google Drive** (seção 13), dá para fazer isso aqui ou na versão web (seção 12.7), e o programa acompanha o que foi feito lá (veja o próximo item).
- **Proteção mudada em outro aparelho** (base numa pasta do Google Drive): o programa percebe quando o `dados.db` muda, como já faz com os lançamentos.
  - **Protegida lá:** o programa pede a senha, com o aviso *"A base foi protegida com senha em outro aparelho"*. Com a senha certa, segue normalmente. As cópias da pasta **backups** e o `pluggy.json` também passam a ser embaralhados. Se você clicar em **Cancelar**, o programa avisa e fecha, sem mexer no arquivo. Ao abrir de novo, ele pede a senha outra vez.
  - **Senha trocada lá:** o programa acompanha sozinho, sem pedir nada. Na próxima vez que ele pedir a senha, vale a nova.
  - **Protegida de novo, com outra senha:** o programa pede a senha nova, com o aviso de que é outra senha.
  - **Proteção tirada lá:** o programa volta a gravar o `dados.db` sem embaralhar e avisa na barra de baixo.
- **Google Drive ou OneDrive:** a nuvem ainda guarda, por alguns dias, as versões antigas do `dados.db`, de antes da proteção, sem embaralhar. Para apagá-las, no site do Drive: botão direito no `dados.db` → **Informações do arquivo → Gerenciar versões**.
- **Versões antigas do programa** (1.08 ou anteriores) não abrem a base protegida: dão erro e não mexem no arquivo. Use a versão nova (1.09 ou mais nova) em todos os computadores.
- **Rodando pelo código (Python):** a proteção precisa do Python 3.11 ou mais novo e do pacote `cryptography` (o `pip install -r requirements.txt` já instala). Sem ele, o quadro avisa o que falta e, no lugar dele, aparece o antigo **Senha de Acesso**, que só pede uma senha ao abrir o programa (o arquivo continua legível por fora).
- **A senha de acesso antiga** (das versões anteriores) só impedia de abrir o programa: o `dados.db` continuava legível por fora. Ao proteger a base, ela é removida. Se ela ainda existir, o quadro mostra o botão **Remover a senha antiga**.

### 9.3 Backup

**Backup manual:** clique em **"Fazer backup..."** para salvar uma cópia completa do banco de dados atual no local que você escolher. O programa **lembra a última pasta usada** e já sugere o mesmo local da próxima vez, tornando o processo de backups regulares mais rápido.

**Backup automático ao fechar:** marque a caixa **"Fazer backup automático ao fechar o programa"** para que, toda vez que você fechar o programa, uma cópia do banco seja salva **automaticamente** (sem abrir nenhuma janela). Use o botão **"Escolher pasta..."** para definir onde esses backups ficam — a pasta escolhida vira o padrão e é lembrada nas próximas vezes. Se você não escolher nenhuma, o programa cria uma subpasta **`backups`** ao lado do banco de dados.

Para não lotar o disco, o programa mantém apenas os **10 backups automáticos mais recentes**, apagando os mais antigos. Cada arquivo tem a data e a hora no nome (ex.: `backup_auto_20260709_2158.db`), então você consegue voltar a uma versão de um dia específico se precisar.

### 9.4 Validação de datas (aba Dados)

Data errada é um dos erros mais chatos: um ano ou mês trocado passa despercebido e bagunça as Médias, o Dashboard e os filtros. Para ajudar a evitar isso, ao **salvar** um lançamento o programa confere se a data está muito longe de hoje e, se estiver, mostra um aviso pedindo confirmação (ex.: *"A data 14/07/2016 está a 3652 dias no passado. Tem certeza que está correta?"*).

Aqui você define o que é "muito longe":

- **Avisar se a data estiver mais de [N] dias no passado** — padrão **400 dias** (cerca de 13 meses, o que permite lançar coisas do ano passado sem incomodar).
- **Avisar se a data estiver mais de [N] dias no futuro** — padrão **0 dias**, ou seja, **qualquer data futura** dispara o aviso. Aumente esse número se você costuma lançar datas futuras (ex.: contas a vencer).

Esse aviso funciona em conjunto com a caixa **"Hoje"** da aba Dados: com ela marcada, a data já entra correta (hoje) e o aviso nem precisa aparecer; ao desmarcá-la para digitar datas antigas, o aviso é a sua rede de proteção.

### 9.5 Desempenho (aba Dados)

Conforme a sua base cresce, desenhar **todos** os lançamentos na tela da aba Dados fica lento. Por isso o programa exibe ali apenas os **mais recentes** — por padrão, **500**.

Aqui você ajusta esse número em **"Exibir no máximo [N] lançamentos na tabela"**. Use **0** para desligar o limite e mostrar tudo (não recomendado com bases grandes). A mudança vale quando a aba Dados for recarregada.

> Lembre-se: o limite é só **de exibição**. Os filtros continuam varrendo a base inteira, a soma do cabeçalho considera todos os lançamentos encontrados, e as abas Tabela Dinâmica, Dashboard e Médias sempre usam a base completa. Para ver tudo de uma vez, use **Exportar XLSX/CSV**.

Para se ter uma ideia do ganho, com uma base de **100 mil lançamentos**: abrir o programa caiu de ~28 s para ~2 s, e salvar um lançamento caiu de ~5 s para menos de **0,1 s**.

### 9.6 Celular — sincronização pelo Tailscale

Na tela, este quadro fica logo abaixo de **Banco de Dados**. Ele liga a **sincronização direta com o celular**: o app do celular usa o mesmo `dados.db` deste computador, sem nuvem no meio, pelo Tailscale. O passo a passo completo está na **seção 14**.

| Item | Para que serve |
|---|---|
| **Permitir que o celular sincronize com este computador** | Liga (ou desliga) o atendimento ao celular. Fica lembrado para as próximas aberturas |
| **Endereço** | O endereço deste computador na sua rede Tailscale (ex.: `https://meu-pc.tail1234.ts.net`), para digitar no celular. **Copiar** copia o endereço |
| **Código** | O código de pareamento (ex.: `K7QM-3XPA`), também digitado no celular. **Novo código** troca o código: os celulares já pareados passam a pedir o novo |
| **Situação** | ✅ **Pronto**, ou o que falta fazer (ligar o HTTPS na conta Tailscale na primeira vez, ligar o Tailscale…) |
| **Último contato** | Quando um celular falou com o computador pela última vez (ex.: *iPhone às 19:06:12*) |

---

## 10. Exportando para Excel e CSV

Tanto a aba **Dados** quanto a aba **Tabela Dinâmica** possuem botões de exportação:

- **Exportar XLSX** — gera um arquivo Excel (`.xlsx`) já formatado (cabeçalho colorido, cores de positivo/negativo, larguras de coluna ajustadas)
- **Exportar CSV** — gera um arquivo de texto simples, separado por `;`, compatível com qualquer programa de planilha

> **Detalhe importante:** ao exportar da aba Dados, as colunas `id`, `Data`, `Mês` e `Ano` são exportadas com o **tipo correto** (número ou data nativa do Excel), e não como texto. Isso significa que você já pode usar fórmulas, somas e filtros do próprio Excel diretamente sobre esses campos, sem precisar converter nada manualmente.

Em ambos os casos, a exportação **respeita os filtros**: se você filtrou antes de exportar, só os dados filtrados saem no arquivo.

Na aba **Dados**, a exportação leva **todos os lançamentos que passam no filtro**, mesmo que a tela esteja mostrando só parte deles por causa do limite *"Exibir no máximo"* (seção 9.5). Eles saem na mesma ordem da coluna escolhida na tabela. Exemplo: com o limite em 200 e o filtro Ano = 2026 e Mês = 10 (336 lançamentos), a tela mostra 200, mas o arquivo sai com os **336**. A mensagem de sucesso confirma isso.

---

## 11. Onde ficam seus dados e como fazer backup

Seus dados ficam salvos nestes arquivos, na mesma pasta onde está o programa (se você apontou para um `dados.db` em outra pasta, em **Configurações → Banco de Dados**, só ele fica lá; os outros continuam junto do programa):

| Arquivo | Conteúdo |
|---|---|
| `dados.db` | **Todos os seus lançamentos financeiros.** Este é o arquivo mais importante — faça backup dele regularmente! Com a **base protegida com senha** (seção 9.2), ele é gravado embaralhado |
| `config.json` | Suas preferências de tela: filtros salvos, larguras de colunas, configuração da Tabela Dinâmica e do Dashboard, tamanho/posição da janela — e as opções da sincronização com o celular (inclusive o código de pareamento). Se você marcou **Lembrar a senha neste computador** (seção 9.2), guarda também a chave da base, protegida pelo Windows |
| `pluggy.json` | Só existe se você usar o **Buscar no banco** (seção 4.4): os códigos do Pluggy (o Client Secret protegido pelo Windows), a lista do que já veio do banco e o que o programa aprendeu sobre as suas categorias. Fica **na pasta do programa**, e não junto do `dados.db`: se a base está numa pasta do Google Drive, os códigos do banco não vão para a nuvem — a não ser que você ponha o programa na mesma pasta. Mesmo assim, o Client Secret só abre no computador e no usuário do Windows em que foi colado. Com a base protegida com senha, o `pluggy.json` também é gravado embaralhado |

> **Dica de backup:** copie o arquivo `dados.db` periodicamente (por exemplo, semanalmente) para um pendrive, e-mail para você mesmo, ou serviço de nuvem (Google Drive, OneDrive, Dropbox). Se você perder ou corromper esse arquivo sem backup, perde todo o histórico de lançamentos. Com a base protegida, as cópias também ficam embaralhadas: para abri-las, vale a senha (ou a chave de recuperação) — mais um motivo para guardar a chave.

Se você quiser "zerar" o programa e recomeçar do nada, basta apagar (ou mover para outro lugar) o arquivo `dados.db` — o programa cria um novo banco vazio automaticamente na próxima vez que for aberto. Se você usa o **Buscar no banco**, não apague o `pluggy.json`: use **Esquecer o que aprendeu** (seção 4.4), que mantém a conexão. Para recomeçar a partir de uma planilha, o caminho mais simples é a aba **Importar** com **Sobrescrever** (seção 4).

> **E na versão web?** Lá os dados ficam guardados no próprio navegador de cada aparelho (celular ou computador), no mesmo formato do `dados.db`. Para guardar uma cópia ou levar os dados para outro aparelho, use a aba **Arquivo** — veja as seções 12.2 e 12.5. Com a **sincronização pelo Google Drive** ligada, o mesmo `dados.db` fica também no seu Google Drive e é usado por todos os aparelhos (seção 13); com a **sincronização direta pelo Tailscale**, o celular usa o próprio `dados.db` do computador (seção 14).

---

## 12. Versão web — no celular e no navegador

Além do programa para o computador, o Fluxo de Caixa tem uma **versão web**: o mesmo controle financeiro, com as mesmas abas e **os mesmos cálculos**, funcionando no **celular** (Android e iPhone) e em **qualquer navegador** do computador, sem instalar nada.

**Endereço:** **https://psrs2000.github.io/Fluxo-de-Caixa/web/**

> Digite o endereço **exatamente assim**, com as letras maiúsculas e minúsculas como estão — alguns navegadores (como o Safari do iPhone) diferenciam.

![A versão web no celular: lista de lançamentos, seleção de vários e Tabela Dinâmica](manual_assets/13_web_celular.png)

Alguns pontos importantes antes de começar:

- **Os dados ficam no próprio aparelho.** O site só entrega o "programa": não existe nenhum servidor do Fluxo de Caixa guardando seus lançamentos. Eles ficam no navegador daquele aparelho — e, se você ligar a sincronização, também no **seu** Google Drive (seção 13) ou no **seu** computador (seção 14).
- **Sem sincronização, cada aparelho tem a sua base.** O que você lança no celular não aparece sozinho no computador (e vice-versa). Para usar os mesmos dados em todos os aparelhos, ligue a **sincronização** — pelo **Google Drive** (seção 13) ou **direto com o computador, pelo Tailscale** (seção 14) — ou leve o arquivo `dados.db` de um para o outro (seção 12.2).
- **O arquivo é o mesmo do programa do computador.** O `dados.db` da versão web abre no programa do computador, e o do computador abre na versão web.
- **Funciona sem internet** depois da primeira vez — principalmente se você instalar o app (seção 12.1).

**Na primeira vez** que você abre o app num aparelho (ou navegador) ainda sem lançamentos, aparece a **tela de boas-vindas**, perguntando onde guardar os dados:

| Opção | O que faz |
|---|---|
| **☁️ Continuar com Google** | Entra na sua conta Google e liga a sincronização pelo Google Drive (seção 13). Se o seu Drive já tem o `dados.db` do app, ele é aberto **sozinho** e os lançamentos aparecem — é o jeito mais rápido de usar os mesmos dados num celular ou navegador novo. Se ainda não tem, o app oferece criar |
| **📂 Abrir um arquivo dados.db** | Abre um `dados.db` que já está no aparelho — o mesmo que **Arquivo → Abrir dados.db** (seção 12.2) |
| **📱 Começar sem conta** | Usa o app só neste aparelho. A tela não aparece mais; para sincronizar depois — pelo Google Drive ou com o computador, pelo Tailscale (seção 14) —, vá em **Configurações** |

![A tela de boas-vindas e, ao lado, o app logo depois de “Continuar com Google”: os lançamentos do Drive já chegaram](manual_assets/21_web_boasvindas.png)

> A tela de boas-vindas só aparece num aparelho **sem lançamentos e sem sincronização** — quem já usa o app não a vê. E, mesmo entrando com a conta Google, os dados continuam no **seu** Google Drive: o app não tem servidor próprio.

### 12.1 Instalando o app (ícone na tela)

Instalado, ele ganha um ícone, abre como um aplicativo (sem a barra do navegador) e funciona sem internet. Não é obrigatório, mas é recomendado — principalmente no iPhone, onde o Safari pode apagar os dados de sites que ficam vários dias sem uso (o app instalado não sofre com isso).

| Aparelho | Como instalar |
|---|---|
| **Computador (Chrome ou Edge)** | Botão **📲 Instalar o app** na aba **Arquivo**, ou o ícone de instalar no fim da barra de endereço. Também pelo menu: no Chrome, ⋮ → *Transmitir, salvar e compartilhar* → *Instalar*; no Edge, ⋯ → *Aplicativos* → *Instalar este site como um aplicativo* |
| **Android (Chrome)** | Botão **📲 Instalar o app** na aba **Arquivo**, ou menu ⋮ → *Instalar app* (ou *Adicionar à tela inicial*) |
| **iPhone / iPad (Safari)** | Botão **Compartilhar** (o quadrado com a seta para cima; nas versões novas, dentro do menu ⋯) → **Adicionar à Tela de Início** |

> **No iPhone não existe o botão "Instalar o app"** — a Apple não deixa nenhum site oferecer esse botão. Por isso, quando o app é aberto no Safari sem estar instalado, aparece uma **faixa azul** no topo da aba Dados com o passo a passo (o botão **Depois** esconde a faixa por 7 dias; **Não mostrar mais**, de vez).

> **Atenção no iPhone:** o app instalado na Tela de Início guarda os dados **separados** dos do Safari. Se você já lançou dados pelo Safari, leve-os para o app: no Safari, aba **Arquivo → Compartilhar dados.db** (ou **Baixar cópia**) e salve no app Arquivos; depois, no app instalado, **Arquivo → Abrir dados.db**. Daí em diante, use sempre pelo ícone. Com a sincronização pelo Google Drive é ainda mais simples: no app instalado, toque em **☁️ Continuar com Google** na tela de boas-vindas e entre com a mesma conta.

> **Desinstalou apagando os dados e o botão de instalar sumiu?** O navegador "esquece" que você já usou a página e só volta a oferecer a instalação depois de você usá-la por uns 30 segundos (clicando em algo). Pelo menu do navegador dá para instalar na hora.

**Atualizações:** quando sair uma versão nova, o próprio app avisa (*"Nova versão do app disponível"*) com o botão **Atualizar**. Seus dados não são afetados.

### 12.2 Levando os dados entre o celular e o computador (aba Arquivo)

A aba **Arquivo** (no celular, dentro de **Mais**) é a "ponte" entre os aparelhos:

> Com a **sincronização** ligada (pelo Google Drive, seção 13, ou direto com o computador, seção 14), não é preciso levar o arquivo de um aparelho para o outro: tudo vai e volta sozinho. A aba Arquivo continua útil para cópias de segurança, planilhas e exportação.

| Botão | O que faz |
|---|---|
| **📂 Abrir dados.db** | Traz uma base inteira (por exemplo, o `dados.db` do programa do computador). **Substitui** os lançamentos deste aparelho pelos do arquivo — o app pede confirmação antes |
| **📄 Baixar planilha modelo** | Baixa a mesma planilha modelo do programa do computador (seção 4): preencha a aba *Lançamentos* e importe com o botão abaixo |
| **📥 Escolher planilha** | Importa uma planilha Excel ou CSV, no mesmo formato da aba Importar do computador (seção 4): **Acrescentar** aos lançamentos existentes ou **Substituir tudo** (como o *Sobrescrever* do computador: recomeça também as Categorias, Sub-Categorias e Transações a partir da planilha, com a grafia dela) |
| **📤 Compartilhar dados.db** | Envia uma cópia da base por WhatsApp, e-mail, Drive etc. (aparece nos aparelhos que permitem) |
| **💾 Baixar cópia (dados.db)** | Salva uma cópia da base no aparelho |
| **📊 Exportar para Excel** | Gera uma planilha com **todos** os lançamentos |
| **🗑 Apagar todos os dados deste aparelho** | Zera a base deste aparelho (pede confirmação duas vezes) |

**Do celular para o computador:** no celular, use **Compartilhar dados.db** (ou **Baixar cópia**) e passe o arquivo para o computador. Lá, com o programa **fechado**, troque o `dados.db` da pasta do programa por esse arquivo — ou, com o programa aberto, aponte para ele em **Configurações → Banco de Dados → Procurar...** (seção 9.1).

**Do computador para o celular:** envie o `dados.db` do computador para o celular (e-mail, WhatsApp, Drive…) e, no app, use **Arquivo → Abrir dados.db**.

> Sem a sincronização, cada aparelho tem a sua base: combine com você mesmo **onde** vai lançar. Se lançar nos dois e depois abrir o arquivo de um no outro, os lançamentos do aparelho que recebe o arquivo são **substituídos**, e não somados.

### 12.3 As abas no celular e no computador

No celular, a barra de baixo mostra **Dados, Tabela, Dashboard, Médias** e **Mais**. Em **Mais** ficam **Categorias, Arquivo** e **Configurações** (o botão **‹ Mais** volta ao menu). Numa tela larga (computador ou tablet deitado), todas as abas aparecem direto na barra.

As abas **Tabela** (Tabela Dinâmica), **Dashboard**, **Médias** e **Categorias** funcionam como no programa do computador (seções 5 a 8) — os números foram conferidos um a um com os do programa. As diferenças são poucas:

- **Tabela Dinâmica:** os blocos **Estrutura** e **Filtros de relatório** começam recolhidos, para a tabela aparecer logo — toque no título para abrir. Toque num grupo para abrir ou fechar os subgrupos e toque no cabeçalho de uma coluna para ordenar. O botão **Excel** exporta a tabela com todos os grupos e subgrupos (abertos ou não), já com os filtros aplicados.
- **Médias:** diferente do programa do computador, os itens escolhidos em cada painel **ficam lembrados** para a próxima vez (a simulação de meta, não).
- **Categorias:** toque numa categoria para ver as sub-categorias dela; ✏️ renomeia (e corrige os lançamentos que usam o nome) e 🗑️ exclui, com as mesmas travas do computador.

### 12.4 A aba Dados no celular

- **Lançar:** toque no botão **+**. Escolha **− Saída** ou **+ Entrada** e digite o valor **sem sinal** — o app aplica o sinal sozinho (saída fica negativa, entrada positiva). Data e hora já vêm com o momento atual, e Categoria, Sub-Categoria e Transação vêm como no último lançamento. Para criar uma categoria nova sem sair do formulário, escolha **➕ Nova…** na lista.
- **Pode começar pela Sub-Categoria:** a lista mostra **todas** as sub-categorias, separadas por categoria, com o nome da categoria em **negrito** (a categoria escolhida vem primeiro). Ao escolher uma de outra categoria, **a Categoria se ajusta sozinha** e pisca em amarelo por um instante. Um nome que existe em duas categorias (por exemplo, *Outros*) aparece em cada uma delas.
    - **No celular**, tocar no campo abre a lista numa janela do próprio app, com a caixa **🔍 Procurar** no alto: digite parte do nome da sub-categoria ou da categoria para filtrar (não precisa de acento nem de maiúscula). O **➕ Nova…** fica no fim da lista.
    - **No computador**, com a lista fechada, digite as primeiras letras do nome para ir direto a ele.
- **Editar, duplicar ou excluir um lançamento:** toque nele na lista. No formulário que abre ficam os botões **Excluir**, **Duplicar** e **Salvar**.
- **Pesquisar:** a caixa **Pesquisar…** procura em todos os campos ao mesmo tempo (data, categoria, descrição, valor…), junto com os filtros de **Ano** e **Mês**. A lista vem agrupada por dia, com a soma de cada dia, e mostra 100 lançamentos por vez (**Mostrar mais** traz os seguintes).
- **Excluir ou alterar vários de uma vez:** toque em **☑️ Selecionar** (ou toque e segure um lançamento) e marque os que quiser. **Todos** marca a lista inteira (com os filtros aplicados) e tocar no cabeçalho de um dia marca o dia inteiro. A barra de baixo mostra quantos estão marcados e a soma deles:
    - **🗑️ Excluir** apaga os marcados (com confirmação);
    - **✏️ Alterar** é o *Aplicar a Selecionados* do computador: marque só os campos que quer mudar (Categoria, Sub-Categoria, Transação, Descrição, Data ou Valor) e o resto de cada lançamento fica como está. Ao mudar a data, a hora de cada um é mantida.
- **Desfazer:** o app guarda as **últimas 20** inclusões, edições, exclusões e alterações em lote feitas na aba Dados e as desfaz uma de cada vez, a mais recente primeiro: tudo volta exatamente como estava. Se um lançamento mudou depois (por exemplo, alterado em outro aparelho e trazido pela sincronização), ele fica como está, e o app avisa. A lista do que desfazer se perde ao fechar o app, ao abrir outro `dados.db` e ao importar uma planilha. Para desfazer:
    - toque em **↶ Desfazer**, ao lado do total de lançamentos (ele só aparece quando há o que desfazer; parando o mouse em cima, ele diz o quê);
    - ou, no computador, aperte **Ctrl+Z** (no Mac, **Cmd+Z**), fora dos campos de texto;
    - ou, logo depois da ação, toque em **Desfazer** no aviso do rodapé.
- **📤 Exportar lista:** gera um Excel ou CSV só com os lançamentos da lista atual (com os filtros e a pesquisa aplicados), como o *Exportar XLSX/CSV* da aba Dados do computador.

![No celular: a lista da Sub-Categoria com as categorias em negrito, a caixa Procurar e a Categoria ajustada sozinha](manual_assets/20_web_subcategoria.png)

### 12.5 Configurações na versão web

![Senha de acesso e backup automático na versão web](manual_assets/14_web_configuracoes.png)

- **Sincronização:** é o primeiro bloco das Configurações. Dois caminhos: **☁️ Conectar ao Google Drive** (seção 13) ou **🖥️ Conectar ao computador (Tailscale)** (seção 14). Com um deles ligado, os botões de conectar dão lugar ao botão de **trocar para o outro** (ex.: **🖥️ Trocar para o computador (Tailscale)**), sem precisar desconectar antes.
- **Validação de datas:** igual à do computador (seção 9.4).
- **Base protegida com senha:** mostra se a base está protegida e tem os botões para **proteger com senha**, **trocar a senha**, criar uma **nova chave de recuperação** e **tirar a proteção**. Com a base protegida, aparece também a caixinha **Lembrar a senha neste aparelho**. Com a sincronização pelo computador (Tailscale), os botões não aparecem: a proteção é a do programa do computador. Veja a seção 12.7.
- **Senha de acesso:** mesmas regras do computador (pelo menos 4 caracteres, digitada duas vezes). É pedida ao abrir o app e também quando ele volta depois de **5 minutos fora da tela** — no celular o app quase nunca é "fechado" de verdade. Cada aparelho tem a sua senha. Se esquecer, a tela de entrada tem **Esqueci a senha**: ele **apaga os dados daquele aparelho** (pedindo confirmação duas vezes) para você recomeçar a partir de uma cópia (`dados.db`) — ou, com a sincronização, conectando de novo ao Google Drive ou ao computador (seções 13.4 e 14.6). Com a base protegida com senha, esta senha não é mais usada e o bloco some: quem pede a senha é a base.
- **Backup automático** (só no **Chrome ou Edge do computador**): marque **Fazer backup automático** e escolha a pasta. A cópia tem o mesmo nome do programa do computador (`backup_auto_AAAAMMDD_HHMMSS.db`) e ficam só as **10 mais recentes**. Como o navegador não avisa com segurança quando a aba é fechada, a cópia é gravada **enquanto você usa**: 2 minutos depois da última alteração e ao sair do app — cada abertura do app vira um arquivo. Escolhendo uma pasta do OneDrive, Google Drive ou Dropbox, a cópia vai também para a nuvem.
  > Ao reabrir o app, o navegador pode pedir de novo licença para usar a pasta: aparece um aviso na aba Dados com o botão **Permitir**. Se o navegador oferecer *"Permitir em todas as visitas"*, escolha essa opção.
- **Cópia manual e lembrete:** **💾 Fazer cópia agora** guarda (ou compartilha) o `dados.db`. Se passar o número de dias escolhido (7, de início) sem nenhuma cópia, aparece um lembrete no topo da aba Dados. Com o backup automático funcionando, o lembrete não aparece. No celular, onde não existe backup automático, é este lembrete que protege seus dados — **faça as cópias**: se o celular for perdido ou o navegador for limpo, só uma cópia guardada em outro lugar recupera os lançamentos (com a sincronização ligada, o Google Drive também guarda o arquivo).
- **Política de privacidade:** o link fica no fim das Configurações, junto com a versão do app.

### 12.6 Diferenças em relação ao programa do computador

| Item | Programa do computador | Versão web |
|---|---|---|
| **Sinal do valor** | Digita negativo para saída | Escolhe **Saída** ou **Entrada** e digita sem sinal |
| **Filtros da aba Dados** | Um campo por coluna, mais Ano e Mês | Uma pesquisa só, que procura em todos os campos, mais Ano e Mês |
| **Ordem da lista de lançamentos** | Clicando no título da coluna | Sempre por data, do mais recente para o mais antigo |
| **Quantos lançamentos a lista mostra** | 500 (configurável) | 100 por vez, com **Mostrar mais** |
| **Desfazer** | Fica disponível até a próxima operação (Ctrl+Z) | As **últimas 20** ações, uma de cada vez: botão **↶ Desfazer** na aba Dados ou **Ctrl+Z** no computador |
| **Banco de dados** | Pode trocar de arquivo `.db` em Configurações | Um banco por aparelho; troca-se com **Arquivo → Abrir dados.db** |
| **Senha** | Base protegida: pedida ao abrir (ou lembrada no computador) | A mesma senha da base, ao abrir e depois de 5 minutos fora da tela (ou lembrada no aparelho). A proteção é ligada aqui mesmo ou no computador; com a sincronização pelo Tailscale, só no computador |
| **Backup automático** | Ao fechar o programa | Enquanto usa (só Chrome/Edge no computador); no celular, lembrete de cópia |
| **Sincronização** | Pela pasta do **Google Drive para computador** (o programa percebe quando o arquivo muda e atualiza a tela), ou atendendo o celular direto, **pelo Tailscale** | **Direto com o Google Drive** (seção 13) ou **direto com o programa do computador**, pelo Tailscale (seção 14) |
| **Itens marcados nas Médias** | Começam desmarcados a cada abertura | Ficam lembrados |
| **Buscar no banco (Open Finance)** | Na aba **Importar** (seção 4.4) | Não tem: os lançamentos trazidos pelo computador chegam pela sincronização |

### 12.7 Base protegida com senha

A base pode ser protegida aqui mesmo, na versão web, ou no programa do computador (seção 9.2). Vale **a mesma senha** em todos os aparelhos.

**Para proteger na versão web:**

1. Em **Configurações → Base protegida com senha**, toque em **🔐 Proteger com senha**.
2. Digite a senha duas vezes (pelo menos 6 letras ou números). Marque **Lembrar neste aparelho** se não quiser digitá-la toda vez (veja abaixo). Toque em **Continuar**.
3. O app mostra a **chave de recuperação**: 30 letras e números, em 6 grupos de 5. É ela que abre a base se você esquecer a senha. **Anote num papel** e guarde num lugar seguro. Também dá para **Copiar** ou **Salvar em arquivo** (vai para a pasta de downloads), mas não guarde esse arquivo junto da base, nem na mesma pasta do Google Drive. Marque **Guardei a chave de recuperação num lugar seguro** e toque em **Continuar**.
4. Pronto: a cópia guardada no aparelho passa a ser embaralhada. Com o Google Drive, o `dados.db` de lá também vai embaralhado, e o app lembra de apagar as versões antigas dele (seção 9.2). Com o backup automático (Chrome ou Edge no computador), as cópias que já estavam na pasta também são protegidas.

![Protegendo a base na versão web: a senha e a chave de recuperação (esta foi sorteada num teste)](manual_assets/29_web_proteger.png)

> **Antes de proteger, atualize os outros aparelhos.** A janela avisa: se o programa do computador usa o mesmo `dados.db` pela pasta do Google Drive, ele precisa ser a versão **1.09** ou mais nova. Nos outros aparelhos, a versão web precisa ser a **0.8.0** ou mais nova. As mais antigas não abrem a base protegida. Nada se perde: é só atualizar.

> **Atenção — não tem volta:** sem a senha e sem a chave de recuperação, ninguém abre a base: nem você, nem quem fez o programa.

**Os outros botões** aparecem com a base protegida:

| Botão | O que faz |
|---|---|
| **Trocar a senha** | Pede a senha atual e a senha nova. Sem a senha atual, toque em **Esqueci a senha atual (usar a chave de recuperação)**. A chave de recuperação continua a mesma. Nos outros aparelhos, passe a usar a senha nova |
| **Nova chave de recuperação** | Pede a senha atual e mostra uma chave nova, como no passo 3. A antiga deixa de abrir a base |
| **Tirar a proteção** | Pede a senha atual. O `dados.db` volta a ser gravado sem embaralhar. Os backups antigos continuam protegidos (abrem com a senha daquela época) |

Com a sincronização **pelo computador (Tailscale)**, esses botões não aparecem: a proteção é ligada, trocada e tirada no programa do computador (seção 9.2), e o celular acompanha. Se um celular protegido sozinho for conectado a um computador sem proteção, o app avisa antes que a proteção do celular será tirada.

**Sem internet:** dá para proteger, trocar a senha ou tirar a proteção sem internet. A mudança vai para o Google Drive quando a internet voltar, mesmo que o app seja fechado antes. O que os outros aparelhos lançaram nesse meio-tempo é juntado.

**Um aparelho protegido sozinho** (sem sincronização) que depois conecta a um `dados.db` do Google Drive: se o de lá for protegido, vale a proteção de lá, e o app pede a senha dele. Se o de lá não for protegido, ele passa a ficar protegido com a senha deste aparelho.

**Ao abrir, a versão web pede a senha:**

![A senha da base no celular e o bloco das Configurações](manual_assets/25_web_senha.png)

- **Quando pede:** ao abrir o app; quando a sincronização encontra o `dados.db` protegido (na primeira vez, ou depois que a proteção foi ligada em outro aparelho); ao abrir um `dados.db` protegido pela aba **Arquivo**; e quando o app volta depois de **5 minutos fora da tela**.
- **Lembrar neste aparelho:** o app guarda a chave da base no próprio navegador, de um jeito que nem o app consegue ler (ela só serve para abrir a base, naquele aparelho), e não pede mais a senha. Dá para desmarcar depois, em **Configurações → Base protegida com senha**. Sem "Lembrar", a cópia guardada no aparelho também fica embaralhada: se o celular for perdido, ninguém lê os dados sem a senha.
- **Esqueci a senha (usar a chave de recuperação):** digite a chave de recuperação (com ou sem os tracinhos, em maiúsculas ou minúsculas). Depois, escolha uma senha nova em **Configurações → Trocar a senha**. Com a sincronização pelo computador (Tailscale), a senha nova é escolhida no programa do computador (**Trocar a senha...**).
- **Não tenho a senha nem a chave:** aparece só na abertura do app. Apaga os dados deste aparelho e desliga a sincronização — o `dados.db` do computador ou do Google Drive **não muda**.
- **Senha trocada em outro aparelho:** a sincronização continua, sem pedir nada; quando o app pedir a senha de novo, vale a nova.
- **Proteção ligada de novo com outra senha:** o app pede a senha nova. Se você tocar em **Cancelar**, o indicador mostra **Falta a senha** e a aba Dados mostra o botão **Digitar a senha**. Enquanto isso, o que você lançar fica guardado no aparelho e vai assim que a senha for digitada.
- **Proteção tirada em outro aparelho:** o app percebe na sincronização seguinte e volta a guardar a cópia sem embaralhar.
- As cópias da aba **Arquivo** (**Fazer cópia agora**, **Baixar cópia**) e o backup automático saem embaralhados, como o `dados.db`, e abrem com a mesma senha.

---

## 13. Sincronização pelo Google Drive — computador, celular e navegador

Com a sincronização ligada, **o mesmo `dados.db` é usado no computador, no celular e no navegador**: o que você lança num aparelho aparece nos outros sozinho, em poucos segundos, sem precisar levar arquivo de um lado para o outro.

O arquivo fica no **seu Google Drive**, numa pasta chamada **Fluxo de Caixa**. Cada parte chega até ele de um jeito:

| Quem | Como usa o arquivo da nuvem |
|---|---|
| **Versão web** (celular ou navegador) | Conversa **direto com o Google Drive**, pela internet. Cada alteração vai na hora |
| **Programa do computador** | Usa o arquivo pela **pasta do Google Drive no computador** (`G:\Meu Drive\Fluxo de Caixa\dados.db`). Quem leva e traz as alterações é o aplicativo **Google Drive para computador**, do próprio Google |

> **Prefere não usar nuvem?** Veja a **seção 14**: o celular conversa direto com o programa do computador, pelo Tailscale, e o arquivo fica só no computador.

**O que você precisa:**

- uma **conta Google** (a mesma em todos os aparelhos);
- no computador, se for usar o programa: o **Google Drive para computador** instalado e conectado a essa conta (ele cria a unidade **G:** com a pasta **Meu Drive**).

> **Quem pode conectar:** a conexão com o Google Drive depende do cadastro do app no Google, feito por quem publica o app. Enquanto esse cadastro estiver em modo de teste, só as contas Google autorizadas por essa pessoa conseguem conectar. Quem quiser publicar a **sua própria cópia** do app encontra o passo a passo no **[Guia técnico da versão web](https://github.com/psrs2000/Fluxo-de-Caixa/blob/main/GUIA_TECNICO_WEB.md)**.

### 13.1 Ligando pela primeira vez

![Ligando a sincronização: conectar, escolher o dados.db e juntar os lançamentos do aparelho](manual_assets/15_web_nuvem_ligar.png)

Faça nesta ordem — primeiro no computador, depois no celular:

1. **Leve seus dados para a versão web.** No navegador do computador, abra a versão web. Se você já tem lançamentos no programa do computador, toque em **📂 Abrir um arquivo dados.db** na tela de boas-vindas (ou, depois, em **Arquivo → 📂 Abrir dados.db**) e escolha o seu `dados.db` atual (o caminho dele aparece no programa, em **Configurações → Banco de Dados**).
2. **Conecte e crie o arquivo na nuvem.** Ainda na versão web, vá em **Configurações → ☁️ Conectar ao Google Drive**. O Google pede para escolher a conta e autorizar o acesso. De volta ao app, a janela **Escolha o dados.db** vem vazia na primeira vez: toque em **➕ Criar o dados.db no Google Drive**. O app cria a pasta **Fluxo de Caixa** no seu Meu Drive, com o `dados.db` dentro, já com os seus lançamentos.
3. **Aponte o programa do computador para esse arquivo.** Espere aparecer `G:\Meu Drive\Fluxo de Caixa\dados.db` (alguns segundos). No programa, vá em **Configurações → Banco de Dados → Procurar...** e escolha esse arquivo (seção 9.1). Daí em diante, o programa usa o arquivo da nuvem.
4. **No celular:** abra a versão web e, na tela de boas-vindas, toque em **☁️ Continuar com Google** e entre com a **mesma conta Google**: o app abre sozinho o `dados.db` do Drive e os lançamentos aparecem. Se o celular já tinha lançamentos (aí a tela de boas-vindas não aparece), vá em **Mais → Configurações → ☁️ Conectar ao Google Drive** e toque no `dados.db` que aparece na lista. Nesse caso, o app pergunta o que fazer com os lançamentos do celular que não estão no arquivo:
    - **Juntar:** acrescenta os lançamentos do celular ao arquivo;
    - **Ficar só com os do Google Drive:** descarta os do celular (bom se eram só testes).

**Outros aparelhos e navegadores** (o computador do trabalho, um tablet, o app instalado no iPhone): é como o passo 4 — abra o endereço da versão web, toque em **☁️ Continuar com Google** e entre com a mesma conta.

> **Não crie a pasta "Fluxo de Caixa" à mão, nem copie um `dados.db` para o Drive pelo Explorador de Arquivos.** O app só enxerga os arquivos que **ele mesmo** criou no seu Drive — um arquivo colocado lá de outro jeito não aparece na lista (e o app criaria outra pasta com o mesmo nome). Para levar dados que você já tem, use o passo 1.

> **Dica para o computador:** clique com o botão direito na pasta `G:\Meu Drive\Fluxo de Caixa` → **Acesso off-line → Disponível off-line**. Assim o arquivo fica sempre gravado no disco e o programa abre mesmo sem internet. O caminho continua o mesmo.

**O que o app pode ver no seu Drive:** o app pede ao Google só a permissão de usar **os arquivos que ele mesmo criou** (na tela do Google aparece algo como *"ver, editar, criar e excluir apenas os arquivos específicos do Google Drive que você usa com este app"*). Ele não vê nem mexe em nenhum outro arquivo seu. Os dados vão direto do aparelho para a sua conta, sem passar por nenhum outro servidor. A **política de privacidade** completa fica no link do fim das Configurações. Para tirar o acesso do app a qualquer momento: **myaccount.google.com/permissions**.

### 13.2 No dia a dia

![No dia a dia: sincronização ligada, novidade chegando e o aviso "Entrar de novo"](manual_assets/16_web_nuvem_uso.png)

**Na versão web:**

- Cada alteração (lançar, editar, excluir, mexer em categorias) é enviada ao Google Drive em cerca de 2 segundos.
- O app confere se há novidades **ao abrir**, **ao voltar para ele** e a cada **15 segundos** enquanto está na tela. Quando chega algo de outro aparelho, aparece um aviso como *"1 lançamento novo vindo do Google Drive"*.
- Um **indicador no topo** mostra a situação (toque nele para abrir as Configurações):

| Indicador | Significado |
|---|---|
| ☁️ **Sincronizado** | Tudo em dia |
| ☁️ **Enviando…** | Mandando as últimas alterações |
| ☁️ **Sem internet** ou **Aguardando internet** | Sem conexão. Pode continuar usando: as alterações ficam guardadas no aparelho e vão sozinhas quando a internet voltar |
| ☁️ **Entrar de novo** | O Google pediu para confirmar a conta. Toque em **Entrar** (na faixa amarela da aba Dados ou em Configurações) e escolha a conta |
| ☁️ **Erro** | Algo impediu a sincronização. A explicação aparece em Configurações |
| ☁️ **Falta a senha** | O `dados.db` está protegido com senha (seções 9.2 e 12.7) e a senha não foi digitada. Toque em **Digitar a senha** (na faixa da aba Dados ou em Configurações) |

- **Embaixo do nome do app**, no topo, aparece o **e-mail da conta Google** em uso — assim fica fácil saber de qual conta são os dados que você está vendo.
- Em **Configurações** aparecem a conta, o arquivo (*Meu Drive › Fluxo de Caixa › dados.db*), a hora da última conferência e os botões **🔄 Sincronizar agora** e **📂 Trocar arquivo**.
- **Acesso do Google:** a autorização que o Google dá ao app vale 1 hora e é renovada sozinha ao abrir o app ou voltar a ele (a tela vai ao Google e volta num instante, sem pedir nada). **Entrar de novo** só aparece quando o Google exige que você confirme a conta — por exemplo, se você saiu da conta Google naquele navegador.

**No programa do computador:**

- O Google Drive para computador traz para o `G:` o que foi feito no celular. Isso costuma levar de alguns segundos a um minuto (às vezes um pouco mais) — esse tempo é do Google Drive, não do programa.
- O programa confere o arquivo a cada 2 segundos. Quando ele muda por fora, **a tela se atualiza sozinha** e a barra de baixo avisa: *"Dados atualizados às HH:MM: o dados.db foi alterado em outro aparelho."* Se houver uma janela aberta (por exemplo, uma confirmação), ele espera você fechá-la.
- O que você lança no programa vai para a nuvem pelo Google Drive para computador e chega aos outros aparelhos na próxima conferência do app.

### 13.3 Quando os dois lados mexem ao mesmo tempo

- **Na versão web:** o app junta as alterações dos dois lados, lançamento por lançamento: o que foi lançado em cada aparelho fica nos dois, e uma exclusão feita de um lado vale também para o outro. Se o **mesmo** lançamento foi alterado nos dois ao mesmo tempo, fica a alteração feita no aparelho que está juntando (o app avisa).
- **Sem internet:** pode continuar lançando. Quando a conexão voltar, o app envia o que ficou guardado e junta com o que mudou na nuvem enquanto isso.
- **No programa do computador — cópias de conflito:** se o computador gravou o arquivo sem internet enquanto outro aparelho também gravava, o Google Drive pode guardar as duas versões, criando uma cópia com nome parecido com `dados (1).db` (no OneDrive, `dados-NOMEDOPC.db`). O programa percebe essa cópia sozinho e abre a janela **"Cópia de conflito da nuvem"**, com os lançamentos que só existem nela: marque os que devem ser trazidos e clique em **Trazer os marcados**. A cópia vai para a pasta **backups**, ao lado do `dados.db`, e não é oferecida de novo. Se você escolher **Agora não**, ela é oferecida de novo na próxima vez que o programa abrir.

### 13.4 Trocar de arquivo, desconectar e outras ações

| Ação | O que acontece |
|---|---|
| **Desconectar do Google Drive** (Configurações) | Os dados continuam no aparelho, mas param de ir para a nuvem. O arquivo do Google Drive **não** é apagado |
| **📂 Trocar arquivo** (Configurações) | Escolhe outro `dados.db` criado pelo app |
| **🖥️ Trocar para o computador (Tailscale)** (Configurações) | Passa a sincronizar direto com o programa do computador (seção 14.3). A conexão com o Google Drive só é desfeita quando a nova dá certo: se você cancelar no meio, fica tudo como estava. O arquivo do Google Drive **não** é apagado |
| **Arquivo → Abrir dados.db** ou planilha com **Substituir tudo** | Com a sincronização ligada, substitui **também** o conteúdo do `dados.db` do Google Drive (o app avisa antes) |
| **Arquivo → Apagar todos os dados deste aparelho** | Desliga a sincronização. O arquivo do Google Drive **não** é apagado |
| **Esqueci a senha** (tela de entrada) | Apaga os dados do aparelho e desliga a sincronização. O arquivo do Google Drive **não** é apagado: basta conectar de novo para trazer tudo |

> **Continue fazendo cópias de segurança.** A sincronização copia **também os enganos**: um lançamento apagado por erro some de todos os aparelhos. Mantenha o backup (seções 9.3, 11 e 12.5). O Google Drive também guarda as versões anteriores do arquivo por um tempo (em drive.google.com, clique com o botão direito no `dados.db` → **Informações do arquivo → Gerenciar versões**). Se você protegeu a base com senha, as versões de antes da proteção ficam ali sem embaralhar por alguns dias: apague-as nesse mesmo lugar (seção 9.2).

---

## 14. Sincronização direta com o computador, pelo Tailscale

Outra forma de usar **o mesmo `dados.db` no computador e no celular**, sem nuvem no meio: o app do celular conversa **direto com o programa do computador**. O arquivo fica onde sempre esteve — no computador — e o próprio programa entrega e recebe as alterações do celular.

Quem liga os dois é o **Tailscale**, um aplicativo gratuito para uso pessoal que cria uma **rede particular entre os seus aparelhos**: o celular alcança o computador **de qualquer lugar** — no Wi-Fi de casa, no 4G/5G ou em outra rede —, e nenhum outro aparelho da internet alcança.

| | Google Drive (seção 13) | Computador, pelo Tailscale (esta seção) |
|---|---|---|
| **Onde fica o arquivo** | No seu Google Drive | No computador, onde sempre esteve |
| **O que instalar** | Google Drive para computador | Tailscale, no computador e no celular |
| **Conta** | Conta Google | Conta Tailscale (dá para entrar com Google, Microsoft, Apple ou GitHub) |
| **Quando sincroniza** | Sempre que houver internet | Quando o computador está ligado, com o programa aberto |
| **No computador** | O Google Drive leva de segundos a um minuto para trazer o que veio do celular | Na hora: o próprio programa recebe e atualiza a tela |

> Com o computador desligado ou o programa fechado, o celular continua funcionando normalmente: as alterações ficam guardadas nele e vão quando o computador estiver ao alcance de novo.

**O que você precisa:**

- o programa do computador na **versão 1.06 ou mais nova** (é ela que tem o quadro **Celular** nas Configurações);
- o **Tailscale** instalado no computador e no celular, **com a mesma conta**;
- a versão web no celular (seção 12) — de preferência instalada como app (seção 12.1).

### 14.1 Instalando o Tailscale (uma vez só)

1. **No computador:** baixe em **tailscale.com/download**, instale e clique em **Log in** — dá para entrar com uma conta Google, Microsoft, Apple ou GitHub. O Tailscale fica com um ícone perto do relógio.
2. **No celular:** instale o app **Tailscale** (App Store ou Google Play), entre com **a mesma conta** e aceite quando o celular pedir para adicionar a configuração de VPN. Deixe-o ligado (**Connected**).
3. Pronto: no app do Tailscale, os dois aparelhos aparecem na lista. Não é preciso abrir portas no roteador nem configurar mais nada.

> O Tailscale aparece no celular como uma "VPN", mas só cuida do caminho entre os **seus** aparelhos: o resto da internet do celular continua indo pelo caminho de sempre.

### 14.2 Ligando no computador

![O quadro Celular nas Configurações do programa, na primeira vez: falta ligar o HTTPS na conta Tailscale](manual_assets/19_computador_celular.png)

1. No programa, vá em **Configurações** e, no quadro **Celular — sincronização pelo Tailscale** (logo abaixo de Banco de Dados), marque **Permitir que o celular sincronize com este computador**.
2. **Só na primeira vez:** a **Situação** pede para *ligar o HTTPS na sua conta Tailscale*. Clique em **clique aqui**, entre na conta Tailscale (se pedir) e confirme. Isso deixa o Tailscale dar ao computador um endereço com cadeado (HTTPS), que o navegador do celular exige. Em alguns segundos a tela fica pronta sozinha.
3. Quando aparecer **✅ Pronto**, o quadro mostra (veja a imagem da seção 9):
    - **Endereço:** o endereço do computador na sua rede Tailscale, como `https://meu-pc.tail1234.ts.net` (botão **Copiar**);
    - **Código:** o código de pareamento, como `K7QM-3XPA` — é ele que impede que outro aparelho use o seu arquivo.

A opção fica lembrada: nas próximas vezes, o programa já abre atendendo o celular.

> **Outras mensagens na Situação:**
>
> - *O Tailscale não está instalado* ou *está desligado*: instale ou ligue o Tailscale (ícone perto do relógio) e clique em **Tentar de novo**.
> - *Access denied*: no Windows, abra o **Prompt de Comando como administrador** e rode uma vez `tailscale serve --bg 8765`; depois clique em **Tentar de novo**.
> - *A porta 8765 já está em uso*: o programa está aberto duas vezes — feche um deles.

### 14.3 Ligando no celular

![Ligando no celular: Conectar ao computador, digitar o endereço e o código, e pronto](manual_assets/17_web_computador_ligar.png)

1. Com o Tailscale ligado no celular, abra a versão web e vá em **Mais → Configurações → 🖥️ Conectar ao computador (Tailscale)** (se for a primeira vez nesse aparelho, toque antes em **📱 Começar sem conta** na tela de boas-vindas). Se o celular já sincroniza pelo Google Drive, esse botão não aparece: no mesmo quadro, toque em **🖥️ Trocar para o computador (Tailscale)** — se você cancelar, o Google Drive continua como estava.
2. Digite o **endereço** (pode ser sem o `https://`) e o **código** que aparecem no programa e toque em **Conectar**. O app confere os dois na hora; se algo estiver errado, ele explica o quê (código errado, computador fora do alcance, programa fechado).
3. Pronto: o app abre o `dados.db` do computador. Se o celular tinha lançamentos que não estão no computador, ele pergunta o que fazer com eles — **Juntar** ou **Ficar só com os do computador** —, como no Google Drive (seção 13.1).

> **Teste rápido do caminho:** com o Tailscale ligado no celular, abra o endereço do computador no navegador. Se aparecer *"✅ O celular chegou ao computador pelo Tailscale"*, está tudo certo com a conexão.

> Cada aparelho é pareado uma vez só: o endereço e o código ficam guardados nele. Dá para ligar vários celulares (e navegadores) ao mesmo computador.

### 14.4 No dia a dia

![No dia a dia: novidade vinda do computador, computador fora do alcance e código trocado no programa](manual_assets/18_web_computador_uso.png)

**No celular**, funciona como na sincronização pelo Google Drive (seção 13.2): cada alteração vai para o computador em cerca de 2 segundos, e o app confere se há novidades ao abrir, ao voltar para ele e a cada 15 segundos (aviso: *"1 lançamento novo vindo do computador"*). O indicador do topo ganha um 🖥️ e, embaixo do nome do app, aparece o **nome do computador**:

| Indicador | Significado |
|---|---|
| 🖥️ **Sincronizado** | Tudo em dia com o computador |
| 🖥️ **Enviando…** | Mandando as últimas alterações |
| 🖥️ **Sem conexão** ou **Aguardando o computador** | O computador está desligado (ou dormindo), o programa está fechado, ou o Tailscale está desligado no celular. Pode continuar usando: as alterações ficam guardadas e vão quando ele voltar |
| 🖥️ **Código novo** | O código foi trocado no programa (**Novo código**). Toque em **Digitar o código** e digite o código novo — o endereço já vem preenchido |
| 🖥️ **Erro** | Algo impediu a sincronização; a explicação aparece em Configurações |

**No programa do computador:**

- o que chega do celular aparece **na hora**: a tela se atualiza sozinha e a barra de baixo avisa *"Dados atualizados às HH:MM: vieram do celular."* (se houver uma janela aberta, ele espera você fechá-la);
- o quadro **Celular** mostra o **Último contato** (ex.: *iPhone às 19:06:12*);
- o que você lança no programa chega ao celular na próxima conferência do app.

**Quando os dois mexem ao mesmo tempo**, vale o mesmo da seção 13.3: o app junta as alterações lançamento por lançamento e, se o **mesmo** lançamento foi alterado nos dois, fica a alteração feita no celular. O programa só aceita o arquivo do celular se ele partiu da versão que está no computador naquele momento; se o computador gravou algo no meio do caminho, o celular junta de novo antes de mandar — nada do computador se perde. Aqui não existem "cópias de conflito".

### 14.5 Segurança e privacidade

- **Só os seus aparelhos chegam ao computador.** O endereço `…ts.net` só funciona para aparelhos conectados à **sua** conta Tailscale; para o resto da internet, ele não existe. E, mesmo dentro da sua rede, cada aparelho precisa do **código de pareamento**. Depois de 20 tentativas com o código errado em 10 minutos, o programa recusa novas tentativas por alguns minutos.
- **Conexão criptografada:** HTTPS, dentro da rede criptografada do Tailscale. O arquivo vai do celular para o computador sem passar por nenhuma nuvem; o Tailscale organiza o caminho entre os aparelhos, mas não recebe o conteúdo.
- **O programa só aceita um `dados.db` inteiro e válido:** um arquivo danificado, ou que não é do Fluxo de Caixa, é recusado.
- **Base protegida com senha** (seção 9.2): o arquivo que vai e vem já sai embaralhado. Com a base protegida, o programa recusa um arquivo sem a proteção — por exemplo, de uma versão web antiga, com o aviso *"…o arquivo veio sem a proteção. Atualize a versão web e tente de novo."* — e um arquivo protegido com outra senha.
- **Cópia de segurança automática:** antes de gravar o que veio do celular, o programa guarda uma cópia do `dados.db` na pasta **backups** (ao lado do arquivo), com o nome `antes_do_celular_AAAAMMDD_HHMMSS.db` — uma vez por dia e **sempre** que o arquivo do celular vier com muito menos lançamentos (por exemplo, depois de uma exclusão em massa). Ficam as 5 mais recentes.
- **O código vazou ou o celular foi perdido?** Clique em **Novo código**: os aparelhos pareados param de sincronizar até receberem o código novo. Também dá para tirar o celular da sua conta no painel do Tailscale (**login.tailscale.com**).
- **Bom saber:** o nome do computador aparece no endereço (`meu-pc.…ts.net`) e, por causa do certificado HTTPS, fica registrado em listas públicas de certificados — só o nome, nunca os dados. Se preferir, dê ao computador um nome neutro no painel do Tailscale antes de ligar a opção.

### 14.6 Desligar e outras ações

| Ação | O que acontece |
|---|---|
| **Desmarcar "Permitir que o celular sincronize"** (programa) | O programa para de atender e o endereço sai do ar. Os celulares ficam em **Sem conexão**, guardando as alterações |
| **Novo código** (programa) | Os aparelhos pareados passam a pedir o código novo (**Digitar o código**) |
| **Trocar de banco** em Configurações → Banco de Dados (programa) | O celular avisa que o programa passou a usar outro `dados.db`: toque em **📂 Usar o dados.db do computador** — se o celular tiver lançamentos que não estão no arquivo novo, ele pergunta se quer juntar |
| **Desconectar do computador** (celular, Configurações) | Os dados continuam no celular, mas param de ir para o computador. Para ligar de novo, o endereço já vem preenchido |
| **☁️ Trocar para o Google Drive** (celular, Configurações) | Passa a sincronizar pelo Google Drive (seção 13): o app vai ao Google para você entrar e depois mostra o `dados.db` para escolher. A conexão com o computador só é desfeita quando o login dá certo: se você cancelar, continua tudo como estava |
| **Arquivo → Abrir dados.db**, planilha com **Substituir tudo**, **Apagar todos os dados** e **Esqueci a senha** (celular) | Como no Google Drive (seção 13.4): o que substitui os dados do celular vale também para o arquivo do computador; apagar os dados do aparelho desliga a sincronização sem mexer no computador |

> **Dá para usar o Google Drive junto?** Cada aparelho usa um caminho de cada vez (para mudar de caminho, use o botão **Trocar para…** do quadro de Sincronização). O programa pode até usar um `dados.db` que está na pasta do Google Drive, mas com o Tailscale isso não é necessário: o arquivo pode ficar em qualquer pasta do computador.

> **Continue fazendo cópias de segurança** (seções 9.3 e 11): a sincronização copia também os enganos.

---

## 15. Perguntas frequentes e dicas

**"Esqueci a senha da base protegida."**
No computador, na janela que pede a senha, clique em **Esqueci a senha**, digite a chave de recuperação e escolha uma senha nova (seção 9.2). No celular, toque em **Esqueci a senha (usar a chave de recuperação)**, digite a chave e depois escolha uma senha nova em **Configurações → Trocar a senha** (com o Tailscale, no programa do computador; seção 12.7). Sem a senha e sem a chave, não há como abrir a base — nem as cópias de backup feitas com a proteção ligada.

**"Protegi a base com senha e o celular parou de sincronizar."**
Atualize a versão web: feche o app e abra de novo (a versão aparece no fim das Configurações e precisa ser a 0.8.0 ou mais nova). Depois disso, ela pede a mesma senha do computador (seção 12.7).

**"Protegi a base no celular e o programa do computador deu erro."**
Com a base numa pasta do Google Drive, o programa precisa ser a versão 1.09 ou mais nova. As mais antigas não abrem a base protegida, mas também não mexem no arquivo. Instale a versão nova e abra o programa: ele pede a mesma senha do celular (seção 9.2).

**"Lancei um gasto com o sinal errado (positivo em vez de negativo) e agora os totais estão errados."**
Vá até a aba Dados, encontre o lançamento na tabela (use os filtros para achar mais rápido), clique nele para carregá-lo no formulário, corrija o Valor e clique em "Atualizar".

**"Tenho 20 lançamentos parecidos para cadastrar (ex: indo às compras várias vezes no mês). Como faço mais rápido?"**
Cadastre o primeiro normalmente. Para os próximos, use o botão "Limpar" — ele já vai preencher Data/Categoria/Sub-Categoria/Transação como o último lançamento, só ajuste a Data (se for outro dia), a Descrição e o Valor.

**"Quero copiar um lançamento exatamente igual a outro, só mudando a data (ex: o mesmo aluguel todo mês)."**
Selecione o lançamento na tabela e clique em "Duplicar Selecionado" — ele copia tudo, inclusive Descrição e Valor. Ajuste a Data e clique em "Salvar".

**"Quero ver só as despesas, sem a Renda aparecendo na Tabela Dinâmica."**
Use o filtro "Valores: Somente negativos" na seção "Filtros de Relatório", ou, se quiser excluir especificamente a categoria "Renda" mas manter a opção de ver tudo, use "Mostrar itens ▼" ao lado da Linha 1 e desmarque "Renda".

**"Por que a coluna Total Geral mudou quando troquei o 'Agregar' de sum para mean?"**
Isso é esperado e correto: quando você pede a média (ou mínimo/máximo/contagem), o Total Geral também passa a mostrar essa mesma métrica aplicada sobre o total de registros, e não mais a soma. Veja a seção 5.2.

**"Importei uma base muito grande (milhares de linhas) e o programa ficou mais lento para inserir/excluir."**
Isso é normal em bases muito grandes, mas o programa já é otimizado para atualizar só a linha afetada em vez de recarregar tudo a cada inclusão/exclusão. Se notar lentidão extrema, considere arquivar lançamentos muito antigos exportando-os para uma planilha e depois excluindo-os do banco ativo.

**"Posso usar o programa para mais de uma pessoa/empresa?"**
Sim. A forma mais simples ainda é ter uma cópia da pasta do programa para cada perfil (cada cópia com seu próprio `dados.db`). Mas agora também é possível manter vários arquivos `.db` e alternar entre eles na aba **Configurações → Banco de Dados → Procurar...**, sem precisar de cópias separadas do programa.

**"O 'Buscar no banco' consegue mexer no meu dinheiro?"**
Não. O programa só **lê** o extrato. A autorização que você deu no app do banco é de **compartilhamento de dados** (contas e lançamentos); um pagamento pelo Open Finance precisaria de outra autorização, dada no app do banco a cada pagamento — e o programa não faz nada disso. Você pode cancelar o compartilhamento a qualquer hora, no app do banco ou no Pluggy Passport.

**"Busquei no banco e não veio o lançamento de hoje."**
O Pluggy atualiza os dados do banco de tempos em tempos, e não a cada busca; e o que o banco ainda não confirmou (pendente) fica para a próxima busca. Tente de novo no dia seguinte: o que já foi trazido não se repete.

**"Esqueci a senha de acesso ao programa, e agora?"**
Não existe recuperação automática de senha. É necessário abrir o arquivo `config.json` (na mesma pasta do programa) e remover manualmente a chave `"auth"`, ou pedir ajuda a quem instalou o programa para você.
Na **versão web**, a tela de senha tem **Esqueci a senha**, que apaga os dados daquele aparelho para você recomeçar a partir de uma cópia (seção 12.5).

**"Lancei uns gastos no celular e eles não aparecem no computador."**
Sem a sincronização ligada, é assim mesmo: cada aparelho tem a sua base. Ligue a **sincronização** — pelo Google Drive (seção 13) ou direto com o computador, pelo Tailscale (seção 14) — ou leve o arquivo `dados.db` pela aba **Arquivo** da versão web (seção 12.2).
Com a sincronização pelo **Tailscale**, veja a próxima pergunta. Com a sincronização pelo **Google Drive**, confira:

- no programa do computador, em **Configurações → Banco de Dados**, o caminho deve começar com `G:\Meu Drive\Fluxo de Caixa\` — se apontar para outra pasta, o programa está usando outra base;
- o **Google Drive para computador** precisa estar aberto e conectado (ícone na barra de tarefas, perto do relógio);
- o Google Drive para computador pode levar até um minuto (às vezes mais) para trazer a novidade; o programa atualiza a tela sozinho assim que ela chega.

**"No celular aparece 'Sem conexão com o computador' (ou 'Aguardando o computador')."**
Confira, nesta ordem:

- o computador está ligado e **não está dormindo** (em suspensão, ele não responde — nas opções de energia do Windows dá para evitar que ele durma enquanto está na tomada);
- o programa está aberto, com **Permitir que o celular sincronize** marcado e a Situação em **✅ Pronto**;
- o **Tailscale está ligado** (Connected) no celular e no computador, com a mesma conta;
- **teste rápido:** abra o endereço do computador no navegador do celular. Se aparecer *"O celular chegou ao computador pelo Tailscale"*, o caminho está bom e o problema está no app (toque em **🔄 Sincronizar agora**); se não abrir, o problema está no Tailscale ou no computador.

Enquanto isso, pode continuar lançando no celular: nada se perde.

**"A sincronização pelo Tailscale funciona fora de casa, no 4G/5G?"**
Funciona: o Tailscale liga o celular ao computador de qualquer rede, desde que o computador esteja ligado, com internet e com o programa aberto.

**"Não aparece a opção 'Conectar ao computador (Tailscale)' (ou 'Conectar ao Google Drive')."**
Os botões de conectar só aparecem quando a sincronização está desligada. Se ela já está ligada por um caminho, o quadro **Sincronização** mostra, no lugar, o botão para trocar para o outro: **🖥️ Trocar para o computador (Tailscale)** ou **☁️ Trocar para o Google Drive**.

**"Apareceu 'Código novo' no topo do app."**
O código de pareamento foi trocado no programa do computador (**Novo código**). Toque em **Digitar o código** e digite o código que aparece agora no programa, em **Configurações → Celular**.

**"No celular, a janela 'Escolha o dados.db' aparece vazia."**
Confira se você entrou com a **mesma conta Google** usada no computador. Lembre também que o app só enxerga o `dados.db` que **ele mesmo** criou (seção 13.1): um arquivo copiado para o Drive pelo computador não aparece. Nesse caso, abra esse arquivo na versão web (**Arquivo → Abrir dados.db**) e use **➕ Criar o dados.db no Google Drive**.

**"Apareceu 'Entrar de novo' no topo do app."**
O Google pediu para confirmar a sua conta. Toque em **Entrar** e escolha a conta: o app volta sozinho e envia o que estiver pendente. Nada se perde enquanto isso — as alterações ficam guardadas no aparelho.

**"O navegador mostrou a tela vermelha 'Site perigoso' ao abrir a versão web."**
É um aviso indevido do Google, que às vezes marca endereços `github.io` por engano. O app não pede senhas de banco nem dados de cartão: o único login é o do próprio Google, para o Drive. Para entrar mesmo assim, toque em **Detalhes** (ou **Saiba mais**) e depois em **acessar este site não seguro**. Quem publica o app pede ao Google a revisão do aviso (veja o [Guia técnico da versão web](https://github.com/psrs2000/Fluxo-de-Caixa/blob/main/GUIA_TECNICO_WEB.md)).

**"No iPhone não aparece o botão para instalar o app."**
No iPhone nenhum site pode mostrar esse botão. Instale pelo Safari: **Compartilhar → Adicionar à Tela de Início** (seção 12.1).

---

## 16. Glossário rápido

| Termo | Significado |
|---|---|
| **Categoria** | O grupo principal de um lançamento (ex: Moradia, Alimentação, Renda) |
| **Sub-Categoria** | Um detalhamento dentro da Categoria (ex: dentro de Moradia: Aluguel, Energia, Água) |
| **Transação** | A forma como o dinheiro entrou ou saiu (ex: Cartão de Crédito, Débito, Transferência) |
| **Tabela Dinâmica / Pivot Table** | Uma tabela que cruza e resume dados automaticamente, agrupando por dimensões escolhidas por você |
| **Agregação** | A operação matemática usada para resumir um grupo de valores: soma, média, mínimo, máximo ou contagem |
| **Subtotal** | O total parcial de um grupo (ex: o total de tudo dentro da categoria "Alimentação") |
| **Total Geral** | O total de absolutamente todos os lançamentos considerados na análise |
| **Dashboard** | Painel visual de resumo, com indicadores e tabelas resumidas, para uma visão rápida |
| **Exportar** | Gerar um arquivo (Excel ou CSV) com os dados que estão sendo exibidos na tela |
| **Importar** | Trazer dados de um arquivo externo (Excel ou CSV) para dentro do programa |
| **Open Finance** | O sistema do Banco Central em que você autoriza um serviço a ler os dados da sua conta no banco (saldo e extrato) |
| **Pluggy Passport** | O serviço que conecta as suas contas pelo Open Finance e as entrega ao programa, no **Buscar no banco** — grátis para as suas próprias contas |
| **Média por período** | Soma de tudo no intervalo dividida pela quantidade de meses (ou anos) do intervalo, medida pelos dias corridos — o valor típico por mês/ano |
| **Backup** | Uma cópia de segurança do banco de dados, guardada em outro local |
| **Base protegida** | O `dados.db` gravado embaralhado (criptografia AES-256): só abre com a senha ou com a chave de recuperação, mesmo numa pasta da nuvem |
| **Chave de recuperação** | As 30 letras e números mostrados ao proteger a base, que abrem a base se você esquecer a senha |
| **Versão web** | O Fluxo de Caixa rodando no navegador (celular ou computador), com os dados guardados no próprio aparelho (e, com a sincronização ligada, também no seu Google Drive ou no seu computador) |
| **App instalado** | A versão web com ícone na tela, abrindo como aplicativo e funcionando sem internet |
| **Sincronização** | Usar o mesmo `dados.db` em vários aparelhos ao mesmo tempo — guardado no seu Google Drive, ou no próprio computador, pelo Tailscale: o que muda em um aparece nos outros |
| **Google Drive para computador** | O aplicativo do Google que mantém uma pasta do computador (a unidade `G:`) igual ao seu Google Drive na nuvem |
| **Cópia de conflito** | Uma segunda versão do arquivo que a nuvem guarda quando ele foi alterado em dois lugares ao mesmo tempo sem conexão (ex.: `dados (1).db`) |
| **Tailscale** | Aplicativo que cria uma rede particular e criptografada entre os seus aparelhos, para o celular alcançar o computador de qualquer lugar |
| **Código de pareamento** | O código de 8 letras e números (ex.: `K7QM-3XPA`) mostrado no programa, que cada celular digita uma vez para poder sincronizar com o computador |

---

*Este manual foi elaborado para acompanhar o programa Fluxo de Caixa. Em caso de dúvidas que não foram esclarecidas aqui, revise as seções correspondentes ou entre em contato com quem lhe forneceu o programa.*

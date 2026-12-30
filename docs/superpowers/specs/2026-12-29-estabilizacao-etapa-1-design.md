# Etapa 1: Estabilização — Design

**Data:** 2026-12-29
**Status:** Aprovado em 2026-12-29, com três ajustes (ver "Ajustes da aprovação")
**Migration nova:** `015_realtime_e_storage.sql`
**Depende de:** PR #10 (correção do login)

## Contexto e objetivo

O projeto ficou parado desde agosto de 2026. Na retomada, código e banco
estavam saudáveis, mas apareceram falhas que os testes não pegam, porque só
existem no navegador ou no Supabase. O login quebrado (PR #10) foi a primeira.

O objetivo é ter a operação básica funcionando de ponta a ponta (admin
adiciona e aprova um operador, abre o caixa, o operador vende, a gerência
acompanha) antes de seguir para a fatia 3 dos Contextos Hierárquicos.

## Ajustes da aprovação

1. **Envio de imagens de evento só para a gerência.** A política atual de
   `eventos-imagens` aceita qualquer usuário logado. A migration 015 a troca por
   uma exclusiva de `MASTER_ADMIN` ativo (item 7).
2. **"Esqueci minha senha" adiado** para a etapa de publicação, porque depende de
   SMTP próprio e do endereço final do site (item 4).
3. **Operador recusado pode ser adicionado de novo** (decisão técnica do plano).
   Hoje ele some da lista, mas readicioná-lo responde "já faz parte da equipe".

## Escopo

### 1. Atualização ao vivo

**Operador.** A tabela `caixas` não está na publicação `supabase_realtime`,
embora o script 005 a inclua. O operador só vê o caixa aberto se recarregar a
página. A migration recoloca a tabela, verificando antes se ela já está lá.

**Admin.** O painel "Recolhimento Recomendado" escuta inserções em `vendas`,
mas a tabela tem RLS sem nenhuma política de leitura, e o Realtime só entrega
linhas que o usuário pode ler.

| Abordagem | Prós | Contras |
|---|---|---|
| **Política de leitura para `MASTER_ADMIN` em `vendas`** (recomendada) | Só banco, sem mudar o front | Admin passa a poder ler `vendas` direto pelo Supabase |
| Consulta periódica no front | Não mexe no banco | Atraso e requisições constantes |
| Back-end publica um aviso a cada venda | Não expõe linhas | Exige guardar uma chave de serviço no back-end |

O admin já lê as mesmas vendas agregadas pela API, então a política não revela
nada novo a esse perfil. Ela exige `perfil_acesso = 'MASTER_ADMIN'` e
`ativo = true`. Operadores continuam sem leitura direta.

### 2. Aprovar operador pela tela

Hoje a **única** forma de aprovar alguém é o link do e-mail "Aprovar Peão",
que depende de um túnel temporário já desatualizado. Na prática, ninguém novo
consegue ser aprovado.

| Abordagem | Prós | Contras |
|---|---|---|
| **Botões "Aprovar" e "Recusar" em Gerenciamento de Equipe** (recomendada) | Funciona sem e-mail nem endereço público | Mais dois endpoints |
| Só consertar o webhook com um novo túnel | Nada de código | Quebra de novo a cada reinício do túnel |

Novos endpoints, exclusivos de `MASTER_ADMIN`:
`PUT /api/eventos/{eventoId}/equipe/{id}/aprovar` e `.../recusar`. O perfil
precisa pertencer ao evento da URL. Recusar é ação nova também na entidade
(hoje só existe `aprovar()`). Um operador recusado sai da lista, como já
acontece hoje. A regra inegociável nº 5 não muda: a aprovação continua
obrigatória, por evento e feita pela gerência. O e-mail passa a ser um segundo
caminho, religado quando houver endereço público (etapa de publicação).

### 3. SOS confere o dono do caixa

`SosAlertaService.registrar` aceita qualquer `caixaId`. Passa a seguir a regra
de `VendaService`: caixa de outro operador responde 403 e caixa fechado, 409.
`MASTER_ADMIN` continua liberado.

O saldo gravado passa a ser calculado no servidor, em vez de aceito do
navegador. O campo continua no request, ignorado, para não quebrar o front.

Se a API recusar o SOS (403 ou 409), o front não envia o aviso ao vivo. Se a
API estiver fora do ar, continua enviando, como hoje.

**Limitação que permanece:** o canal ao vivo `arena-sos` é público. Quem tiver
a chave pública do front pode forjar um aviso nele. Fechar isso exige canais
privados do Supabase e fica para a fatia 3, que já vai separar o canal por
evento.

### 4. "Esqueci minha senha" (adiado para a etapa de publicação)

Link na tela de login, envio pelo Supabase Auth e página nova
`/redefinir-senha`. A resposta é sempre a mesma, exista ou não o e-mail.

Depende de configuração manual no painel do Supabase: SMTP próprio (o Gmail
com senha de app) e o endereço de retorno liberado. Sem SMTP próprio, o envio
padrão do Supabase não serve para os operadores, por ser restrito e limitado.

### 5. Dependências do front

`npm audit fix` resolve 9 dos 11 alertas sem quebra de versão, incluindo os
dois que vão para produção (React Router). Restam `vite` e `esbuild`, usados só
em desenvolvimento. O `npm audit` sugere o Vite 8, mas a versão 6.4.6 já está
fora da faixa afetada e é aceita pelo plugin do React atual, então basta subir
do 5 para o 6. A troca fica em commit separado, mantida só se o build e o teste
de login passarem.

### 6. CI e teste de login

GitHub Actions em todo PR e na `main`, com três jobs paralelos:

- back-end: `./mvnw verify`;
- front-end: `npm ci` e `npm run build`;
- login no navegador: Playwright com respostas do Supabase simuladas, sem
  segredos. Cobre os seis cenários usados no PR #10.

### 7. Script do Storage

O bucket `eventos-imagens` e suas duas políticas existem no Supabase, mas em
nenhum script do repositório. A migration 015 os registra, para um banco novo
nascer completo. No banco atual, a única mudança é a política de envio, que
passa a exigir `MASTER_ADMIN` ativo.

## Fora de escopo

- Filtrar leituras por evento (fatia 3).
- Publicação, endereço público, webhook do e-mail e "Esqueci minha senha".
- Canal de SOS privado (fatia 3).
- Limpeza dos dados de teste (2 eventos e contas de exemplo).

## Critérios de aceite

- Admin abre um caixa e a tela do operador muda sem recarregar.
- Uma venda em dinheiro que passa do limite aparece em "Recolhimento
  Recomendado" sem recarregar.
- Um operador não consegue ler `vendas` direto pelo Supabase.
- Admin adiciona e aprova um operador só pela interface, e ele entra.
- SOS com o caixa de outro operador responde 403.
- Um operador logado não consegue enviar arquivo para `eventos-imagens`.
- Um operador recusado pode ser adicionado de novo ao mesmo evento.
- Nenhum alerta do `npm audit` nas dependências de produção.
- CI verde no PR.

## Entrega

Dois PRs pequenos, nesta ordem:

1. **CI:** Maven Wrapper, dependências, CI e teste de login.
2. **Operação ao vivo:** migration 015, SOS e aprovação pela tela.

A migration é aplicada no Supabase só depois de revisada no PR 2. Cada regra
nova do back-end nasce com teste.

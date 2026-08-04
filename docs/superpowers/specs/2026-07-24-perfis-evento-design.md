# Contextos Hierárquicos — Fatia 1: Perfil Operacional por Evento — Design

**Data:** 2026-07-24
**Status:** Aprovado para planejamento
**Migration nova:** `013_perfis_evento.sql`

## Contexto e objetivo

Primeira fatia do módulo "Contextos Hierárquicos" (Empresa → Evento →
Centro de Operações, ver CLAUDE.md). Hoje `perfis_funcionarios` mistura
**identidade global** (nome, e-mail, foto — não muda por evento) com
**dado operacional** (cargo, área de trabalho, aprovação da gerência,
limites de numerário — que deveriam ser por evento, não compartilhados).
Esta fatia separa essas duas coisas em tabelas distintas, sem tocar em
`Caixa`, rotas ou RBAC — isso vem nas fatias seguintes.

## Decisões de arquitetura (confirmadas com o usuário)

1. **Sem backfill.** Ambiente ainda de teste — os dados atuais de
   `cargo`/`status_aprovacao`/`area_trabalho`/limites em
   `perfis_funcionarios` são descartados (colunas dropadas), não migrados
   pra um "evento legado". Todo mundo precisa ser re-adicionado a um
   evento do zero pelo Admin depois desta entrega.
2. **`perfil_acesso` (MASTER_ADMIN/OPERADOR) continua global**, em
   `perfis_funcionarios`. RBAC não muda nada — `SupabaseJwtAuthenticationConverter`
   e todo `@PreAuthorize` seguem idênticos, resolvidos uma vez por token,
   sem depender de `eventoId`. Essa foi a decisão que manteve esta fatia
   pequena — variar `perfil_acesso` por evento exigiria redesenhar toda a
   validação de segurança pra considerar o `eventoId` da rota em cada
   checagem, escopo bem maior, adiado até haver necessidade real.
3. **Admin adiciona, ninguém se autoinscreve num evento.** O cadastro
   público (`AuthPage`) cria só a identidade global — nome, e-mail, senha,
   foto — sem escolher área/cargo/evento. Pra alguém entrar na equipe de
   um evento específico, o Admin usa uma tela nova ("Adicionar à Equipe")
   de dentro do Centro de Operações daquele evento.
4. **O gatilho de aprovação muda de lugar.** Hoje o Database Webhook do
   Supabase dispara em `INSERT` de `perfis_funcionarios` (cadastro
   público). Como `status_aprovacao` sai dessa tabela, o webhook passa a
   disparar em `INSERT` de `perfis_evento` (quando o Admin adiciona
   alguém a um evento) — sem isso, a aprovação nunca dispararia pra
   ninguém. Regra inegociável nº 5 (aprovação obrigatória) continua
   valendo, só que o "obrigatória pra quê" vira "obrigatória pra acessar
   o Centro de Operações daquele evento", não mais "pra acessar o sistema".
5. **`ativo` existe nos dois níveis, com significados diferentes.**
   `perfis_funcionarios.ativo` = conta banida da plataforma inteira
   (kill-switch global, já existia). `perfis_evento.ativo` = removido
   *daquele evento* especificamente, sem afetar outros eventos nem a
   conta em si — mesmo padrão de soft-delete já usado em `Produto`.

## Adendo pós-implementação (2026-07-30) — deadlock de bootstrap

A verificação ponta a ponta contra o banco real expôs um furo que nenhum
teste unitário nem o code review pegaram: com **0 eventos e 0
`perfis_evento`** (ambiente novo, ou o ambiente de dev depois desta
migration), o `MASTER_ADMIN` ficava **sem role nenhuma** — 403 em tudo.
A circularidade: o gate exige "aprovado em algum evento", mas criar
evento e aprovar perfil exigem `MASTER_ADMIN`.

**Decisão do PO:** perfis administrativos **não passam pelo gate por
evento** — são autorizados pelo `perfil_acesso` global (Nível 1 —
Empresa). Quem cadastra e aprova peão é a gerência; ela não se
autoaprova. Um admin é autorizado por **outro admin** no cadastro (feature
própria, ver "Operador Max" no Backlog Estratégico do CLAUDE.md).

Aplicado nos três pontos que precisam concordar (o review já havia
alertado que eles não podem divergir):
1. `SupabaseJwtAuthenticationConverter` (RBAC do back-end);
2. `PerfilEventoService.listarResumoGlobal` (telas globais);
3. `lib/auth.tsx` (gate de login do front).

A decisão nº 2 abaixo (`perfil_acesso` continua global) **não muda** — o
que mudou foi só quem passa pelo gate de aprovação. Revisa a regra
inegociável nº 5 do CLAUDE.md, que agora carrega essa exceção explícita.

## Modelo de dados

Migration `013_perfis_evento.sql`:

```sql
-- Fase 1 dos Contextos Hierárquicos: separa a identidade global (auth-linked)
-- do perfil operacional por evento. Nenhum dado operacional (area_trabalho,
-- cargo, aprovacao, limites de numerario) e mais compartilhado entre eventos.
-- Decisao do PO: sem backfill - ambiente ainda de teste, dados atuais de
-- cargo/status_aprovacao/area_trabalho/limites em perfis_funcionarios sao
-- descartados. Executar DEPOIS de 012_eventos.sql.

create table if not exists public.perfis_evento (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos (id),
  funcionario_id uuid not null references public.perfis_funcionarios (id),
  cargo varchar(20) not null
    check (cargo in ('ADMIN','SUPERVISOR','CAIXA','GARCOM','PORTARIA')),
  area_trabalho varchar(60),
  status_aprovacao varchar(10) not null default 'PENDENTE'
    check (status_aprovacao in ('PENDENTE','APROVADO','REJEITADO')),
  limite_atencao numeric(12,2) not null default 5000.00 check (limite_atencao >= 0),
  limite_critico numeric(12,2) not null default 10000.00 check (limite_critico >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint ux_perfil_evento_funcionario unique (evento_id, funcionario_id)
);

create index if not exists ix_perfis_evento_evento on public.perfis_evento (evento_id);

alter table public.perfis_evento enable row level security;
-- Sem policies de escrita: acesso só via backend Java, mesmo padrão de sempre.

-- Leitura do próprio status: o front-end consulta isto DIRETO no Supabase
-- (lib/auth.tsx, mesmo padrão já usado em perfis_funcionarios desde a
-- migration 002) para decidir se a pessoa já pode entrar no dashboard —
-- sem esta policy, o login trava para todo mundo (RLS bloqueia tudo por
-- padrão quando habilitado sem nenhuma policy de select).
drop policy if exists "funcionario le os proprios perfis de evento" on public.perfis_evento;
create policy "funcionario le os proprios perfis de evento"
  on public.perfis_evento
  for select
  to authenticated
  using ((select auth.uid()) = funcionario_id);

comment on table public.perfis_evento is
    'Perfil operacional de um funcionário DENTRO de um evento específico — cargo, área, aprovação e limites de numerário não são mais compartilhados entre eventos (Contextos Hierárquicos, fatia 1)';

-- ---------------------------------------------------------------------------
-- perfis_funcionarios encolhe para identidade global (sem backfill).
-- ---------------------------------------------------------------------------

alter table public.perfis_funcionarios
  drop column if exists cargo,
  drop column if exists status_aprovacao,
  drop column if exists area_trabalho,
  drop column if exists limite_atencao,
  drop column if exists limite_critico;

-- Trigger de criação do perfil simplifica: só identidade (nome/e-mail/foto).
-- perfil_acesso continua global, resolvido pelo default da coluna (OPERADOR).
create or replace function public.criar_perfil_funcionario()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.perfis_funcionarios (id, nome_completo, email, foto_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    new.raw_user_meta_data ->> 'foto_url'
  );
  return new;
end;
$$;
```

**Reconfiguração manual no Supabase Dashboard (fora do código):** o
Database Webhook existente ("novo cadastro") precisa trocar a tabela
observada de `perfis_funcionarios` para `perfis_evento` — sem isso, o
webhook simplesmente para de disparar (a tabela que ele observava não
recebe mais o dado que ele espera).

## Backend

- **`PerfilEvento`** (entidade nova, mesmo padrão de `Produto`/`Evento`):
  `id`, `eventoId`, `funcionarioId`, `cargo`, `areaTrabalho`,
  `statusAprovacao`, `limiteAtencao`, `limiteCritico`, `ativo`,
  `criadoEm`/`atualizadoEm`.
- **`PerfilFuncionario`** perde os getters/setters/colunas de `cargo`,
  `statusAprovacao`, `areaTrabalho`, `limiteAtencao`, `limiteCritico`.
- **`PerfilEventoRepository`**: busca por `eventoId`, por
  `(eventoId, funcionarioId)`, por `funcionarioId` (pra listar em quais
  eventos uma pessoa está).
- **`PerfilEventoService`**: `adicionarAEquipe(eventoId, funcionarioId,
  cargo, areaTrabalho)` (cria `PENDENTE`), `aprovar(id)`, `rejeitar(id)`,
  `listarPorEvento(eventoId)`, `atualizarLimites(id, ...)`.
- **`PerfilEventoController`** (`/api/eventos/{eventoId}/equipe`), tudo
  `hasRole('MASTER_ADMIN')` exceto o próprio funcionário consultar seu
  status no evento (`GET .../equipe/meu`).
- **`AprovacaoTokenService`/`AprovacaoController`**: o token HMAC do
  e-mail "Aprovar Peão" passa a identificar o **`perfilEventoId`** (não
  mais só o `funcionarioId`) — é o `perfilEventoId` que tem o
  `status_aprovacao` a mudar.
- **`WebhookController`**: passa a esperar `payload.table() ==
  "perfis_evento"`; extrai `evento_id`/`funcionario_id` do registro pra
  montar o link de aprovação e buscar nome/e-mail/foto via
  `PerfilFuncionarioRepository`.

## Frontend (minha parte)

- **`lib/auth.tsx`** — `buscarPerfil` hoje lê `status_aprovacao` direto de
  `perfis_funcionarios`. Passa a consultar `perfis_evento` (mesmo cliente
  Supabase direto, sem passar pelo backend Java): agrega para `APROVADO`
  se a pessoa está aprovada em **qualquer** evento, `PENDENTE` se não há
  nenhum aprovado (inclui o caso de zero `perfis_evento` — identidade
  criada mas ainda não adicionada a nenhum evento), `REJEITADO` só se
  todos os registros existentes forem rejeição. Sem nenhuma tela de
  seleção de evento ainda (isso é fatia 4+), "aprovado em algum evento"
  é o equivalente mais próximo do antigo gate global — `ProtectedRoute`
  e `AuthPage` continuam checando só `statusAprovacao === "APROVADO"`,
  sem nenhuma mudança nelas.
- **`AuthPage.tsx`** — Cadastro perde o campo "Área de Trabalho" (select),
  mantém Nome completo/E-mail/Senha/Confirmar senha/Foto. `signUp`
  `options.data` não envia mais `area_trabalho`.
- **Tela nova "Adicionar à Equipe"** (dentro do Centro de Operações de um
  evento — a rota exata depende de onde a fatia 2+ colocar o Centro de
  Operações; por ora, pode nascer em `/admin-dashboard/equipe` mesmo,
  sem `eventoId` na URL ainda): busca identidade existente por e-mail,
  define cargo/área/limites, confirma → cria o `PerfilEvento` `PENDENTE`.

## Fora de escopo desta fatia

- `evento_id` em `Caixa` (fatia 2).
- Qualquer filtro de endpoint operacional por `eventoId` (fatia 3).
- Rotas aninhadas `/admin-dashboard/eventos/:eventoId/*` (fatia 4).
- Workspace de Eventos, Centro de Operações por evento, Sidebar em duas
  camadas (fatias 5–7).
- Qualquer variação de `perfil_acesso` por evento (decisão explícita:
  continua global).

## Critérios de aceite

- `perfis_funcionarios` só tem identidade + `perfil_acesso` global.
- `perfis_evento` existe, com unicidade `(evento_id, funcionario_id)`.
- Cadastro público não pede mais área de trabalho.
- Admin consegue adicionar uma identidade existente à equipe de um
  evento, definindo cargo/área/limites — nasce `PENDENTE`.
- E-mail de aprovação dispara na criação do `PerfilEvento`, não mais no
  cadastro público.
- RBAC (`SupabaseJwtAuthenticationConverter`, `@PreAuthorize`) inalterado.
- Nenhum módulo existente (Caixa, Sangria, SOS, Scorecard) quebra.
  **Decisão (confirmada com o usuário na fase de plano):** `CaixaService`
  passa a usar limiares fixos temporários (5000,00/10000,00 — os mesmos
  defaults de coluna de antes) em vez de ler `PerfilFuncionario`, e a
  snapshot de valor/hora do fechamento usa só o valor GLOBAL (sem
  override por área) — ambos até a fatia 2 dar `evento_id` a `Caixa` e
  permitir resolver o `PerfilEvento` certo. `Caixa` **não** ganha
  `evento_id` nesta fatia (mantém o "fora de escopo" abaixo). Consequência
  aceita: `GerenciamentoEquipe.tsx` (tela "Equipe do evento") precisa ser
  adaptada para listar/editar `PerfilEvento` em vez de `PerfilFuncionario`
  — como ainda não existe rota aninhada por evento, ganha um seletor de
  evento local (temporário, substituído pela navegação real na fatia 4+).

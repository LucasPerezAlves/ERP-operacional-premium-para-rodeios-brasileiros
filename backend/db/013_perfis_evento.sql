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
  constraint ux_perfil_evento_funcionario unique (evento_id, funcionario_id),
  constraint chk_perfil_evento_limites check (limite_critico >= limite_atencao)
);

create index if not exists ix_perfis_evento_evento on public.perfis_evento (evento_id);
-- A unique constraint acima indexa (evento_id, funcionario_id) com evento_id
-- como coluna líder, então não serve uma busca só por funcionario_id — que é
-- exatamente o que roda em toda requisição autenticada (RBAC, ver
-- SupabaseJwtAuthenticationConverter) e em toda leitura do front-end (RLS
-- abaixo). Sem este índice, ambas viram scan sequencial da tabela inteira.
create index if not exists ix_perfis_evento_funcionario on public.perfis_evento (funcionario_id);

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

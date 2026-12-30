-- Etapa 1 (estabilizacao): atualizacao ao vivo e imagens de evento.
-- Pode rodar mais de uma vez. Conferir com testes/015_verificacao.sql.
-- Executar DEPOIS de 014_caixa_evento.sql.

-- ---------------------------------------------------------------------------
-- 1. caixas volta para a publicacao do Realtime. O script 005 ja a incluia,
--    mas ela nao estava la: o operador so via o caixa aberto ao recarregar.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'caixas'
  ) then
    alter publication supabase_realtime add table public.caixas;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. vendas: a gerencia passa a ler. O Realtime so entrega linhas que o
--    usuario pode ler, e sem politica nenhuma "Recolhimento Recomendado"
--    nunca se atualizava. Operador continua sem leitura direta.
-- ---------------------------------------------------------------------------

drop policy if exists "gerencia le vendas" on public.vendas;
create policy "gerencia le vendas"
  on public.vendas for select
  to authenticated
  using (
    exists (
      select 1 from public.perfis_funcionarios p
      where p.id = (select auth.uid())
        and p.perfil_acesso = 'MASTER_ADMIN'
        and p.ativo
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Storage: registra o bucket das imagens de evento, criado a mao no
--    painel. O envio, antes aberto a qualquer usuario logado, passa a ser
--    exclusivo da gerencia ativa.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'eventos-imagens',
  'eventos-imagens',
  true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "leitura publica de imagens de evento" on storage.objects;
create policy "leitura publica de imagens de evento"
  on storage.objects for select
  to public
  using (bucket_id = 'eventos-imagens');

drop policy if exists "upload autenticado de imagens de evento" on storage.objects;
drop policy if exists "upload de imagens de evento pela gerencia" on storage.objects;
create policy "upload de imagens de evento pela gerencia"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'eventos-imagens'
    -- alias obrigatorio: storage.objects tambem tem uma coluna id
    and exists (
      select 1 from public.perfis_funcionarios p
      where p.id = (select auth.uid())
        and p.perfil_acesso = 'MASTER_ADMIN'
        and p.ativo
    )
  );

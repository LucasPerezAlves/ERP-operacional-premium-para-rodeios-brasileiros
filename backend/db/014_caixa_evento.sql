-- Fase 2 dos Contextos Hierarquicos: Caixa passa a pertencer a um evento.
-- Venda e Sangria continuam SEM evento_id proprio - herdam o escopo
-- transitivamente via caixa_id (CLAUDE.md, "Entidade Central: Evento").
-- Decisao do PO: sem backfill. Os caixas existentes sao dados de teste e
-- sao apagados, permitindo evento_id NOT NULL sem caso especial de orfao.
-- Executar DEPOIS de 013_perfis_evento.sql.

-- Ordem obrigatoria: dependentes primeiro, por causa das FKs.
delete from public.sos_alertas;
delete from public.sangrias;
delete from public.vendas;
delete from public.caixas;

alter table public.caixas
  add column evento_id uuid not null references public.eventos (id);

create index if not exists ix_caixas_evento on public.caixas (evento_id);

comment on column public.caixas.evento_id is
    'Evento ao qual este turno pertence. Venda e Sangria herdam o escopo transitivamente via caixa_id — nunca ganham evento_id proprio (Contextos Hierarquicos, fatia 2)';

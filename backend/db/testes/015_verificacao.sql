-- Verifica as regras da 015 sem deixar rastro: tudo acontece numa transacao
-- desfeita no final. Falha com "raise exception" na primeira regra quebrada.
-- Precisa de um MASTER_ADMIN, um OPERADOR sem caixa aberto e um evento.

begin;

do $$
declare
  v_admin    uuid;
  v_operador uuid;
  v_evento   uuid;
  v_caixa    uuid;
  v_vistas   integer;
begin
  select id into v_admin from public.perfis_funcionarios
    where perfil_acesso = 'MASTER_ADMIN' and ativo limit 1;
  -- Sem caixa aberto: so pode haver um por operador
  select p.id into v_operador from public.perfis_funcionarios p
    where p.perfil_acesso = 'OPERADOR' and p.ativo
      and not exists (select 1 from public.caixas c
                      where c.operador_id = p.id and c.status = 'ABERTO')
    limit 1;
  select id into v_evento from public.eventos limit 1;
  if v_admin is null or v_operador is null or v_evento is null then
    raise exception 'Faltam dados: preciso de um MASTER_ADMIN, um OPERADOR sem caixa aberto e um evento.';
  end if;

  -- Atualizacao ao vivo ------------------------------------------------------
  if (select count(*) from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename in ('caixas', 'vendas')) <> 2 then
    raise exception 'caixas e vendas precisam estar em supabase_realtime.';
  end if;

  insert into public.caixas (evento_id, operador_id, aberto_por_admin_id, saldo_inicial)
    values (v_evento, v_operador, v_admin, 0) returning id into v_caixa;
  insert into public.vendas (caixa_id, valor, forma_pagamento)
    values (v_caixa, 10, 'DINHEIRO');

  -- Gerencia ativa: le vendas e envia imagem de evento -----------------------
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_vistas from public.vendas where caixa_id = v_caixa;
  if v_vistas <> 1 then
    raise exception 'A gerencia deveria ler a venda, mas viu %.', v_vistas;
  end if;
  insert into storage.objects (bucket_id, name)
    values ('eventos-imagens', 'teste-015-gerencia.png');

  -- Operador, mesmo dono do caixa: nao le vendas nem envia imagem ------------
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_operador, 'role', 'authenticated')::text, true);
  select count(*) into v_vistas from public.vendas;
  if v_vistas <> 0 then
    raise exception 'O operador leu % venda(s) direto do banco.', v_vistas;
  end if;
  begin
    insert into storage.objects (bucket_id, name)
      values ('eventos-imagens', 'teste-015-operador.png');
    raise exception using errcode = 'P0015',
      message = 'O operador conseguiu enviar imagem de evento.';
  exception when insufficient_privilege then null;
  end;

  -- Gerencia desativada: perde os dois acessos -------------------------------
  perform set_config('role', 'none', true);
  update public.perfis_funcionarios set ativo = false where id = v_admin;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_vistas from public.vendas;
  if v_vistas <> 0 then
    raise exception 'Um admin desativado leu % venda(s).', v_vistas;
  end if;
  begin
    insert into storage.objects (bucket_id, name)
      values ('eventos-imagens', 'teste-015-desativado.png');
    raise exception using errcode = 'P0015',
      message = 'Um admin desativado conseguiu enviar imagem de evento.';
  exception when insufficient_privilege then null;
  end;

  perform set_config('role', 'none', true);
end;
$$;

rollback;

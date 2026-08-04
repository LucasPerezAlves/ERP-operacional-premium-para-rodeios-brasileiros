# Contextos Hierárquicos — Fatia 2: `Caixa` ganha `evento_id` — Design

**Data:** 2026-08-03
**Status:** Aprovado para planejamento
**Migration nova:** `014_caixa_evento.sql`
**Depende de:** fatia 1 (`perfis_evento`), já em `main`

## Contexto e objetivo

Segunda fatia do módulo "Contextos Hierárquicos". A fatia 1 tornou o perfil
operacional (cargo, área, aprovação, limites) específico por evento. Mas
`Caixa` — a raiz de toda a operação financeira — continuou global: não há
como dizer a qual rodeio um turno pertence.

Isso deixou duas dívidas **explicitamente marcadas no código** como "até a
fatia 2", porque só eram resolvíveis com `evento_id` no caixa:

1. `CaixaService.avaliarNivelAlerta` usa limiares fixos (5000/10000) em vez
   dos limites reais do operador. Efeito visível: o botão "Editar limites"
   em Gerenciamento de Equipe grava no banco e **não afeta alerta nenhum**.
2. O snapshot de valor/hora no fechamento resolve só o valor global,
   ignorando o override por área de trabalho.

Esta fatia fecha as duas e estabelece o escopo por evento na escrita. Os
**filtros de leitura** por evento são a fatia 3.

## Decisões (confirmadas com o usuário)

1. **Abertura vira rota aninhada:** `POST /api/eventos/{eventoId}/caixas/abrir`,
   seguindo o padrão que a fatia 1 estabeleceu em
   `/api/eventos/{eventoId}/equipe` e a Recomendação de Arquitetura nº 6
   (`eventoId` explícito na URL, nunca estado escondido). Descartadas:
   campo no body (foge do padrão recém-criado, vira retrabalho na fatia 3/4)
   e derivar do perfil do operador (quebra com pessoa em dois eventos —
   exatamente o que a fatia 1 passou a permitir — e é o "estado escondido"
   que a Recomendação nº 6 proíbe).
2. **Sem backfill:** os 8 caixas de teste (com 9 vendas, 3 sangrias e 1 SOS
   pendurados) são apagados. Permite `evento_id NOT NULL` desde o início,
   sem o caso especial de "caixa órfão" contaminando toda query por evento
   para sempre. Mesma decisão da fatia 1, coerente porque é tudo dado de
   teste, não operação real.
3. **Um caixa aberto por pessoa, global.** Mantém a regra atual: mesmo com
   dois eventos simultâneos, a pessoa só pode ter um caixa aberto no
   sistema inteiro. Reflete a realidade física e protege contra esquecer um
   turno aberto num evento anterior, com o dinheiro pendurado.
4. **As duas dívidas técnicas são quitadas nesta fatia.**

## Modelo de dados

Migration `014_caixa_evento.sql`:

```sql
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
```

## Backend

### `Caixa` (entidade)

Ganha `eventoId` — `nullable = false`, `updatable = false` (um caixa nunca
muda de evento). Construtor passa a
`Caixa(UUID eventoId, UUID operadorId, UUID abertoPorAdminId, BigDecimal saldoInicial)`.

### `CaixaService.abrir(UUID adminId, UUID eventoId, AberturaCaixaRequest request)`

Ganha o `eventoId` e três validações, nesta ordem:

1. **Evento existe?** Senão 404.
2. **O operador é da equipe DESTE evento?** Via
   `PerfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId)`
   (query que já existe desde a fatia 1), checando em Java
   `status_aprovacao = APROVADO` **e** `ativo = true`. Senão 422.
   > Validação nova, não presente hoje. Sem ela é possível escalar um caixa
   > do Rodeio de Lages para alguém que só pertence à equipe de Joinville.
   > Não é escopo extra: é a regra inegociável nº 5 finalmente aplicável ao
   > caixa, o que só passou a ser possível agora.
   >
   > O mesmo `PerfilEvento` carregado aqui é reaproveitado para os limiares
   > iniciais da resposta — evita uma segunda consulta idêntica no mesmo
   > fluxo de abertura.
3. **Já tem caixa aberto?** Continua a checagem global
   (`existsByOperadorIdAndStatus`), mas a mensagem passa a nomear **em qual
   evento** o caixa está aberto — um 409 genérico deixaria a gerência sem
   saber onde procurar o turno pendente.

`AberturaCaixaRequest` fica inalterado (`operadorId` + `saldoInicial`): o
evento vem da URL.

### `CaixaService.avaliarNivelAlerta` — quita a dívida nº 1

Assinatura muda de `(UUID operadorId, BigDecimal saldo)` para
`(Caixa caixa, BigDecimal saldo)` — o caixa carrega o par
`(eventoId, operadorId)` necessário para achar o `PerfilEvento` certo, e
passar o operador solto não bastaria.

Lê `limiteAtencao`/`limiteCritico` do `PerfilEvento` daquele par. **Fallback:**
se o perfil não existir (operador removido da equipe com o caixa ainda
aberto), usa os mesmos defaults de hoje (5000,00/10000,00) em vez de
estourar — um turno em andamento nunca pode quebrar por causa de uma
mudança de equipe.

As constantes `LIMITE_ATENCAO_PADRAO`/`LIMITE_CRITICO_PADRAO` deixam de ser
"temporárias" e passam a ser o fallback documentado.

### `CaixaService.fechar` — quita a dívida nº 2

Volta a resolver a área de trabalho do operador — agora do `PerfilEvento`
do par `(caixa.eventoId, caixa.operadorId)` — e a repassa para
`valorHoraService.resolverValorHoraEfetivoAgora(area)`, restaurando o
override por área. Mesmo fallback: sem perfil, resolve pelo valor global
(`null`), que é o comportamento atual.

### Call sites de `avaliarNivelAlerta`

São 4, todos precisam passar o `Caixa` em vez do `operadorId`:
`CaixaService.abrir` (o caixa recém-salvo), `CaixaService.fechar`,
`CaixaService.paraResponse` e `VendaService.registrar` — neste último o
`caixa` já está em mãos no método, é só trocar o argumento.

### `EventoCaixaController` (novo)

`@RequestMapping("/api/eventos/{eventoId}/caixas")`, espelhando o
`PerfilEventoController`. Único endpoint:
`POST /abrir`, `@PreAuthorize("hasRole('MASTER_ADMIN')")` (regra
inegociável nº 7).

`CaixaController` **perde** o `POST /api/caixas/abrir` e mantém todo o
resto (`meu`, `vender`, `sangria`, `fechar`, `abertos`, `fechados`,
`sangrias`) — endpoints que operam sobre um caixa existente, que já carrega
o próprio evento.

## Frontend

- **`lib/api.ts`:** `abrirCaixaParaOperador(eventoId, operadorId, saldoCentavos)`
  passa a chamar a rota aninhada.
- **`useAdminAbrirCaixa(eventoId)`:** parametrizado por evento; troca
  `listarEquipeResumo()` (global) por `listarEquipeDoEvento(eventoId)`.
  Passa a listar **só a equipe daquele evento**, espelhando a validação nova
  do back-end — o erro aparece antes do clique, não depois.
- **`AdminAbrirCaixa.tsx`:** ganha seletor de evento, mesmo padrão
  provisório da fatia 1 (estado local; vira rota de verdade na fatia 4).

## Fora de escopo (fatia 3)

Filtrar por evento os endpoints de leitura: `/api/caixas/abertos`,
`/fechados`, `/sangrias` e `/api/sos/*`.

**Limitação temporária conhecida:** Scorecard, Histórico de Turnos e Centro
de Operações continuam somando todos os eventos. Além disso, como a regra
de caixa aberto é global (decisão nº 3) mas a equipe é filtrada por evento,
um operador com caixa aberto no evento B pode aparecer com "caixa aberto"
na tela do evento A. Some quando a fatia 3 filtrar as leituras.

## Critérios de aceite

- `caixas.evento_id` existe, é `NOT NULL` e referencia `eventos(id)`.
- Abrir caixa exige `eventoId` na URL; o registro grava o evento.
- Abrir caixa para alguém que não é da equipe daquele evento é recusado (422).
- Abrir caixa para quem já tem caixa aberto é recusado (409) com o nome do
  evento onde o caixa está aberto.
- Editar os limites de um operador em Gerenciamento de Equipe **passa a
  afetar de verdade** o `nivelAlerta` das vendas daquele caixa.
- O fechamento volta a aplicar o valor/hora da área do operador quando há
  override configurado para ela.
- Nenhum dos dois pontos acima quebra quando o `PerfilEvento` não existe —
  cai no fallback documentado.
- `Venda` e `Sangria` continuam sem `evento_id` próprio.
- Suíte do back-end e build do front-end verdes.

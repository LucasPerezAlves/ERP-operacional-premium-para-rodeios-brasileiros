# Caixa por Evento (Contextos Hierárquicos — Fatia 2) — Plano de Implementação

> Plano de execução task a task. Cada task termina numa entrega testável e
> num commit próprio; os passos usam checkbox (`- [ ]`) para acompanhamento.

**Goal:** `Caixa` passa a pertencer a um evento, quitando as duas dívidas técnicas que dependiam disso (limiares reais de numerário e valor/hora por área).

**Architecture:** Coluna `evento_id NOT NULL` em `caixas` (sem backfill — dados de teste apagados). A abertura vira rota aninhada `POST /api/eventos/{eventoId}/caixas/abrir` num controller novo, espelhando o `PerfilEventoController` da fatia 1; os endpoints que operam sobre um caixa existente ficam onde estão, porque o caixa já carrega o próprio evento. `CaixaService` passa a resolver o `PerfilEvento` pelo par `(caixa.eventoId, caixa.operadorId)`.

**Tech Stack:** Java 21 / Spring Boot 3 / Spring Data JPA / PostgreSQL (Supabase); React 18 + TypeScript + Vite.

## Global Constraints

- Dinheiro é sempre `java.math.BigDecimal`, scale 2, `RoundingMode.HALF_EVEN` — nunca `double`/`float` (CLAUDE.md, regra inegociável nº 1).
- Textos de UI e mensagens de erro em pt-BR.
- Abertura e fechamento de caixa são exclusivos do `MASTER_ADMIN` (regra inegociável nº 7) — `@PreAuthorize("hasRole('MASTER_ADMIN')")`, nunca só `authenticated()`.
- `Venda` e `Sangria` **nunca** ganham `evento_id` próprio — herdam o escopo transitivamente via `caixa_id` (CLAUDE.md, "Entidade Central: Evento").
- Migrações SQL são versionadas em `backend/db/` e executadas no Supabase; **a 014 começa com DELETEs destrutivos e exige confirmação explícita do usuário antes de rodar**.
- Um caixa aberto por pessoa continua sendo regra **global**, não por evento.

**Spec:** `docs/superpowers/specs/2026-08-03-caixa-evento-fatia-2-design.md`

---

## Task 1: Migration `014_caixa_evento.sql`

**Files:**
- Create: `backend/db/014_caixa_evento.sql`

**Interfaces:**
- Produces: coluna `caixas.evento_id` (uuid, NOT NULL, FK → `eventos.id`) e índice `ix_caixas_evento`.

- [ ] **Step 1: Escrever a migration**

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

- [ ] **Step 2: Confirmar com o usuário antes de executar**

Os quatro `DELETE` apagam 8 caixas, 9 vendas, 3 sangrias e 1 SOS. É destrutivo e sem volta. **Pedir confirmação explícita** e só então rodar via Supabase.

- [ ] **Step 3: Executar e verificar**

Depois de rodar, conferir:

```sql
select column_name, is_nullable from information_schema.columns
where table_name = 'caixas' and column_name = 'evento_id';
select indexname from pg_indexes where tablename = 'caixas';
select count(*) from public.caixas;
```

Esperado: `evento_id` presente com `is_nullable = NO`; índice `ix_caixas_evento` na lista; `count = 0`.

- [ ] **Step 4: Commit**

```bash
git add backend/db/014_caixa_evento.sql
git commit -m "feat(back): migration de evento_id em caixas"
```

---

## Task 2: `Caixa` por evento — entidade, service e as duas dívidas

> Entidade e call sites no mesmo commit: trocar a assinatura do construtor
> quebra o `CaixaService`, então separá-los geraria um commit que não
> compila e uma task sem ciclo de teste próprio.

**Files:**
- Modify: `backend/src/main/java/com/arena/rodeio/model/Caixa.java`
- Modify: `backend/src/main/java/com/arena/rodeio/service/CaixaService.java`
- Modify: `backend/src/main/java/com/arena/rodeio/repository/CaixaRepository.java`
- Modify: `backend/src/main/java/com/arena/rodeio/service/VendaService.java:53`
- Modify: `backend/src/main/java/com/arena/rodeio/controller/CaixaController.java` (remove o `POST /abrir`)
- Test: `backend/src/test/java/com/arena/rodeio/service/CaixaServiceTest.java`
- Test: `backend/src/test/java/com/arena/rodeio/model/CaixaTest.java` (usa o construtor antigo)

**Interfaces:**
- Consumes: `Caixa.getEventoId()` (esta mesma task); `PerfilEventoRepository.findByEventoIdAndFuncionarioId(UUID, UUID)` e `EventoRepository.existsById(UUID)` (ambos já existem desde a fatia 1).
- Produces: `CaixaService.abrir(UUID adminId, UUID eventoId, AberturaCaixaRequest request)` e `CaixaService.avaliarNivelAlerta(Caixa caixa, BigDecimal saldoEmEspecie)` — assinaturas novas, consumidas pela Task 3.

- [ ] **Step 1: Adicionar o campo `eventoId` na entidade `Caixa`**

Em `Caixa.java`, logo antes de `operadorId`:

```java
    /** Evento ao qual este turno pertence — imutável (um caixa nunca muda de evento). */
    @Column(name = "evento_id", nullable = false, updatable = false)
    private UUID eventoId;

```

- [ ] **Step 2: Trocar o construtor público de `Caixa`**

De:

```java
    public Caixa(UUID operadorId, UUID abertoPorAdminId, BigDecimal saldoInicial) {
        this.operadorId = operadorId;
        this.abertoPorAdminId = abertoPorAdminId;
        this.saldoInicial = saldoInicial;
    }
```

Para:

```java
    public Caixa(UUID eventoId, UUID operadorId, UUID abertoPorAdminId, BigDecimal saldoInicial) {
        this.eventoId = eventoId;
        this.operadorId = operadorId;
        this.abertoPorAdminId = abertoPorAdminId;
        this.saldoInicial = saldoInicial;
    }
```

- [ ] **Step 3: Adicionar o getter de `Caixa`**

Junto dos demais getters, antes de `getOperadorId()`:

```java
    public UUID getEventoId() {
        return eventoId;
    }

```

- [ ] **Step 4: Escrever os testes que falham**

Em `CaixaServiceTest.java`, trocar o bloco de mocks/`setUp` por (as duas dependências novas entram no construtor):

```java
    @Mock private CaixaRepository caixaRepository;
    @Mock private VendaRepository vendaRepository;
    @Mock private SangriaRepository sangriaRepository;
    @Mock private ValorHoraService valorHoraService;
    @Mock private PerfilEventoRepository perfilEventoRepository;
    @Mock private EventoRepository eventoRepository;

    private CaixaService service;

    @BeforeEach
    void setUp() {
        service = new CaixaService(caixaRepository, vendaRepository, sangriaRepository,
            valorHoraService, perfilEventoRepository, eventoRepository);
    }

    private PerfilEvento perfilAprovado(UUID eventoId, UUID operadorId,
                                        String area, String atencao, String critico) {
        var perfil = new PerfilEvento(eventoId, operadorId, CargoFuncionario.CAIXA,
            area, new BigDecimal(atencao), new BigDecimal(critico));
        perfil.aprovar();
        return perfil;
    }
```

Adicionar os imports necessários no topo do arquivo:

```java
import com.arena.rodeio.dto.AberturaCaixaRequest;
import com.arena.rodeio.model.CargoFuncionario;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
```

Substituir o teste `avaliarNivelAlerta_usaLimiaresPadraoTemporarios` por estes cinco:

```java
    @Test
    void avaliarNivelAlerta_usaLimiaresDoPerfilDoEvento() {
        var eventoId = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        var caixa = mock(Caixa.class);
        when(caixa.getEventoId()).thenReturn(eventoId);
        when(caixa.getOperadorId()).thenReturn(operadorId);
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.of(perfilAprovado(eventoId, operadorId, "Bar de Fora", "100.00", "200.00")));

        // Limiares do perfil (100/200), nao os defaults de fallback (5000/10000).
        assertThat(service.avaliarNivelAlerta(caixa, new BigDecimal("99.99")).name()).isEqualTo("NORMAL");
        assertThat(service.avaliarNivelAlerta(caixa, new BigDecimal("100.00")).name()).isEqualTo("ATENCAO");
        assertThat(service.avaliarNivelAlerta(caixa, new BigDecimal("200.00")).name()).isEqualTo("CRITICO");
    }

    @Test
    void avaliarNivelAlerta_caiNoFallbackQuandoNaoHaPerfilNoEvento() {
        var eventoId = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        var caixa = mock(Caixa.class);
        when(caixa.getEventoId()).thenReturn(eventoId);
        when(caixa.getOperadorId()).thenReturn(operadorId);
        // Operador removido da equipe com o caixa ainda aberto: nao pode estourar.
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.empty());

        assertThat(service.avaliarNivelAlerta(caixa, new BigDecimal("4999.99")).name()).isEqualTo("NORMAL");
        assertThat(service.avaliarNivelAlerta(caixa, new BigDecimal("5000.00")).name()).isEqualTo("ATENCAO");
    }

    @Test
    void abrir_rejeitaOperadorQueNaoEDaEquipeDoEvento() {
        var eventoId = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.empty());

        var request = new AberturaCaixaRequest(operadorId, new BigDecimal("100.00"));

        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("não faz parte da equipe");
    }

    @Test
    void abrir_rejeitaEventoInexistente() {
        var eventoId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(false);

        var request = new AberturaCaixaRequest(UUID.randomUUID(), new BigDecimal("100.00"));

        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Evento não encontrado");
    }

    @Test
    void abrir_rejeitaQuemJaTemCaixaAbertoCitandoOEvento() {
        var eventoDestino = UUID.randomUUID();
        var eventoDoCaixaAberto = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoDestino)).thenReturn(true);
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoDestino, operadorId))
            .thenReturn(Optional.of(perfilAprovado(eventoDestino, operadorId, "Bar de Fora", "5000.00", "10000.00")));

        var caixaAberto = mock(Caixa.class);
        when(caixaAberto.getEventoId()).thenReturn(eventoDoCaixaAberto);
        when(caixaRepository.findByOperadorIdAndStatus(operadorId, StatusCaixa.ABERTO))
            .thenReturn(Optional.of(caixaAberto));

        var outroEvento = new Evento("Rodeio de Joinville", "rodeio-de-joinville", UUID.randomUUID(),
            LocalDate.of(2026, 10, 10), LocalDate.of(2026, 10, 12));
        when(eventoRepository.findById(eventoDoCaixaAberto)).thenReturn(Optional.of(outroEvento));

        var request = new AberturaCaixaRequest(operadorId, new BigDecimal("100.00"));

        // A gerência precisa saber ONDE está o turno pendente, não só que existe.
        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoDestino, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Rodeio de Joinville");
    }

    @Test
    void abrir_gravaOEventoNoCaixa() {
        var eventoId = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        var adminId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.of(perfilAprovado(eventoId, operadorId, "Bar de Fora", "5000.00", "10000.00")));
        when(caixaRepository.findByOperadorIdAndStatus(operadorId, StatusCaixa.ABERTO))
            .thenReturn(Optional.empty());
        when(caixaRepository.save(any())).thenAnswer(invocacao -> invocacao.getArgument(0));

        var resposta = service.abrir(adminId, eventoId, new AberturaCaixaRequest(operadorId, new BigDecimal("100.00")));

        assertThat(resposta.operadorId()).isEqualTo(operadorId);
        assertThat(resposta.nivelAlerta().name()).isEqualTo("NORMAL");
        org.mockito.Mockito.verify(caixaRepository).save(org.mockito.ArgumentMatchers.argThat(
            c -> eventoId.equals(c.getEventoId()) && operadorId.equals(c.getOperadorId())));
    }
```

Adicionar aos imports do teste o que os casos novos usam:

```java
import java.time.LocalDate;

import com.arena.rodeio.model.Evento;
import com.arena.rodeio.model.StatusCaixa;
```

Nos dois testes `fechar_*` já existentes, adicionar o stub do perfil (o `fechar` passa a consultá-lo) logo depois dos stubs de `caixa`:

```java
        when(caixa.getEventoId()).thenReturn(UUID.randomUUID());
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(any(), any()))
            .thenReturn(Optional.empty());
```

E, nesses mesmos dois testes, o stub de valor/hora continua sendo por `null` (sem perfil → sem área):

```java
        when(valorHoraService.resolverValorHoraEfetivoAgora(null))
```

- [ ] **Step 5: Rodar e confirmar que falha**

```bash
cd backend && mvn -q test -Dtest=CaixaServiceTest
```

Esperado: FALHA de compilação — construtor de `CaixaService` com 4 argumentos, `abrir` com 2, `avaliarNivelAlerta(UUID, BigDecimal)`.

- [ ] **Step 6: Trocar as dependências e o cabeçalho das constantes**

Em `CaixaService.java`, substituir o bloco do Javadoc das constantes + campos + construtor por:

```java
    /**
     * Fallback dos limiares de numerário: usado quando o operador não tem
     * (ou não tem mais) PerfilEvento no evento do caixa — ex.: foi removido
     * da equipe com o turno ainda aberto. Um caixa em andamento nunca pode
     * quebrar por causa de uma mudança de equipe. São os mesmos valores dos
     * defaults de coluna de perfis_evento.
     */
    private static final BigDecimal LIMITE_ATENCAO_PADRAO = new BigDecimal("5000.00");
    private static final BigDecimal LIMITE_CRITICO_PADRAO = new BigDecimal("10000.00");

    private final CaixaRepository caixaRepository;
    private final VendaRepository vendaRepository;
    private final SangriaRepository sangriaRepository;
    private final ValorHoraService valorHoraService;
    private final PerfilEventoRepository perfilEventoRepository;
    private final EventoRepository eventoRepository;

    public CaixaService(CaixaRepository caixaRepository,
                        VendaRepository vendaRepository,
                        SangriaRepository sangriaRepository,
                        ValorHoraService valorHoraService,
                        PerfilEventoRepository perfilEventoRepository,
                        EventoRepository eventoRepository) {
        this.caixaRepository = caixaRepository;
        this.vendaRepository = vendaRepository;
        this.sangriaRepository = sangriaRepository;
        this.valorHoraService = valorHoraService;
        this.perfilEventoRepository = perfilEventoRepository;
        this.eventoRepository = eventoRepository;
    }
```

Adicionar os imports:

```java
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.StatusAprovacao;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
```

- [ ] **Step 7: Reescrever `abrir`**

Substituir o método `abrir` inteiro (Javadoc incluso) por:

```java
    /**
     * Abertura de caixa: exclusiva do MASTER_ADMIN (regra inegociável nº 7).
     * adminId (quem executa) e request.operadorId() (dono do caixa) nunca
     * são a mesma finalidade — mesmo que coincidam em valor num teste, o
     * significado registrado é sempre "admin abriu PARA o operador".
     *
     * O eventoId vem da URL (Recomendação de Arquitetura nº 6): um caixa
     * sempre nasce dentro de um evento.
     */
    @Transactional
    public CaixaResponse abrir(UUID adminId, UUID eventoId, AberturaCaixaRequest request) {
        var operadorId = request.operadorId();

        if (!eventoRepository.existsById(eventoId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Evento não encontrado.");
        }

        // Regra inegociável nº 5 aplicada ao caixa: sem isto seria possível
        // escalar um caixa deste evento para alguém da equipe de outro.
        var perfilEvento = perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId)
            .filter(perfil -> perfil.isAtivo() && perfil.getStatusAprovacao() == StatusAprovacao.APROVADO)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                "Este funcionário não faz parte da equipe aprovada deste evento."));

        // Um caixa aberto por pessoa é regra GLOBAL, não por evento: ninguém
        // opera dois caixas ao mesmo tempo, e assim um turno esquecido em
        // outro evento aparece aqui em vez de ficar pendurado sem ninguém ver.
        var caixaAbertoExistente = caixaRepository.findByOperadorIdAndStatus(operadorId, StatusCaixa.ABERTO);
        if (caixaAbertoExistente.isPresent()) {
            var nomeEvento = eventoRepository.findById(caixaAbertoExistente.get().getEventoId())
                .map(Evento::getNome)
                .orElse("outro evento");
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Este operador já tem um caixa aberto em \"%s\". Feche aquele turno antes de abrir outro."
                    .formatted(nomeEvento));
        }

        var saldoInicial = request.saldoInicial().setScale(2, RoundingMode.HALF_EVEN);
        var caixa = caixaRepository.save(new Caixa(eventoId, operadorId, adminId, saldoInicial));

        return CaixaResponse.from(caixa, saldoInicial, avaliarComPerfil(perfilEvento, saldoInicial));
    }
```

Adicionar o import de `Evento`:

```java
import com.arena.rodeio.model.Evento;
```

- [ ] **Step 8: Reescrever `avaliarNivelAlerta` (dívida nº 1)**

Substituir o método `avaliarNivelAlerta` inteiro por:

```java
    /**
     * Regra de negócio nº 2 (revisada): escala o alerta contra os limiares
     * do PerfilEvento do operador NAQUELE evento — nunca bloqueia venda,
     * apenas informa a gerência para decidir a sangria (regra inegociável
     * nº 7). Recebe o Caixa (e não só o operadorId) porque é o par
     * (eventoId, operadorId) que identifica o perfil correto.
     */
    public NivelAlertaNumerario avaliarNivelAlerta(Caixa caixa, BigDecimal saldoEmEspecie) {
        var perfilEvento = perfilEventoRepository
            .findByEventoIdAndFuncionarioId(caixa.getEventoId(), caixa.getOperadorId())
            .orElse(null);
        return avaliarComPerfil(perfilEvento, saldoEmEspecie);
    }

    /** Perfil nulo (operador removido da equipe) cai nos limiares de fallback. */
    private NivelAlertaNumerario avaliarComPerfil(PerfilEvento perfilEvento, BigDecimal saldoEmEspecie) {
        var atencao = perfilEvento == null ? LIMITE_ATENCAO_PADRAO : perfilEvento.getLimiteAtencao();
        var critico = perfilEvento == null ? LIMITE_CRITICO_PADRAO : perfilEvento.getLimiteCritico();
        return NivelAlertaNumerario.avaliar(saldoEmEspecie, atencao, critico);
    }
```

- [ ] **Step 9: Atualizar os outros dois call sites internos + `fechar` (dívida nº 2)**

Em `paraResponse`, trocar `avaliarNivelAlerta(caixa.getOperadorId(), saldoEmEspecie)` por `avaliarNivelAlerta(caixa, saldoEmEspecie)`:

```java
    private CaixaResponse paraResponse(Caixa caixa) {
        var saldoEmEspecie = calcularSaldoEmEspecie(caixa);
        return CaixaResponse.from(caixa, saldoEmEspecie, avaliarNivelAlerta(caixa, saldoEmEspecie));
    }
```

Em `fechar`, substituir o Javadoc temporário e o bloco de valor/hora. De:

```java
     * TEMPORÁRIO (fatia 1): a área do operador não é mais lida aqui (saiu
     * de PerfilFuncionario); sem evento_id em Caixa ainda não há como
     * resolver o PerfilEvento certo, então o valor/hora snapshot usa só o
     * valor GLOBAL até a fatia 2 restaurar o override por área.
     */
```

Para:

```java
     * O snapshot de valor/hora resolve a área do operador pelo PerfilEvento
     * daquele evento (override por área); sem perfil, cai no valor global.
     */
```

E, dentro do método, de:

```java
        var valorHoraAplicado = valorHoraService.resolverValorHoraEfetivoAgora(null).orElse(null);
```

Para:

```java
        var perfilEvento = perfilEventoRepository
            .findByEventoIdAndFuncionarioId(caixa.getEventoId(), caixa.getOperadorId())
            .orElse(null);
        var areaTrabalho = perfilEvento == null ? null : perfilEvento.getAreaTrabalho();
        var valorHoraAplicado = valorHoraService.resolverValorHoraEfetivoAgora(areaTrabalho).orElse(null);
```

E a linha final do `fechar`, de `avaliarNivelAlerta(caixa.getOperadorId(), saldoEmEspecie)` para:

```java
        return CaixaResponse.from(caixa, saldoEmEspecie, avaliarComPerfil(perfilEvento, saldoEmEspecie));
```

- [ ] **Step 10: Remover o método órfão do `CaixaRepository`**

`existsByOperadorIdAndStatus` era usado só pelo `abrir`, que agora usa
`findByOperadorIdAndStatus` (precisa do caixa para descobrir o evento).
Apagar de `backend/src/main/java/com/arena/rodeio/repository/CaixaRepository.java`:

```java
    boolean existsByOperadorIdAndStatus(UUID operadorId, StatusCaixa status);

```

- [ ] **Step 11: Atualizar `VendaService`**

Em `VendaService.java:53`, trocar:

```java
        var nivelAlerta = caixaService.avaliarNivelAlerta(caixa.getOperadorId(), saldoEmEspecie);
```

Por:

```java
        var nivelAlerta = caixaService.avaliarNivelAlerta(caixa, saldoEmEspecie);
```

- [ ] **Step 12: Rodar a suíte inteira**

```bash
cd backend && mvn -q test && grep -h "Tests run" target/surefire-reports/*.txt
```

Esperado: todos verdes, incluindo os 5 testes novos de `CaixaServiceTest`.

- [ ] **Step 13: Corrigir `CaixaTest` (usa o construtor antigo)**

Em `backend/src/test/java/com/arena/rodeio/model/CaixaTest.java`, as duas
ocorrências de `new Caixa(...)` (linhas 14 e 28) passam a receber o evento
como primeiro argumento:

```java
        var caixa = new Caixa(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), new BigDecimal("100.00"));
```

- [ ] **Step 14: Remover o endpoint antigo do `CaixaController`**

A assinatura de `abrir` mudou, então o call site tem que acompanhar no mesmo
commit — senão o projeto não compila. A rota nova nasce na Task 3; entre um
commit e outro não existe endpoint de abertura, o que é aceitável porque os
testes do service cobrem a regra.

Apagar o método `abrir` inteiro (com o Javadoc) de `CaixaController.java`:

```java
    /**
     * Abre um caixa PARA um operador escolhido pelo Admin. O dono do caixa
     * (request.operadorId) nunca é quem chama este endpoint.
     */
    @PostMapping("/abrir")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public ResponseEntity<CaixaResponse> abrir(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AberturaCaixaRequest request) {
        var caixa = caixaService.abrir(usuarioId(jwt), request);
        return ResponseEntity
            .created(URI.create("/api/caixas/" + caixa.id()))
            .body(caixa);
    }
```

Depois remover os imports que ficaram sem uso em `CaixaController.java`: `java.net.URI` continua usado (por `vender` e `sangria`), mas `AberturaCaixaRequest` sai.

- [ ] **Step 15: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/model/Caixa.java \
        backend/src/main/java/com/arena/rodeio/repository/CaixaRepository.java \
        backend/src/main/java/com/arena/rodeio/service/CaixaService.java \
        backend/src/main/java/com/arena/rodeio/service/VendaService.java \
        backend/src/main/java/com/arena/rodeio/controller/CaixaController.java \
        backend/src/test/java/com/arena/rodeio/service/CaixaServiceTest.java \
        backend/src/test/java/com/arena/rodeio/model/CaixaTest.java
git commit -m "feat(back): caixa por evento e limiares reais do PerfilEvento"
```

---

## Task 3: `EventoCaixaController` — rota aninhada de abertura

**Files:**
- Create: `backend/src/main/java/com/arena/rodeio/controller/EventoCaixaController.java`

**Interfaces:**
- Consumes: `CaixaService.abrir(UUID adminId, UUID eventoId, AberturaCaixaRequest request)` (Task 2).
- Produces: `POST /api/eventos/{eventoId}/caixas/abrir` — consumido pelo front-end na Task 5.

- [ ] **Step 1: Criar o controller**

```java
package com.arena.rodeio.controller;

import java.net.URI;
import java.util.UUID;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arena.rodeio.dto.AberturaCaixaRequest;
import com.arena.rodeio.dto.CaixaResponse;
import com.arena.rodeio.service.CaixaService;

import jakarta.validation.Valid;

/**
 * Abertura de caixa dentro de um evento (Contextos Hierárquicos, fatia 2).
 * eventoId explícito na URL (Recomendação de Arquitetura nº 6), mesmo
 * padrão de PerfilEventoController.
 *
 * Os demais endpoints de caixa continuam em CaixaController: operam sobre
 * um caixa que já existe e já carrega o próprio evento — repetir o eventoId
 * na URL seria redundante e abriria espaço para divergência.
 */
@RestController
@RequestMapping("/api/eventos/{eventoId}/caixas")
public class EventoCaixaController {

    private final CaixaService caixaService;

    public EventoCaixaController(CaixaService caixaService) {
        this.caixaService = caixaService;
    }

    /**
     * Abre um caixa PARA um operador da equipe deste evento. O dono do caixa
     * (request.operadorId) nunca é quem chama este endpoint (regra
     * inegociável nº 7).
     */
    @PostMapping("/abrir")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public ResponseEntity<CaixaResponse> abrir(
            @PathVariable UUID eventoId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AberturaCaixaRequest request) {
        var caixa = caixaService.abrir(UUID.fromString(jwt.getSubject()), eventoId, request);
        return ResponseEntity
            .created(URI.create("/api/caixas/" + caixa.id()))
            .body(caixa);
    }
}
```

- [ ] **Step 2: Compilar e rodar a suíte**

```bash
cd backend && mvn -q test
```

Esperado: compila e todos os testes passam.

- [ ] **Step 3: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/controller/EventoCaixaController.java
git commit -m "feat(back): abertura de caixa vira rota aninhada por evento"
```

---

## Task 4: Front-end — seletor de evento em Abrir Caixa

**Files:**
- Modify: `frontend/src/lib/api.ts` (função `abrirCaixaParaOperador`)
- Modify: `frontend/src/hooks/useAdminAbrirCaixa.ts`
- Modify: `frontend/src/pages/AdminAbrirCaixa.tsx`

**Interfaces:**
- Consumes: `POST /api/eventos/{eventoId}/caixas/abrir` (Task 3); `listarEquipeDoEvento(eventoId)` e `useEventos()` (ambos da fatia 1).
- Produces: `useAdminAbrirCaixa(eventoId: string | null)`.

- [ ] **Step 1: Atualizar a chamada de API**

Em `frontend/src/lib/api.ts`, substituir:

```ts
/** Exclusivo do Admin: abre um caixa PARA o operador escolhido. */
export function abrirCaixaParaOperador(
  operadorId: string,
  saldoInicialCentavos: number,
): Promise<CaixaApi> {
  return request<CaixaApi>("/api/caixas/abrir", "POST", {
    operadorId,
    saldoInicial: centavosParaReais(saldoInicialCentavos),
  }) as Promise<CaixaApi>;
}
```

Por:

```ts
/** Exclusivo do Admin: abre um caixa PARA o operador escolhido, dentro de um evento. */
export function abrirCaixaParaOperador(
  eventoId: string,
  operadorId: string,
  saldoInicialCentavos: number,
): Promise<CaixaApi> {
  return request<CaixaApi>(`/api/eventos/${eventoId}/caixas/abrir`, "POST", {
    operadorId,
    saldoInicial: centavosParaReais(saldoInicialCentavos),
  }) as Promise<CaixaApi>;
}
```

- [ ] **Step 2: Parametrizar o hook por evento**

Em `frontend/src/hooks/useAdminAbrirCaixa.ts`, trocar o import:

```ts
import {
  abrirCaixaParaOperador,
  listarCaixasAbertos,
  listarEquipeDoEvento,
  ApiError,
  type PerfilEventoApi,
} from "../lib/api";
```

Trocar a assinatura e o corpo de `carregarOperadores` (a lista passa a ser a equipe daquele evento, espelhando a validação do back-end):

```ts
export function useAdminAbrirCaixa(eventoId: string | null) {
  const [operadores, setOperadores] = useState<OperadorParaAbertura[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregarOperadores = useCallback(async () => {
    if (!eventoId) {
      setOperadores([]);
      setCarregando(false);
      return;
    }

    setCarregando(true);
    setErro(null);
    try {
      const [equipe, caixasAbertos] = await Promise.all([
        listarEquipeDoEvento(eventoId),
        listarCaixasAbertos(),
      ]);

      const caixaPorOperador = new Map(
        caixasAbertos.map((caixa) => [caixa.operadorId, caixa]),
      );

      setOperadores(
        equipe
          .filter(
            (p: PerfilEventoApi) =>
              p.perfilAcesso === "OPERADOR" && p.statusAprovacao === "APROVADO" && p.ativo,
          )
          .map((p) => {
            const caixa = caixaPorOperador.get(p.funcionarioId);
            return {
              id: p.funcionarioId,
              nomeCompleto: p.nomeCompleto,
              email: p.email,
              areaTrabalho: p.areaTrabalho,
              fotoUrl: p.fotoUrl,
              caixaAbertoCentavos: caixa ? reaisParaCentavos(caixa.saldoEmEspecie) : null,
            };
          }),
      );
    } catch (excecao) {
      setErro(excecao instanceof ApiError ? excecao.message : "Falha ao carregar a equipe.");
    } finally {
      setCarregando(false);
    }
  }, [eventoId]);
```

E o `abrirCaixa` passa a mandar o evento:

```ts
  const abrirCaixa = useCallback(
    async (operadorId: string, saldoInicialCentavos: number): Promise<boolean> => {
      if (!eventoId) return false;

      setEnviando(true);
      setErro(null);
      try {
        await abrirCaixaParaOperador(eventoId, operadorId, saldoInicialCentavos);
        tocarSucesso();
        return true;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao abrir o caixa.");
        return false;
      } finally {
        setEnviando(false);
      }
    },
    [eventoId],
  );
```

- [ ] **Step 3: Adicionar o seletor de evento na tela**

Em `frontend/src/pages/AdminAbrirCaixa.tsx`, adicionar os imports:

```ts
import { useEffect, useState } from "react";
import { useEventos } from "../hooks/useEventos";
```

(o `import { useState } from "react";` existente vira o `useEffect, useState` acima)

No início do componente, antes do `useAdminAbrirCaixa`:

```tsx
  const { eventos, carregando: carregandoEventos } = useEventos();
  const [eventoId, setEventoId] = useState<string | null>(null);

  useEffect(() => {
    if (!eventoId && eventos.length > 0) {
      setEventoId(eventos[0].id);
    }
  }, [eventos, eventoId]);
```

E a chamada do hook passa a ser `useAdminAbrirCaixa(eventoId)`.

Logo abaixo do `<h1>`, adicionar o seletor:

```tsx
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <label htmlFor="abrir-caixa-evento" className="text-sm text-leather-300">
          Evento:
        </label>
        <select
          id="abrir-caixa-evento"
          value={eventoId ?? ""}
          onChange={(e) => setEventoId(e.target.value || null)}
          disabled={carregandoEventos || eventos.length === 0}
          className="rounded-lg border border-leather-500/50 bg-wood-900 px-3 py-2 text-sm text-leather-200 outline-none [color-scheme:dark]"
        >
          {eventos.length === 0 && <option value="">Nenhum evento cadastrado</option>}
          {eventos.map((evento) => (
            <option key={evento.id} value={evento.id}>
              {evento.nome}
            </option>
          ))}
        </select>
      </div>
```

- [ ] **Step 4: Verificar tipos e build**

```bash
cd frontend && npx tsc --noEmit && npm run build
```

Esperado: sem erros.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/hooks/useAdminAbrirCaixa.ts frontend/src/pages/AdminAbrirCaixa.tsx
git commit -m "feat(front): abrir caixa passa a ser por evento"
```

---

## Task 5: Verificação ponta a ponta

**Files:** nenhum (só verificação).

- [ ] **Step 1: Subir back-end e front-end**

```bash
cd backend && ./run-local.sh    # terminal 1
cd frontend && npm run dev      # terminal 2
```

- [ ] **Step 2: Roteiro pela API (com JWT real do admin)**

1. Criar/usar um evento e garantir um operador `APROVADO` na equipe dele.
2. `POST /api/eventos/{eventoId}/caixas/abrir` com esse operador → **201**, resposta com `nivelAlerta`.
3. Conferir no banco que o registro gravou o evento:
   ```sql
   select id, evento_id, operador_id, status from public.caixas order by data_abertura desc limit 1;
   ```
4. Repetir a abertura para o mesmo operador → **409**, mensagem citando o **nome do evento**.
5. Abrir caixa para alguém que não está na equipe daquele evento → **422**.
6. `POST /api/eventos/{eventoIdInexistente}/caixas/abrir` → **404**.
7. Confirmar que `POST /api/caixas/abrir` (rota antiga) agora responde **404/405**.

- [ ] **Step 3: Verificar a dívida nº 1 quitada (o ponto central da fatia)**

1. Em Gerenciamento de Equipe, editar os limites do operador para algo baixo (ex.: atenção R$ 100, crítico R$ 200).
2. Vender R$ 150 em DINHEIRO no caixa dele.
3. A resposta deve trazer `nivelAlerta: "ATENCAO"` — **antes desta fatia viria `NORMAL`**, porque o limiar fixo era 5000. É esta diferença que prova a dívida quitada.

- [ ] **Step 4: Verificar a dívida nº 2 quitada**

1. Configurar um valor/hora específico para a área do operador (ex.: "Bar de Fora").
2. Fechar o caixa dele.
3. O `valorHoraAplicado` do comprovante deve ser o da **área**, não o global.

- [ ] **Step 5: Reportar divergências ao usuário** antes de considerar a fatia concluída.

---

## Nota final

Fatias 3–7 (filtrar leituras por evento, rotas aninhadas no front, Workspace de Eventos, Centro de Operações por evento, Sidebar em duas camadas) **não fazem parte deste plano** — cada uma recebe seu próprio ciclo quando for a vez.

**Limitação temporária que esta fatia deixa em pé** (resolvida na fatia 3): Scorecard, Histórico de Turnos e Centro de Operações continuam somando todos os eventos, e um operador com caixa aberto no evento B ainda aparece com "caixa aberto" na tela do evento A.

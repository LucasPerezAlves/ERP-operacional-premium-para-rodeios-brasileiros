# Perfis por Evento (Contextos Hierárquicos — Fatia 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separar a identidade global do funcionário (`perfis_funcionarios`) do seu perfil operacional por evento (`perfis_evento`) — cargo, área de trabalho, aprovação da gerência e limiares de numerário deixam de ser compartilhados entre eventos.

**Architecture:** Nova tabela/entidade `PerfilEvento` (evento_id + funcionario_id + cargo/área/aprovação/limites), `PerfilFuncionario` encolhe para identidade (nome/e-mail/foto/perfil_acesso global). O gatilho de e-mail "Aprovar Peão" (Database Webhook) migra de `perfis_funcionarios` para `perfis_evento`. `perfil_acesso` (RBAC) continua global — nenhuma mudança em `SupabaseJwtAuthenticationConverter`/`@PreAuthorize`. `Caixa` **não** ganha `evento_id` nesta fatia (fica para a fatia 2): `CaixaService` usa limiares temporários fixos até lá.

**Tech Stack:** Spring Boot 3 / Java 21 / Spring Data JPA / PostgreSQL (Supabase) no back-end; React 18 + TypeScript + Vite no front-end.

## Global Constraints

- Dinheiro é sempre `java.math.BigDecimal`, scale 2, `RoundingMode.HALF_EVEN` — nunca `double`/`float` (CLAUDE.md, regra inegociável nº 1).
- Textos de UI e mensagens de erro em pt-BR.
- **Todo código Java (`backend/src/**/*.java`) é entregue como snippet para o usuário digitar à mão — nunca usar Edit/Write nesses arquivos.** Migrações SQL (`backend/db/*.sql`) podem ser escritas diretamente (não são `.java`), mas o usuário quem as executa manualmente no Supabase SQL Editor. O front-end (`frontend/src/**`) é implementado diretamente.
- Nenhuma menção a "Co-Authored-By"/"Generated with" em commits.
- `perfil_acesso` (RBAC) permanece global nesta fatia — não tocar em `SupabaseJwtAuthenticationConverter`/`SecurityConfig` além do já existente.
- `Caixa` não ganha `evento_id` nesta fatia (decisão confirmada — ver spec).
- Sem backfill de dados de `cargo`/`status_aprovacao`/`area_trabalho`/limites — ambiente de teste, tudo recriado do zero pós-migração.

**Spec:** `docs/superpowers/specs/2026-07-24-perfis-evento-design.md`

---

## Task 1: Migração `013_perfis_evento.sql`

**Files:**
- Create: `backend/db/013_perfis_evento.sql`

**Interfaces:**
- Produces: tabela `perfis_evento` (colunas: `id`, `evento_id`, `funcionario_id`, `cargo`, `area_trabalho`, `status_aprovacao`, `limite_atencao`, `limite_critico`, `ativo`, `criado_em`, `atualizado_em`); `perfis_funcionarios` perde as colunas `cargo`, `status_aprovacao`, `area_trabalho`, `limite_atencao`, `limite_critico`.

- [ ] **Step 1: Escrever a migração**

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

- [ ] **Step 2: Rodar a migração no Supabase**

Abra o SQL Editor do projeto Supabase e execute o conteúdo do arquivo acima.

Esperado: `perfis_evento` criada, `perfis_funcionarios` sem as 5 colunas removidas. Confira com:

```sql
select column_name from information_schema.columns where table_name = 'perfis_funcionarios';
select column_name from information_schema.columns where table_name = 'perfis_evento';
```

- [ ] **Step 3: Reconfigurar o Database Webhook existente no Supabase**

No painel do Supabase: Database > Webhooks > edite o webhook "novo cadastro" (o mesmo criado na migration 002) e troque a tabela observada de `perfis_funcionarios` para `perfis_evento`, mantendo o evento `INSERT` e o header `X-Webhook-Secret`. Sem este passo manual, nenhum e-mail de aprovação sai depois desta fatia (o Task 7 abaixo also muda o código que trata esse payload).

- [ ] **Step 4: Commit**

```bash
git add backend/db/013_perfis_evento.sql
git commit -m "feat(back): migration de perfis_evento e encolhimento de perfis_funcionarios"
```

---

## Task 2: Entidade, repositório e DTOs de `PerfilEvento`

**Files:**
- Create: `backend/src/main/java/com/arena/rodeio/model/PerfilEvento.java`
- Create: `backend/src/main/java/com/arena/rodeio/repository/PerfilEventoRepository.java`
- Create: `backend/src/main/java/com/arena/rodeio/dto/AdicionarEquipeRequest.java`
- Create: `backend/src/main/java/com/arena/rodeio/dto/PerfilEventoRequest.java`
- Create: `backend/src/main/java/com/arena/rodeio/dto/PerfilEventoResponse.java`

**Interfaces:**
- Consumes: `CargoFuncionario`, `StatusAprovacao`, `PerfilAcesso` (enums existentes), `PerfilFuncionario` (para o join de identidade).
- Produces: `PerfilEvento` (entidade), `PerfilEventoRepository.findByEventoId(UUID)`, `findByEventoIdAndFuncionarioId(UUID, UUID)`, `PerfilEventoResponse.from(PerfilEvento, PerfilFuncionario)`.

- [ ] **Step 1: Digitar a entidade** — criar `backend/src/main/java/com/arena/rodeio/model/PerfilEvento.java`:

```java
package com.arena.rodeio.model;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/**
 * Perfil operacional de um funcionário DENTRO de um evento específico —
 * cargo, área de trabalho, aprovação da gerência e limiares de numerário
 * não são mais compartilhados entre eventos (Contextos Hierárquicos,
 * fatia 1). A identidade global (nome/e-mail/foto/perfil_acesso) continua
 * em PerfilFuncionario.
 */
@Entity
@Table(name = "perfis_evento")
public class PerfilEvento {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "evento_id", nullable = false)
    private UUID eventoId;

    @Column(name = "funcionario_id", nullable = false)
    private UUID funcionarioId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CargoFuncionario cargo;

    @Column(name = "area_trabalho", length = 60)
    private String areaTrabalho;

    @Enumerated(EnumType.STRING)
    @Column(name = "status_aprovacao", nullable = false, length = 10)
    private StatusAprovacao statusAprovacao = StatusAprovacao.PENDENTE;

    @Column(name = "limite_atencao", nullable = false, precision = 12, scale = 2)
    private BigDecimal limiteAtencao;

    @Column(name = "limite_critico", nullable = false, precision = 12, scale = 2)
    private BigDecimal limiteCritico;

    @Column(nullable = false)
    private boolean ativo = true;

    @Column(name = "criado_em", nullable = false, updatable = false)
    private Instant criadoEm;

    @Column(name = "atualizado_em", nullable = false)
    private Instant atualizadoEm;

    protected PerfilEvento() {
        // exigido pelo JPA
    }

    public PerfilEvento(UUID eventoId, UUID funcionarioId, CargoFuncionario cargo,
                        String areaTrabalho, BigDecimal limiteAtencao, BigDecimal limiteCritico) {
        this.eventoId = eventoId;
        this.funcionarioId = funcionarioId;
        this.cargo = cargo;
        this.areaTrabalho = areaTrabalho;
        this.limiteAtencao = limiteAtencao;
        this.limiteCritico = limiteCritico;
    }

    @PrePersist
    void aoCriar() {
        var agora = Instant.now();
        this.criadoEm = agora;
        this.atualizadoEm = agora;
    }

    @PreUpdate
    void aoAtualizar() {
        this.atualizadoEm = Instant.now();
    }

    public void aprovar() {
        this.statusAprovacao = StatusAprovacao.APROVADO;
    }

    public void desativar() {
        this.ativo = false;
    }

    // --- getters / setters ---

    public UUID getId() {
        return id;
    }

    public UUID getEventoId() {
        return eventoId;
    }

    public UUID getFuncionarioId() {
        return funcionarioId;
    }

    public CargoFuncionario getCargo() {
        return cargo;
    }

    public void setCargo(CargoFuncionario cargo) {
        this.cargo = cargo;
    }

    public String getAreaTrabalho() {
        return areaTrabalho;
    }

    public void setAreaTrabalho(String areaTrabalho) {
        this.areaTrabalho = areaTrabalho;
    }

    public StatusAprovacao getStatusAprovacao() {
        return statusAprovacao;
    }

    public BigDecimal getLimiteAtencao() {
        return limiteAtencao;
    }

    public void setLimiteAtencao(BigDecimal limiteAtencao) {
        this.limiteAtencao = limiteAtencao;
    }

    public BigDecimal getLimiteCritico() {
        return limiteCritico;
    }

    public void setLimiteCritico(BigDecimal limiteCritico) {
        this.limiteCritico = limiteCritico;
    }

    public boolean isAtivo() {
        return ativo;
    }

    public Instant getCriadoEm() {
        return criadoEm;
    }

    public Instant getAtualizadoEm() {
        return atualizadoEm;
    }
}
```

- [ ] **Step 2: Digitar o repositório** — criar `backend/src/main/java/com/arena/rodeio/repository/PerfilEventoRepository.java`:

```java
package com.arena.rodeio.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import com.arena.rodeio.model.PerfilEvento;

public interface PerfilEventoRepository extends JpaRepository<PerfilEvento, UUID> {

    List<PerfilEvento> findByEventoId(UUID eventoId);

    Optional<PerfilEvento> findByEventoIdAndFuncionarioId(UUID eventoId, UUID funcionarioId);
}
```

- [ ] **Step 3: Digitar os DTOs** — criar `backend/src/main/java/com/arena/rodeio/dto/AdicionarEquipeRequest.java`:

```java
package com.arena.rodeio.dto;

import java.math.BigDecimal;

import com.arena.rodeio.model.CargoFuncionario;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * Payload do Admin para adicionar uma identidade JÁ EXISTENTE (cadastrada
 * via signUp) à equipe de um evento — busca por e-mail, nunca cria conta.
 */
public record AdicionarEquipeRequest(

    @NotBlank(message = "Informe o e-mail do funcionário já cadastrado.")
    String email,

    @NotNull(message = "Informe o cargo.")
    CargoFuncionario cargo,

    String areaTrabalho,

    @NotNull(message = "Informe o limite de atenção.")
    @DecimalMin(value = "0.00", message = "O limite de atenção não pode ser negativo.")
    @Digits(integer = 10, fraction = 2, message = "Use no máximo 2 casas decimais.")
    BigDecimal limiteAtencao,

    @NotNull(message = "Informe o limite crítico.")
    @DecimalMin(value = "0.00", message = "O limite crítico não pode ser negativo.")
    @Digits(integer = 10, fraction = 2, message = "Use no máximo 2 casas decimais.")
    BigDecimal limiteCritico
) {}
```

Criar `backend/src/main/java/com/arena/rodeio/dto/PerfilEventoRequest.java`:

```java
package com.arena.rodeio.dto;

import java.math.BigDecimal;

import com.arena.rodeio.model.CargoFuncionario;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

/** Atualização completa (PUT substitui o registro inteiro, mesmo padrão de Evento/PerfilFuncionario). */
public record PerfilEventoRequest(

    @NotNull(message = "Informe o cargo.")
    CargoFuncionario cargo,

    String areaTrabalho,

    @NotNull(message = "Informe o limite de atenção.")
    @DecimalMin(value = "0.00", message = "O limite de atenção não pode ser negativo.")
    @Digits(integer = 10, fraction = 2, message = "Use no máximo 2 casas decimais.")
    BigDecimal limiteAtencao,

    @NotNull(message = "Informe o limite crítico.")
    @DecimalMin(value = "0.00", message = "O limite crítico não pode ser negativo.")
    @Digits(integer = 10, fraction = 2, message = "Use no máximo 2 casas decimais.")
    BigDecimal limiteCritico
) {}
```

Criar `backend/src/main/java/com/arena/rodeio/dto/PerfilEventoResponse.java`:

```java
package com.arena.rodeio.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import com.arena.rodeio.model.CargoFuncionario;
import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.model.StatusAprovacao;

public record PerfilEventoResponse(
    UUID id,
    UUID eventoId,
    UUID funcionarioId,
    String nomeCompleto,
    String email,
    String fotoUrl,
    PerfilAcesso perfilAcesso,
    CargoFuncionario cargo,
    String areaTrabalho,
    StatusAprovacao statusAprovacao,
    BigDecimal limiteAtencao,
    BigDecimal limiteCritico,
    boolean ativo,
    Instant criadoEm,
    Instant atualizadoEm
) {

    public static PerfilEventoResponse from(PerfilEvento perfilEvento, PerfilFuncionario identidade) {
        return new PerfilEventoResponse(
            perfilEvento.getId(),
            perfilEvento.getEventoId(),
            perfilEvento.getFuncionarioId(),
            identidade.getNomeCompleto(),
            identidade.getEmail(),
            identidade.getFotoUrl(),
            identidade.getPerfilAcesso(),
            perfilEvento.getCargo(),
            perfilEvento.getAreaTrabalho(),
            perfilEvento.getStatusAprovacao(),
            perfilEvento.getLimiteAtencao(),
            perfilEvento.getLimiteCritico(),
            perfilEvento.isAtivo(),
            perfilEvento.getCriadoEm(),
            perfilEvento.getAtualizadoEm());
    }
}
```

- [ ] **Step 4: Compilar** — confirme que os arquivos foram salvos nos caminhos acima e rode:

```bash
cd backend && mvn -q compile
```

Esperado: compila sem erro (nada ainda referencia estas classes fora delas mesmas).

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/model/PerfilEvento.java \
        backend/src/main/java/com/arena/rodeio/repository/PerfilEventoRepository.java \
        backend/src/main/java/com/arena/rodeio/dto/AdicionarEquipeRequest.java \
        backend/src/main/java/com/arena/rodeio/dto/PerfilEventoRequest.java \
        backend/src/main/java/com/arena/rodeio/dto/PerfilEventoResponse.java
git commit -m "feat(back): entidade, repositorio e DTOs de PerfilEvento"
```

---

## Task 3: `PerfilEventoService` + teste

**Files:**
- Create: `backend/src/main/java/com/arena/rodeio/service/PerfilEventoService.java`
- Create: `backend/src/test/java/com/arena/rodeio/service/PerfilEventoServiceTest.java`

**Interfaces:**
- Consumes: `PerfilEventoRepository`, `PerfilFuncionarioRepository.findByEmailIgnoreCase(String)`, `EventoRepository.existsById(UUID)` (já existe via `JpaRepository`).
- Produces: `PerfilEventoService.adicionarAEquipe(UUID, AdicionarEquipeRequest)`, `listarPorEvento(UUID)`, `atualizar(UUID, PerfilEventoRequest)`, `aprovar(UUID)`, `desativar(UUID)` — todos retornando `PerfilEventoResponse`.

- [ ] **Step 1: Digitar o teste (falhando)** — criar `backend/src/test/java/com/arena/rodeio/service/PerfilEventoServiceTest.java`:

```java
package com.arena.rodeio.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.AdicionarEquipeRequest;
import com.arena.rodeio.model.CargoFuncionario;
import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.model.StatusAprovacao;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;

@ExtendWith(MockitoExtension.class)
class PerfilEventoServiceTest {

    @Mock private PerfilEventoRepository repository;
    @Mock private PerfilFuncionarioRepository perfilFuncionarioRepository;
    @Mock private EventoRepository eventoRepository;

    private PerfilEventoService service;

    @BeforeEach
    void setUp() {
        service = new PerfilEventoService(repository, perfilFuncionarioRepository, eventoRepository);
    }

    private AdicionarEquipeRequest requestValido() {
        return new AdicionarEquipeRequest(
            "peao@arena.com", CargoFuncionario.CAIXA, "Bar de Fora",
            new BigDecimal("5000.00"), new BigDecimal("10000.00"));
    }

    private PerfilFuncionario identidade(UUID id) {
        var identidade = criarIdentidadeViaReflexao(id);
        return identidade;
    }

    // PerfilFuncionario só tem construtor protegido (linha criada pela trigger
    // do banco) — em teste, populamos via reflexão, mesmo padrão que outros
    // testes do projeto usam para entidades sem construtor público de teste.
    private PerfilFuncionario criarIdentidadeViaReflexao(UUID id) {
        try {
            var construtor = PerfilFuncionario.class.getDeclaredConstructor();
            construtor.setAccessible(true);
            var instancia = construtor.newInstance();

            setCampo(instancia, "id", id);
            setCampo(instancia, "nomeCompleto", "Peão de Teste");
            setCampo(instancia, "email", "peao@arena.com");
            setCampo(instancia, "perfilAcesso", PerfilAcesso.OPERADOR);
            return instancia;
        } catch (ReflectiveOperationException excecao) {
            throw new IllegalStateException(excecao);
        }
    }

    private void setCampo(Object alvo, String nome, Object valor) throws ReflectiveOperationException {
        var campo = PerfilFuncionario.class.getDeclaredField(nome);
        campo.setAccessible(true);
        campo.set(alvo, valor);
    }

    @Test
    void adicionarAEquipe_criaPendentePorPadrao() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.of(identidade(funcionarioId)));
        when(repository.findByEventoIdAndFuncionarioId(eventoId, funcionarioId))
            .thenReturn(Optional.empty());
        when(repository.save(any())).thenAnswer(invocacao -> invocacao.getArgument(0));

        var resposta = service.adicionarAEquipe(eventoId, requestValido());

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.PENDENTE);
        assertThat(resposta.nomeCompleto()).isEqualTo("Peão de Teste");
    }

    @Test
    void adicionarAEquipe_rejeitaEventoInexistente() {
        var eventoId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(false);

        assertThatThrownBy(() -> service.adicionarAEquipe(eventoId, requestValido()))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Evento não encontrado");
    }

    @Test
    void adicionarAEquipe_rejeitaEmailSemCadastro() {
        var eventoId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.adicionarAEquipe(eventoId, requestValido()))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Nenhum cadastro encontrado");
    }

    @Test
    void adicionarAEquipe_rejeitaDuplicataNoMesmoEvento() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.of(identidade(funcionarioId)));
        when(repository.findByEventoIdAndFuncionarioId(eventoId, funcionarioId))
            .thenReturn(Optional.of(new PerfilEvento(eventoId, funcionarioId, CargoFuncionario.CAIXA,
                "Bar de Fora", new BigDecimal("5000.00"), new BigDecimal("10000.00"))));

        assertThatThrownBy(() -> service.adicionarAEquipe(eventoId, requestValido()))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("já faz parte da equipe");
    }

    @Test
    void aprovar_marcaStatusAprovado() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        var perfilEvento = new PerfilEvento(eventoId, funcionarioId, CargoFuncionario.CAIXA,
            "Bar de Fora", new BigDecimal("5000.00"), new BigDecimal("10000.00"));
        when(repository.findById(any())).thenReturn(Optional.of(perfilEvento));
        when(perfilFuncionarioRepository.findById(funcionarioId))
            .thenReturn(Optional.of(identidade(funcionarioId)));

        var resposta = service.aprovar(UUID.randomUUID());

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.APROVADO);
    }
}
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

```bash
cd backend && mvn -q test -Dtest=PerfilEventoServiceTest
```

Esperado: FALHA — `PerfilEventoService` ainda não existe (erro de compilação).

- [ ] **Step 3: Digitar o service** — criar `backend/src/main/java/com/arena/rodeio/service/PerfilEventoService.java`:

```java
package com.arena.rodeio.service;

import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.AdicionarEquipeRequest;
import com.arena.rodeio.dto.PerfilEventoRequest;
import com.arena.rodeio.dto.PerfilEventoResponse;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;

@Service
public class PerfilEventoService {

    private final PerfilEventoRepository repository;
    private final PerfilFuncionarioRepository perfilFuncionarioRepository;
    private final EventoRepository eventoRepository;

    public PerfilEventoService(PerfilEventoRepository repository,
                               PerfilFuncionarioRepository perfilFuncionarioRepository,
                               EventoRepository eventoRepository) {
        this.repository = repository;
        this.perfilFuncionarioRepository = perfilFuncionarioRepository;
        this.eventoRepository = eventoRepository;
    }

    /**
     * Admin adiciona uma identidade JÁ CADASTRADA à equipe de um evento —
     * nasce PENDENTE (regra inegociável nº 5, por evento). O Database
     * Webhook do Supabase dispara o e-mail "Aprovar Peão" no INSERT.
     */
    @Transactional
    public PerfilEventoResponse adicionarAEquipe(UUID eventoId, AdicionarEquipeRequest request) {
        if (!eventoRepository.existsById(eventoId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Evento não encontrado.");
        }

        var funcionario = perfilFuncionarioRepository.findByEmailIgnoreCase(request.email().trim())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Nenhum cadastro encontrado com este e-mail. A pessoa precisa se cadastrar primeiro."));

        if (repository.findByEventoIdAndFuncionarioId(eventoId, funcionario.getId()).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Este funcionário já faz parte da equipe deste evento.");
        }

        var perfilEvento = new PerfilEvento(
            eventoId,
            funcionario.getId(),
            request.cargo(),
            request.areaTrabalho() == null ? null : request.areaTrabalho().trim(),
            request.limiteAtencao().setScale(2, RoundingMode.HALF_EVEN),
            request.limiteCritico().setScale(2, RoundingMode.HALF_EVEN));

        repository.save(perfilEvento);
        return PerfilEventoResponse.from(perfilEvento, funcionario);
    }

    @Transactional(readOnly = true)
    public List<PerfilEventoResponse> listarPorEvento(UUID eventoId) {
        var perfis = repository.findByEventoId(eventoId);
        var identidades = perfilFuncionarioRepository.findAllById(
            perfis.stream().map(PerfilEvento::getFuncionarioId).toList());
        var identidadePorId = identidades.stream()
            .collect(Collectors.toMap(PerfilFuncionario::getId, Function.identity()));

        return perfis.stream()
            .map(perfil -> PerfilEventoResponse.from(perfil, identidadePorId.get(perfil.getFuncionarioId())))
            .toList();
    }

    @Transactional
    public PerfilEventoResponse atualizar(UUID id, PerfilEventoRequest request) {
        var perfilEvento = buscarEntidade(id);
        perfilEvento.setCargo(request.cargo());
        perfilEvento.setAreaTrabalho(request.areaTrabalho() == null ? null : request.areaTrabalho().trim());
        perfilEvento.setLimiteAtencao(request.limiteAtencao().setScale(2, RoundingMode.HALF_EVEN));
        perfilEvento.setLimiteCritico(request.limiteCritico().setScale(2, RoundingMode.HALF_EVEN));

        return PerfilEventoResponse.from(perfilEvento, buscarIdentidade(perfilEvento.getFuncionarioId()));
    }

    /** Aprovação de Gerência: chamada pelo link "Aprovar Peão" do e-mail. Idempotente. */
    @Transactional
    public PerfilEventoResponse aprovar(UUID id) {
        var perfilEvento = buscarEntidade(id);
        perfilEvento.aprovar();
        return PerfilEventoResponse.from(perfilEvento, buscarIdentidade(perfilEvento.getFuncionarioId()));
    }

    /** Remove logicamente a pessoa da equipe DESTE evento — outros eventos não são afetados. */
    @Transactional
    public PerfilEventoResponse desativar(UUID id) {
        var perfilEvento = buscarEntidade(id);
        perfilEvento.desativar();
        return PerfilEventoResponse.from(perfilEvento, buscarIdentidade(perfilEvento.getFuncionarioId()));
    }

    private PerfilEvento buscarEntidade(UUID id) {
        return repository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Perfil de equipe não encontrado."));
    }

    private PerfilFuncionario buscarIdentidade(UUID funcionarioId) {
        return perfilFuncionarioRepository.findById(funcionarioId)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Funcionário não encontrado."));
    }
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

```bash
cd backend && mvn -q test -Dtest=PerfilEventoServiceTest
```

Esperado: PASS (5 testes).

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/service/PerfilEventoService.java \
        backend/src/test/java/com/arena/rodeio/service/PerfilEventoServiceTest.java
git commit -m "feat(back): PerfilEventoService (adicionar/listar/atualizar/aprovar/desativar)"
```

---

## Task 4: `PerfilEventoController`

**Files:**
- Create: `backend/src/main/java/com/arena/rodeio/controller/PerfilEventoController.java`

**Interfaces:**
- Consumes: `PerfilEventoService` (Task 3).
- Produces: `POST /api/eventos/{eventoId}/equipe`, `GET /api/eventos/{eventoId}/equipe`, `PUT /api/eventos/{eventoId}/equipe/{id}`, `DELETE /api/eventos/{eventoId}/equipe/{id}` — todos `hasRole('MASTER_ADMIN')`.

- [ ] **Step 1: Digitar o controller**

```java
package com.arena.rodeio.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.arena.rodeio.dto.AdicionarEquipeRequest;
import com.arena.rodeio.dto.PerfilEventoRequest;
import com.arena.rodeio.dto.PerfilEventoResponse;
import com.arena.rodeio.service.PerfilEventoService;

import jakarta.validation.Valid;

/**
 * Equipe de um evento específico (Contextos Hierárquicos, fatia 1) —
 * exclusivo do MASTER_ADMIN. eventoId explícito na URL (nunca estado
 * escondido — Recomendação de Arquitetura nº 6 do CLAUDE.md).
 */
@RestController
@RequestMapping("/api/eventos/{eventoId}/equipe")
public class PerfilEventoController {

    private final PerfilEventoService service;

    public PerfilEventoController(PerfilEventoService service) {
        this.service = service;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilEventoResponse adicionar(
            @PathVariable UUID eventoId,
            @Valid @RequestBody AdicionarEquipeRequest request) {
        return service.adicionarAEquipe(eventoId, request);
    }

    @GetMapping
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public List<PerfilEventoResponse> listar(@PathVariable UUID eventoId) {
        return service.listarPorEvento(eventoId);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilEventoResponse atualizar(
            @PathVariable UUID eventoId,
            @PathVariable UUID id,
            @Valid @RequestBody PerfilEventoRequest request) {
        return service.atualizar(id, request);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilEventoResponse desativar(@PathVariable UUID eventoId, @PathVariable UUID id) {
        return service.desativar(id);
    }
}
```

- [ ] **Step 2: Compilar**

```bash
cd backend && mvn -q compile
```

Esperado: compila sem erro.

- [ ] **Step 3: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/controller/PerfilEventoController.java
git commit -m "feat(back): endpoints de equipe por evento (/api/eventos/{eventoId}/equipe)"
```

---

## Task 5: Encolher `PerfilFuncionario` para identidade global

**Files:**
- Modify: `backend/src/main/java/com/arena/rodeio/model/PerfilFuncionario.java`
- Modify: `backend/src/main/java/com/arena/rodeio/dto/PerfilFuncionarioRequest.java`
- Modify: `backend/src/main/java/com/arena/rodeio/dto/PerfilFuncionarioResponse.java`
- Modify: `backend/src/main/java/com/arena/rodeio/service/PerfilFuncionarioService.java`
- Modify: `backend/src/main/java/com/arena/rodeio/controller/PerfilFuncionarioController.java`

**Interfaces:**
- Produces: `PerfilFuncionarioResponse` sem `cargo`/`statusAprovacao`/`areaTrabalho`/`limiteAtencao`/`limiteCritico`; `PerfilFuncionarioService` sem `aprovar()` (moveu para `PerfilEventoService`, Task 3).

- [ ] **Step 1: Substituir `PerfilFuncionario.java` inteiro**

```java
package com.arena.rodeio.model;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/**
 * Identidade global do funcionário, 1:1 com auth.users do Supabase
 * (a PK é o próprio id do usuário no Supabase Auth). Cargo, área de
 * trabalho, aprovação e limites de numerário migraram para PerfilEvento
 * (Contextos Hierárquicos, fatia 1) — não são mais compartilhados entre
 * eventos.
 *
 * A LINHA É CRIADA PELA TRIGGER do banco (002_perfis_funcionarios.sql,
 * atualizada em 013_perfis_evento.sql) no momento do cadastro — o
 * back-end apenas lê e atualiza, nunca insere.
 */
@Entity
@Table(name = "perfis_funcionarios")
public class PerfilFuncionario {

    /** Mesmo id de auth.users (claim "sub" do JWT). */
    @Id
    private UUID id;

    @Column(name = "nome_completo", nullable = false)
    private String nomeCompleto;

    @Column(nullable = false)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(name = "perfil_acesso", nullable = false, length = 20)
    private PerfilAcesso perfilAcesso;

    /** URL pública da foto no bucket fotos-funcionarios (Supabase Storage). */
    @Column(name = "foto_url", length = 500)
    private String fotoUrl;

    /**
     * PIN de 4 dígitos para acesso rápido em terminais compartilhados
     * (regra de negócio nº 4). Armazenar apenas o hash em módulos futuros.
     */
    @Column(name = "pin_hash")
    private String pinHash;

    @Column(nullable = false)
    private boolean ativo = true;

    @Column(name = "criado_em", nullable = false, updatable = false)
    private Instant criadoEm;

    @Column(name = "atualizado_em", nullable = false)
    private Instant atualizadoEm;

    protected PerfilFuncionario() {
        // exigido pelo JPA
    }

    @PreUpdate
    void aoAtualizar() {
        this.atualizadoEm = Instant.now();
    }

    // --- getters / setters ---

    public UUID getId() {
        return id;
    }

    public String getNomeCompleto() {
        return nomeCompleto;
    }

    public void setNomeCompleto(String nomeCompleto) {
        this.nomeCompleto = nomeCompleto;
    }

    public String getEmail() {
        return email;
    }

    public PerfilAcesso getPerfilAcesso() {
        return perfilAcesso;
    }

    public void setPerfilAcesso(PerfilAcesso perfilAcesso) {
        this.perfilAcesso = perfilAcesso;
    }

    public String getFotoUrl() {
        return fotoUrl;
    }

    public void setFotoUrl(String fotoUrl) {
        this.fotoUrl = fotoUrl;
    }

    public String getPinHash() {
        return pinHash;
    }

    public void setPinHash(String pinHash) {
        this.pinHash = pinHash;
    }

    public boolean isAtivo() {
        return ativo;
    }

    public void setAtivo(boolean ativo) {
        this.ativo = ativo;
    }

    public Instant getCriadoEm() {
        return criadoEm;
    }

    public Instant getAtualizadoEm() {
        return atualizadoEm;
    }
}
```

- [ ] **Step 2: Substituir `PerfilFuncionarioRequest.java` inteiro**

```java
package com.arena.rodeio.dto;

import jakarta.validation.constraints.NotBlank;

/**
 * Payload de atualização da identidade global (o perfil é CRIADO pela
 * trigger do banco; e-mail pertence ao Supabase Auth, não editável por
 * aqui). Cargo/área/limites/aprovação migraram para PerfilEvento
 * (Contextos Hierárquicos, fatia 1).
 */
public record PerfilFuncionarioRequest(

    @NotBlank(message = "Informe o nome completo do funcionário.")
    String nomeCompleto
) {}
```

- [ ] **Step 3: Substituir `PerfilFuncionarioResponse.java` inteiro**

```java
package com.arena.rodeio.dto;

import java.time.Instant;
import java.util.UUID;

import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.PerfilFuncionario;

public record PerfilFuncionarioResponse(
    UUID id,
    String nomeCompleto,
    String email,
    PerfilAcesso perfilAcesso,
    String fotoUrl,
    boolean ativo,
    Instant criadoEm,
    Instant atualizadoEm
) {

    public static PerfilFuncionarioResponse from(PerfilFuncionario perfil) {
        return new PerfilFuncionarioResponse(
            perfil.getId(),
            perfil.getNomeCompleto(),
            perfil.getEmail(),
            perfil.getPerfilAcesso(),
            perfil.getFotoUrl(),
            perfil.isAtivo(),
            perfil.getCriadoEm(),
            perfil.getAtualizadoEm());
    }
}
```

- [ ] **Step 4: Substituir `PerfilFuncionarioService.java` inteiro**

```java
package com.arena.rodeio.service;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.PerfilFuncionarioRequest;
import com.arena.rodeio.dto.PerfilFuncionarioResponse;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;

@Service
public class PerfilFuncionarioService {

    private final PerfilFuncionarioRepository repository;

    public PerfilFuncionarioService(PerfilFuncionarioRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<PerfilFuncionarioResponse> listar() {
        return repository.findAll().stream()
            .map(PerfilFuncionarioResponse::from)
            .toList();
    }

    /** O id do perfil É o id do usuário no Supabase (claim "sub" do JWT). */
    @Transactional(readOnly = true)
    public PerfilFuncionarioResponse buscarPorId(UUID id) {
        return PerfilFuncionarioResponse.from(buscarEntidade(id));
    }

    @Transactional
    public PerfilFuncionarioResponse atualizar(UUID id, PerfilFuncionarioRequest request) {
        var perfil = buscarEntidade(id);
        perfil.setNomeCompleto(request.nomeCompleto().trim());
        return PerfilFuncionarioResponse.from(perfil);
    }

    /** Desativação lógica (kill-switch global): histórico financeiro nunca é apagado. */
    @Transactional
    public PerfilFuncionarioResponse desativar(UUID id) {
        var perfil = buscarEntidade(id);
        perfil.setAtivo(false);
        return PerfilFuncionarioResponse.from(perfil);
    }

    private PerfilFuncionario buscarEntidade(UUID id) {
        return repository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Funcionário não encontrado."));
    }
}
```

- [ ] **Step 5: Substituir `PerfilFuncionarioController.java` inteiro**

```java
package com.arena.rodeio.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arena.rodeio.dto.PerfilFuncionarioRequest;
import com.arena.rodeio.dto.PerfilFuncionarioResponse;
import com.arena.rodeio.service.PerfilFuncionarioService;

import jakarta.validation.Valid;

/**
 * Gestão da identidade global (rotas autenticadas). Não há POST de
 * criação: o perfil nasce automaticamente via trigger no cadastro do
 * Supabase Auth. Cargo/área/limites/aprovação por evento vivem em
 * PerfilEventoController (Contextos Hierárquicos, fatia 1).
 */
@RestController
@RequestMapping("/api/funcionarios")
public class PerfilFuncionarioController {

    private final PerfilFuncionarioService service;

    public PerfilFuncionarioController(PerfilFuncionarioService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public List<PerfilFuncionarioResponse> listar() {
        return service.listar();
    }

    /** Perfil do funcionário logado ("sub" do JWT do Supabase). */
    @GetMapping("/me")
    public PerfilFuncionarioResponse meuPerfil(@AuthenticationPrincipal Jwt jwt) {
        return service.buscarPorId(UUID.fromString(jwt.getSubject()));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilFuncionarioResponse buscarPorId(@PathVariable UUID id) {
        return service.buscarPorId(id);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilFuncionarioResponse atualizar(
            @PathVariable UUID id,
            @Valid @RequestBody PerfilFuncionarioRequest request) {
        return service.atualizar(id, request);
    }

    /** Desativação lógica — nunca apagamos histórico financeiro. */
    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilFuncionarioResponse desativar(@PathVariable UUID id) {
        return service.desativar(id);
    }
}
```

- [ ] **Step 6: Compilar** (vai falhar até os Tasks 6–8 também serem aplicados, já que `AprovacaoController`/`WebhookController`/`CaixaService` ainda referenciam os campos removidos)

```bash
cd backend && mvn -q compile
```

Esperado nesta etapa: FALHA com erros em `AprovacaoController`, `WebhookController`, `CaixaService` (métodos/campos removidos) — é o esperado, corrigido nas próximas 3 tasks. Não faça commit ainda se a falha for em outro arquivo além desses três.

- [ ] **Step 7: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/model/PerfilFuncionario.java \
        backend/src/main/java/com/arena/rodeio/dto/PerfilFuncionarioRequest.java \
        backend/src/main/java/com/arena/rodeio/dto/PerfilFuncionarioResponse.java \
        backend/src/main/java/com/arena/rodeio/service/PerfilFuncionarioService.java \
        backend/src/main/java/com/arena/rodeio/controller/PerfilFuncionarioController.java
git commit -m "refactor(back): encolhe PerfilFuncionario para identidade global"
```

---

## Addendum to Task 5 (found during execution, not in the original plan)

Compiling after the shrink surfaced a real gap: `SupabaseJwtAuthenticationConverter`
(`backend/src/main/java/com/arena/rodeio/config/SupabaseJwtAuthenticationConverter.java`)
also called `perfil.getStatusAprovacao()` to decide whether to grant any
`ROLE_*` authority at all — this is the actual backend RBAC enforcement
(regra inegociável nº 6), not just a UX gate. Fixed by:
- `PerfilEventoRepository` gains `existsByFuncionarioIdAndStatusAprovacao(UUID, StatusAprovacao)`.
- The converter now grants a role only if
  `perfilEventoRepository.existsByFuncionarioIdAndStatusAprovacao(userId, StatusAprovacao.APROVADO)`
  is true (same "approved in at least one event" aggregation as the
  frontend's `lib/auth.tsx` gate from Task 9), then resolves the role
  itself from `PerfilFuncionario.getPerfilAcesso()` unchanged.

`perfil_acesso` (the role value) stays entirely global — only the
approval gate that unlocks it moved. Committed together with Task 5
(commit `bd0c650`).

---

## Task 6: Renomear o token de aprovação para `perfilEventoId`

**Files:**
- Modify: `backend/src/main/java/com/arena/rodeio/service/AprovacaoTokenService.java`
- Modify: `backend/src/main/java/com/arena/rodeio/controller/AprovacaoController.java`

**Interfaces:**
- Consumes: `PerfilEventoService.aprovar(UUID)` (Task 3).
- Produces: `GET /api/auth/aprovar?perfilEventoId=...&token=...` (era `?userId=...`).

- [ ] **Step 1: Substituir `AprovacaoTokenService.java` inteiro** (mesma lógica HMAC, só o nome do parâmetro muda de `userId` para `perfilEventoId` — a aprovação agora é por par funcionário+evento, não só por funcionário)

```java
package com.arena.rodeio.service;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * O link "Aprovar Peão" do e-mail é público (a gerência clica sem estar
 * logada), então ele carrega um token HMAC-SHA256 do perfilEventoId
 * assinado com um segredo do servidor. Sem o token correto, o endpoint de
 * aprovação recusa. A aprovação é por par (funcionário, evento) —
 * Contextos Hierárquicos, fatia 1 — por isso o token identifica o
 * perfilEventoId, não mais só o funcionário.
 */
@Service
public class AprovacaoTokenService {

    private static final String ALGORITMO = "HmacSHA256";

    private final String segredo;

    public AprovacaoTokenService(@Value("${app.seguranca.aprovacao-secret}") String segredo) {
        this.segredo = segredo;
    }

    public String gerarToken(UUID perfilEventoId) {
        try {
            var mac = Mac.getInstance(ALGORITMO);
            mac.init(new SecretKeySpec(segredo.getBytes(StandardCharsets.UTF_8), ALGORITMO));
            byte[] assinatura = mac.doFinal(perfilEventoId.toString().getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(assinatura);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Falha ao gerar token de aprovação", exception);
        }
    }

    /** Comparação em tempo constante para evitar timing attacks. */
    public boolean validarToken(UUID perfilEventoId, String token) {
        byte[] esperado = gerarToken(perfilEventoId).getBytes(StandardCharsets.UTF_8);
        byte[] recebido = token.getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(esperado, recebido);
    }
}
```

- [ ] **Step 2: Substituir `AprovacaoController.java` inteiro**

```java
package com.arena.rodeio.controller;

import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.HtmlUtils;

import com.arena.rodeio.service.AprovacaoTokenService;
import com.arena.rodeio.service.PerfilEventoService;

/**
 * Endpoint público clicado pela gerência a partir do e-mail "Aprovar Peão".
 * A proteção é o token HMAC embutido no link — sem ele, nada é aprovado.
 * A aprovação é POR EVENTO (Contextos Hierárquicos, fatia 1): o link
 * identifica o perfilEventoId, não mais só o funcionário.
 */
@RestController
@RequestMapping("/api/auth")
public class AprovacaoController {

    private final PerfilEventoService perfilEventoService;
    private final AprovacaoTokenService tokenService;

    public AprovacaoController(PerfilEventoService perfilEventoService,
                               AprovacaoTokenService tokenService) {
        this.perfilEventoService = perfilEventoService;
        this.tokenService = tokenService;
    }

    @GetMapping(value = "/aprovar", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> aprovar(@RequestParam UUID perfilEventoId,
                                          @RequestParam String token) {
        if (!tokenService.validarToken(perfilEventoId, token)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(pagina("Link inválido",
                    "Este link de aprovação não é válido. Use o botão do e-mail original."));
        }

        try {
            var perfil = perfilEventoService.aprovar(perfilEventoId);
            var nome = perfil.nomeCompleto().isBlank() ? perfil.email() : perfil.nomeCompleto();
            return ResponseEntity.ok(
                pagina("Porteira liberada!",
                    HtmlUtils.htmlEscape(nome) + " foi aprovado e já pode entrar na arena."));
        } catch (ResponseStatusException exception) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(pagina("Cadastro não encontrado",
                    "Este cadastro não existe mais no sistema."));
        }
    }

    private String pagina(String titulo, String mensagem) {
        return """
            <!DOCTYPE html>
            <html lang="pt-BR">
            <head><meta charset="UTF-8"><title>%s — Controle da Arena</title></head>
            <body style="margin:0;background:#120a05;font-family:Arial,Helvetica,sans-serif;
                         display:flex;align-items:center;justify-content:center;min-height:100vh;">
              <div style="background:#2b1a0e;border:1px solid #6f4a2f;border-radius:16px;
                          padding:48px;max-width:420px;text-align:center;">
                <div style="color:#d4af37;font-size:22px;font-weight:bold;letter-spacing:2px;
                            margin-bottom:8px;">CONTROLE DA ARENA</div>
                <h1 style="color:#f2dd94;font-size:24px;margin:24px 0 12px;">%s</h1>
                <p style="color:#e0c3a0;font-size:15px;margin:0;">%s</p>
              </div>
            </body>
            </html>
            """.formatted(HtmlUtils.htmlEscape(titulo), HtmlUtils.htmlEscape(titulo), mensagem);
    }
}
```

- [ ] **Step 3: Compilar**

```bash
cd backend && mvn -q compile
```

Esperado: só `WebhookController`/`CaixaService` ainda com erro (Tasks 7–8).

- [ ] **Step 4: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/service/AprovacaoTokenService.java \
        backend/src/main/java/com/arena/rodeio/controller/AprovacaoController.java
git commit -m "refactor(back): aprovacao passa a identificar perfilEventoId"
```

---

## Task 7: Repontar o `WebhookController` para `perfis_evento`

**Files:**
- Modify: `backend/src/main/java/com/arena/rodeio/controller/WebhookController.java`

**Interfaces:**
- Consumes: `PerfilFuncionarioRepository.findById(UUID)`.

- [ ] **Step 1: Substituir `WebhookController.java` inteiro**

```java
package com.arena.rodeio.controller;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arena.rodeio.dto.SupabaseWebhookPayload;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;
import com.arena.rodeio.service.AprovacaoTokenService;
import com.arena.rodeio.service.EmailService;

/**
 * Recebe o Database Webhook do Supabase disparado a cada INSERT em
 * perfis_evento (ou seja, a cada vez que o Admin adiciona alguém à
 * equipe de um evento — Contextos Hierárquicos, fatia 1).
 *
 * Configuração no Supabase: Database > Webhooks > editar o webhook
 * existente
 *   - Table: perfis_evento (era perfis_funcionarios) | Events: INSERT
 *   - URL: {APP_PUBLIC_BASE_URL}/api/webhooks/novo-cadastro
 *   - HTTP Header: X-Webhook-Secret = {APP_WEBHOOK_SECRET}
 */
@RestController
@RequestMapping("/api/webhooks")
public class WebhookController {

    private static final Logger log = LoggerFactory.getLogger(WebhookController.class);

    private final EmailService emailService;
    private final AprovacaoTokenService tokenService;
    private final PerfilFuncionarioRepository perfilFuncionarioRepository;
    private final String webhookSecret;
    private final String publicBaseUrl;

    public WebhookController(EmailService emailService,
                             AprovacaoTokenService tokenService,
                             PerfilFuncionarioRepository perfilFuncionarioRepository,
                             @Value("${app.seguranca.webhook-secret}") String webhookSecret,
                             @Value("${app.public-base-url}") String publicBaseUrl) {
        this.emailService = emailService;
        this.tokenService = tokenService;
        this.perfilFuncionarioRepository = perfilFuncionarioRepository;
        this.webhookSecret = webhookSecret;
        this.publicBaseUrl = publicBaseUrl;
    }

    @PostMapping("/novo-cadastro")
    public ResponseEntity<Void> novoCadastro(
            @RequestHeader(value = "X-Webhook-Secret", required = false) String secretRecebido,
            @RequestBody SupabaseWebhookPayload payload) {

        if (!segredoValido(secretRecebido)) {
            log.warn("Webhook recusado: segredo ausente ou inválido.");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        if (!"INSERT".equalsIgnoreCase(payload.type())
                || !"perfis_evento".equals(payload.table())
                || payload.registro() == null) {
            // Evento que não interessa; responde 200 para o Supabase não reenviar
            return ResponseEntity.ok().build();
        }

        var perfilEventoId = UUID.fromString(String.valueOf(payload.registro().get("id")));
        var funcionarioId = UUID.fromString(String.valueOf(payload.registro().get("funcionario_id")));

        var funcionario = perfilFuncionarioRepository.findById(funcionarioId).orElse(null);
        if (funcionario == null) {
            log.warn("Webhook: funcionário {} não encontrado para o perfil de equipe {}",
                funcionarioId, perfilEventoId);
            return ResponseEntity.ok().build();
        }

        var linkAprovacao = "%s/api/auth/aprovar?perfilEventoId=%s&token=%s"
            .formatted(publicBaseUrl, perfilEventoId, tokenService.gerarToken(perfilEventoId));

        emailService.enviarPedidoAprovacao(funcionario.getNomeCompleto(), funcionario.getEmail(), linkAprovacao);
        log.info("Pedido de aprovação enviado à gerência para o perfil de equipe {}", perfilEventoId);

        return ResponseEntity.ok().build();
    }

    private boolean segredoValido(String recebido) {
        if (recebido == null) {
            return false;
        }
        return MessageDigest.isEqual(
            webhookSecret.getBytes(StandardCharsets.UTF_8),
            recebido.getBytes(StandardCharsets.UTF_8));
    }
}
```

- [ ] **Step 2: Compilar**

```bash
cd backend && mvn -q compile
```

Esperado: só `CaixaService` ainda com erro (Task 8).

- [ ] **Step 3: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/controller/WebhookController.java
git commit -m "refactor(back): webhook de aprovacao passa a observar perfis_evento"
```

---

## Task 8: `CaixaService` — limiares temporários (sem `PerfilFuncionario`)

**Files:**
- Modify: `backend/src/main/java/com/arena/rodeio/service/CaixaService.java`

**Interfaces:**
- Produces: `CaixaService.avaliarNivelAlerta(UUID, BigDecimal)` usando limiares fixos; `fechar(...)` resolve valor/hora só global (sem override por área).

- [ ] **Step 1: Substituir `CaixaService.java` inteiro**

```java
package com.arena.rodeio.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.AberturaCaixaRequest;
import com.arena.rodeio.dto.CaixaResponse;
import com.arena.rodeio.dto.FecharCaixaRequest;
import com.arena.rodeio.dto.SangriaRequest;
import com.arena.rodeio.dto.SangriaResponse;
import com.arena.rodeio.dto.SangriaResumoResponse;
import com.arena.rodeio.model.Caixa;
import com.arena.rodeio.model.FormaPagamento;
import com.arena.rodeio.model.NivelAlertaNumerario;
import com.arena.rodeio.model.Sangria;
import com.arena.rodeio.model.StatusCaixa;
import com.arena.rodeio.repository.CaixaRepository;
import com.arena.rodeio.repository.SangriaRepository;
import com.arena.rodeio.repository.VendaRepository;

@Service
public class CaixaService {

    /**
     * Limiares TEMPORÁRIOS (Contextos Hierárquicos, fatia 1): os limites
     * por operador migraram de PerfilFuncionario para PerfilEvento, mas
     * Caixa ainda não carrega evento_id (fatia 2), então ainda não há como
     * resolver qual PerfilEvento vale para um caixa aberto. Até lá, todo
     * mundo usa os mesmos limiares (idênticos aos defaults de coluna de
     * antes). Decisão confirmada do plano da fatia 1 — não antecipar
     * evento_id em Caixa.
     */
    private static final BigDecimal LIMITE_ATENCAO_PADRAO = new BigDecimal("5000.00");
    private static final BigDecimal LIMITE_CRITICO_PADRAO = new BigDecimal("10000.00");

    private final CaixaRepository caixaRepository;
    private final VendaRepository vendaRepository;
    private final SangriaRepository sangriaRepository;
    private final ValorHoraService valorHoraService;

    public CaixaService(CaixaRepository caixaRepository,
                        VendaRepository vendaRepository,
                        SangriaRepository sangriaRepository,
                        ValorHoraService valorHoraService) {
        this.caixaRepository = caixaRepository;
        this.vendaRepository = vendaRepository;
        this.sangriaRepository = sangriaRepository;
        this.valorHoraService = valorHoraService;
    }

    @Transactional
    public CaixaResponse abrir(UUID adminId, AberturaCaixaRequest request) {
        var operadorId = request.operadorId();

        if (caixaRepository.existsByOperadorIdAndStatus(operadorId, StatusCaixa.ABERTO)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Este operador já tem um caixa aberto. Feche o turno atual antes de abrir outro.");
        }

        var saldoInicial = request.saldoInicial().setScale(2, RoundingMode.HALF_EVEN);
        var caixa = caixaRepository.save(new Caixa(operadorId, adminId, saldoInicial));

        return CaixaResponse.from(caixa, saldoInicial, avaliarNivelAlerta(operadorId, saldoInicial));
    }

    @Transactional
    public SangriaResponse registrarSangria(UUID caixaId, UUID adminId, SangriaRequest request) {
        var caixa = buscarCaixaAberto(caixaId);
        var valor = request.valor().setScale(2, RoundingMode.HALF_EVEN);

        var saldoAtual = calcularSaldoEmEspecie(caixa);
        if (valor.compareTo(saldoAtual) > 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                "Sangria de R$ %s maior que o dinheiro em caixa (R$ %s)."
                    .formatted(valor, saldoAtual));
        }

        var sangria = sangriaRepository.save(new Sangria(caixa, adminId, valor));

        return SangriaResponse.from(sangria, saldoAtual.subtract(valor));
    }

    @Transactional(readOnly = true)
    public List<SangriaResumoResponse> listarTodasSangrias() {
        return sangriaRepository.findAllByOrderByRegistradaEmDesc().stream()
            .map(SangriaResumoResponse::from)
            .toList();
    }

    /**
     * Fechamento de caixa: exclusivo do MASTER_ADMIN (regra inegociável nº 7).
     * TEMPORÁRIO (fatia 1): a área do operador não é mais lida aqui (saiu
     * de PerfilFuncionario); sem evento_id em Caixa ainda não há como
     * resolver o PerfilEvento certo, então o valor/hora snapshot usa só o
     * valor GLOBAL até a fatia 2 restaurar o override por área.
     */
    @Transactional
    public CaixaResponse fechar(UUID caixaId, FecharCaixaRequest request) {
        var caixa = caixaRepository.findById(caixaId)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Caixa não encontrado."));

        if (!caixa.estaAberto()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Este caixa já foi fechado.");
        }

        var saldoEmEspecie = calcularSaldoEmEspecie(caixa);
        var valorFinal = request.valorFinalConfirmado().setScale(2, RoundingMode.HALF_EVEN);

        var valorHoraAplicado = valorHoraService.resolverValorHoraEfetivoAgora(null).orElse(null);
        var minutosTrabalhados = Duration.between(caixa.getDataAbertura(), Instant.now()).toMinutes();
        var valorTotalCalculado = valorHoraAplicado == null
            ? null
            : valorHoraAplicado.multiply(BigDecimal.valueOf(minutosTrabalhados))
                .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_EVEN);

        caixa.fechar(valorFinal, request.motivo().trim(), valorHoraAplicado, valorTotalCalculado);

        return CaixaResponse.from(caixa, saldoEmEspecie, avaliarNivelAlerta(caixa.getOperadorId(), saldoEmEspecie));
    }

    @Transactional(readOnly = true)
    public List<CaixaResponse> listarAbertos() {
        return caixaRepository.findByStatus(StatusCaixa.ABERTO).stream()
            .map(this::paraResponse)
            .toList();
    }

    @Transactional(readOnly = true)
    public List<CaixaResponse> listarFechados() {
        return caixaRepository.findByStatusOrderByDataFechamentoDesc(StatusCaixa.FECHADO).stream()
            .map(this::paraResponse)
            .toList();
    }

    @Transactional(readOnly = true)
    public Optional<CaixaResponse> buscarMeuCaixaAberto(UUID operadorId) {
        return caixaRepository.findByOperadorIdAndStatus(operadorId, StatusCaixa.ABERTO)
            .map(this::paraResponse);
    }

    private CaixaResponse paraResponse(Caixa caixa) {
        var saldoEmEspecie = calcularSaldoEmEspecie(caixa);
        return CaixaResponse.from(caixa, saldoEmEspecie, avaliarNivelAlerta(caixa.getOperadorId(), saldoEmEspecie));
    }

    /**
     * Regra de negócio nº 2 (revisada): escala o alerta de numerário contra
     * limiares fixos temporários (ver comentário da constante no topo da
     * classe) — nunca bloqueia venda, apenas informa a gerência.
     */
    public NivelAlertaNumerario avaliarNivelAlerta(UUID operadorId, BigDecimal saldoEmEspecie) {
        return NivelAlertaNumerario.avaliar(saldoEmEspecie, LIMITE_ATENCAO_PADRAO, LIMITE_CRITICO_PADRAO);
    }

    /**
     * Fonte única da verdade do dinheiro físico no caixa:
     * saldo_inicial + vendas em DINHEIRO − sangrias, tudo somado no banco.
     */
    public BigDecimal calcularSaldoEmEspecie(Caixa caixa) {
        var vendasEmDinheiro =
            vendaRepository.somarPorCaixaEFormaPagamento(caixa.getId(), FormaPagamento.DINHEIRO);
        var sangrias = sangriaRepository.somarPorCaixa(caixa.getId());

        return caixa.getSaldoInicial()
            .add(vendasEmDinheiro)
            .subtract(sangrias)
            .setScale(2, RoundingMode.HALF_EVEN);
    }

    /** Carrega o caixa e garante que está ABERTO (usado também pelo VendaService). */
    public Caixa buscarCaixaAberto(UUID caixaId) {
        var caixa = caixaRepository.findById(caixaId)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Caixa não encontrado."));

        if (!caixa.estaAberto()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Este caixa já foi fechado. Nenhum lançamento é permitido.");
        }
        return caixa;
    }
}
```

- [ ] **Step 2: Rodar toda a suíte de testes do back-end**

```bash
cd backend && mvn -q test
```

Esperado: PASS em todos os testes (incluindo `EventoServiceTest` e `PerfilEventoServiceTest`, que não foram tocados por esta task).

- [ ] **Step 3: Commit**

```bash
git add backend/src/main/java/com/arena/rodeio/service/CaixaService.java
git commit -m "refactor(back): CaixaService usa limiares temporarios ate Caixa ganhar evento_id"
```

---

## Addendum to Task 11 (found during execution, not in the original plan)

Type-checking after shrinking `FuncionarioApi` surfaced a much larger blast
radius than scoped: `useAdminAbrirCaixa.ts` (Abrir Caixa), `useCentroOperacoes.ts`
(Centro de Operações/AdminLandingPage), `useHistoricoTurnos.ts`, and
`useScorecard.ts` all read `statusAprovacao`/`areaTrabalho` straight off
`FuncionarioApi`. Since these screens are still global (no per-event
scoping until fatia 4+), the fix was a new aggregate endpoint rather
than bolting an evento-selector onto four unrelated screens:
- Backend: `EquipeResumoResponse` DTO, `PerfilEventoService.listarResumoGlobal()`
  (aggregates every `PerfilEvento` per funcionário — APROVADO if approved
  in any event, area from the most recently updated row), exposed via
  new `EquipeResumoController` at `GET /api/equipe`.
- Frontend: `listarEquipeResumo()` in `lib/api.ts`; all four hooks now
  read from it instead of `listarFuncionarios()`, keying by `funcionarioId`
  instead of the old `id`.

Committed as `fe5edca` (backend) and `50c8acc` (frontend, alongside the
originally-planned Task 11 work).

---

## Task 9: `lib/auth.tsx` — status de aprovação agregado por `perfis_evento`

**Files:**
- Modify: `frontend/src/lib/auth.tsx`

**Interfaces:**
- Consumes: tabela `perfis_evento` via Supabase client direto (RLS da migration 013 permite `funcionario_id = auth.uid()`).
- Produces: `PerfilUsuario.statusAprovacao` continua `"PENDENTE" | "APROVADO" | "REJEITADO"` (nenhuma mudança no tipo — só na origem do dado). `ProtectedRoute`/`AuthPage` não mudam.

- [ ] **Step 1: Substituir a função `buscarPerfil` (e adicionar o agregador)**

Em `frontend/src/lib/auth.tsx`, substituir o bloco (linhas 31–52 no arquivo atual):

```ts
async function buscarPerfil(
  userId: string,
  email: string,
): Promise<PerfilUsuario | null> {
  const { data, error } = await getSupabase()
    .from("perfis_funcionarios")
    .select("nome_completo, status_aprovacao, perfil_acesso")
    .eq("id", userId)
    .single();

  if (error || !data) {
    return null;
  }

  return {
    id: userId,
    email,
    nomeCompleto: data.nome_completo ?? "",
    statusAprovacao: data.status_aprovacao,
    perfilAcesso: (data.perfil_acesso ?? "OPERADOR") as PerfilAcesso,
  };
}
```

por:

```ts
type StatusAprovacaoEvento = "PENDENTE" | "APROVADO" | "REJEITADO";

/**
 * Aprovação de Gerência passa a ser por evento (Contextos Hierárquicos,
 * fatia 1): sem nenhuma tela de seleção de evento ainda no login,
 * "aprovado em pelo menos um evento" é o equivalente mais próximo do
 * antigo gate global — quem nunca foi adicionado a nenhum evento cai em
 * PENDENTE, igual ao comportamento de antes de existir qualquer evento.
 */
function agregarStatusAprovacao(
  perfisEvento: Array<{ status_aprovacao: StatusAprovacaoEvento }>,
): StatusAprovacaoEvento {
  if (perfisEvento.some((perfil) => perfil.status_aprovacao === "APROVADO")) {
    return "APROVADO";
  }
  if (perfisEvento.some((perfil) => perfil.status_aprovacao === "PENDENTE")) {
    return "PENDENTE";
  }
  return perfisEvento.length > 0 ? "REJEITADO" : "PENDENTE";
}

async function buscarPerfil(
  userId: string,
  email: string,
): Promise<PerfilUsuario | null> {
  const supabase = getSupabase();

  const [identidade, perfisEvento] = await Promise.all([
    supabase
      .from("perfis_funcionarios")
      .select("nome_completo, perfil_acesso")
      .eq("id", userId)
      .single(),
    supabase
      .from("perfis_evento")
      .select("status_aprovacao")
      .eq("funcionario_id", userId),
  ]);

  if (identidade.error || !identidade.data) {
    return null;
  }

  return {
    id: userId,
    email,
    nomeCompleto: identidade.data.nome_completo ?? "",
    perfilAcesso: (identidade.data.perfil_acesso ?? "OPERADOR") as PerfilAcesso,
    statusAprovacao: agregarStatusAprovacao(perfisEvento.data ?? []),
  };
}
```

- [ ] **Step 2: Rodar o type-check do front-end**

```bash
cd frontend && npx tsc --noEmit
```

Esperado: sem erros novos relacionados a `auth.tsx`.

- [ ] **Step 3: Testar manualmente** — com o back-end e front-end rodando (ver Task 14), logar com uma conta que ainda não tem nenhum `perfis_evento`: deve continuar na tela "Cadastro enviado, aguardando aprovação" (mesmo comportamento de antes).

- [ ] **Step 4: Commit**

```bash
git add frontend/src/lib/auth.tsx
git commit -m "feat(front): status de aprovacao agregado por perfis_evento"
```

---

## Task 10: `AuthPage.tsx` — Cadastro perde "Área de Trabalho"

**Files:**
- Modify: `frontend/src/pages/AuthPage.tsx`

**Interfaces:**
- Produces: `signUp` não envia mais `area_trabalho` nos metadados; formulário de Cadastro sem o campo.

- [ ] **Step 1: Remover o import e o estado de `areaTrabalho`**

Remover a linha `import { AREAS_TRABALHO } from "../constants/areasTrabalho";` (linha 31) e a linha `const [areaTrabalho, setAreaTrabalho] = useState("");` (linha 549).

- [ ] **Step 2: Remover `areaTrabalho` de `FieldErrors` e de `validate(...)`**

Remover `areaTrabalho?: string;` da interface `FieldErrors` (linha 51).

Mudar a assinatura de `validate` de:
```ts
function validate(
  mode: AuthMode,
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string,
  areaTrabalho: string,
  foto: File | null,
): FieldErrors {
```
para:
```ts
function validate(
  mode: AuthMode,
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string,
  foto: File | null,
): FieldErrors {
```

Remover o bloco:
```ts
if (!areaTrabalho) {
  errors.areaTrabalho = "Selecione a área de trabalho.";
}
```

- [ ] **Step 3: Atualizar o call site de `validate`**

De:
```ts
const validationErrors = validate(
  mode,
  fullName,
  email,
  password,
  confirmPassword,
  areaTrabalho,
  foto,
);
```
para:
```ts
const validationErrors = validate(
  mode,
  fullName,
  email,
  password,
  confirmPassword,
  foto,
);
```

- [ ] **Step 4: Remover `area_trabalho` do `signUp`**

De:
```ts
const { error } = await supabase.auth.signUp({
  ...credentials,
  options: {
    data: {
      full_name: fullName.trim(),
      area_trabalho: areaTrabalho,
      foto_url: fotoUrl,
    },
  },
});
```
para:
```ts
const { error } = await supabase.auth.signUp({
  ...credentials,
  options: {
    data: {
      full_name: fullName.trim(),
      foto_url: fotoUrl,
    },
  },
});
```

- [ ] **Step 5: Remover os dois resets de `areaTrabalho`**

Remover `setAreaTrabalho("");` de `switchMode(...)` e do bloco pós-cadastro (`setStatus({ kind: "registered" })`).

- [ ] **Step 6: Remover o `<SelectField>` de Área de Trabalho do JSX**

Remover o bloco:
```jsx
<SelectField
  id="register-area"
  label="Área de trabalho"
  value={areaTrabalho}
  options={AREAS_TRABALHO}
  error={errors.areaTrabalho}
  onChange={(value) => {
    setAreaTrabalho(value);
    clearFieldError("areaTrabalho");
  }}
/>
```

O componente `SelectField` (função interna, linhas 344–394) fica sem nenhum consumidor — pode ser removido do arquivo (dead code) ou deixado (baixo custo); remover é o mais limpo já que nada mais o usa.

- [ ] **Step 7: Rodar o type-check e testar manualmente**

```bash
cd frontend && npx tsc --noEmit
```

Testar: abrir `/auth`, ir para Cadastro, confirmar que não há mais campo de Área de Trabalho e que o cadastro completa normalmente.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/pages/AuthPage.tsx
git commit -m "feat(front): cadastro nao pede mais area de trabalho"
```

---

## Task 11: `lib/api.ts` — API de equipe por evento

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Produces: `PerfilEventoApi`, `listarEquipeDoEvento(eventoId)`, `adicionarAEquipe(eventoId, dados)`, `atualizarPerfilEvento(eventoId, perfilEventoId, dados)`. Remove: `FuncionarioApi.cargo/statusAprovacao/areaTrabalho/limiteAtencao/limiteCritico`, `atualizarFuncionario` (nada mais o chama após o Task 13).

- [ ] **Step 1: Encolher `FuncionarioApi`**

De:
```ts
export interface FuncionarioApi {
  id: string;
  nomeCompleto: string;
  email: string;
  cargo: string;
  statusAprovacao: "PENDENTE" | "APROVADO" | "REJEITADO";
  perfilAcesso: "MASTER_ADMIN" | "OPERADOR";
  areaTrabalho: string | null;
  fotoUrl: string | null;
  limiteAtencao: number;
  limiteCritico: number;
  ativo: boolean;
}
```
para:
```ts
export interface FuncionarioApi {
  id: string;
  nomeCompleto: string;
  email: string;
  perfilAcesso: "MASTER_ADMIN" | "OPERADOR";
  fotoUrl: string | null;
  ativo: boolean;
}
```

- [ ] **Step 2: Remover `atualizarFuncionario`** (o bloco inteiro da função, já que nada mais a chamará após o Task 13 repontar `EditarLimitesModal`).

- [ ] **Step 3: Adicionar a seção de equipe por evento** — inserir logo após o bloco de `listarFuncionarios`/antes da seção `// Evento (Sprint 1)`:

```ts
// ---------------------------------------------------------------------------
// Equipe por evento (Contextos Hierárquicos, fatia 1) — cargo, área,
// aprovação e limites de numerário não são mais globais por funcionário.
// ---------------------------------------------------------------------------

export interface PerfilEventoApi {
  id: string;
  eventoId: string;
  funcionarioId: string;
  nomeCompleto: string;
  email: string;
  fotoUrl: string | null;
  perfilAcesso: "MASTER_ADMIN" | "OPERADOR";
  cargo: string;
  areaTrabalho: string | null;
  statusAprovacao: "PENDENTE" | "APROVADO" | "REJEITADO";
  limiteAtencao: number;
  limiteCritico: number;
  ativo: boolean;
}

/** Exclusivo do Admin — equipe (perfis de evento) do evento selecionado. */
export function listarEquipeDoEvento(eventoId: string): Promise<PerfilEventoApi[]> {
  return request<PerfilEventoApi[]>(`/api/eventos/${eventoId}/equipe`, "GET") as Promise<
    PerfilEventoApi[]
  >;
}

/** Exclusivo do Admin — busca uma identidade já cadastrada por e-mail e a adiciona ao evento. */
export function adicionarAEquipe(
  eventoId: string,
  dados: {
    email: string;
    cargo: string;
    areaTrabalho: string | null;
    limiteAtencaoCentavos: number;
    limiteCriticoCentavos: number;
  },
): Promise<PerfilEventoApi> {
  return request<PerfilEventoApi>(`/api/eventos/${eventoId}/equipe`, "POST", {
    email: dados.email,
    cargo: dados.cargo,
    areaTrabalho: dados.areaTrabalho,
    limiteAtencao: centavosParaReais(dados.limiteAtencaoCentavos),
    limiteCritico: centavosParaReais(dados.limiteCriticoCentavos),
  }) as Promise<PerfilEventoApi>;
}

/** Exclusivo do Admin — PUT substitui o registro inteiro (cargo/área/limites). */
export function atualizarPerfilEvento(
  eventoId: string,
  perfilEventoId: string,
  dados: {
    cargo: string;
    areaTrabalho: string | null;
    limiteAtencaoCentavos: number;
    limiteCriticoCentavos: number;
  },
): Promise<PerfilEventoApi> {
  return request<PerfilEventoApi>(`/api/eventos/${eventoId}/equipe/${perfilEventoId}`, "PUT", {
    cargo: dados.cargo,
    areaTrabalho: dados.areaTrabalho,
    limiteAtencao: centavosParaReais(dados.limiteAtencaoCentavos),
    limiteCritico: centavosParaReais(dados.limiteCriticoCentavos),
  }) as Promise<PerfilEventoApi>;
}
```

- [ ] **Step 4: Rodar o type-check**

```bash
cd frontend && npx tsc --noEmit
```

Esperado nesta etapa: erros em `useGerenciamentoEquipe.ts` (ainda chama `atualizarFuncionario`/usa os campos removidos de `FuncionarioApi`) — corrigido no Task 13. Confirme que os únicos erros restantes estão nesse hook e nos arquivos que ele exporta para (`GerenciamentoEquipe.tsx`, `EditarLimitesModal.tsx`, `OperadorCard.tsx`).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "feat(front): api de equipe por evento em lib/api.ts"
```

---

## Task 12: Reescrever `useGerenciamentoEquipe` para equipe por evento

**Files:**
- Modify: `frontend/src/hooks/useGerenciamentoEquipe.ts`

**Interfaces:**
- Consumes: `listarEquipeDoEvento`, `atualizarPerfilEvento` (Task 11), `listarCaixasAbertos`, `fecharCaixa`, `registrarSangria` (inalterados).
- Produces: `useGerenciamentoEquipe(eventoId: string | null)` — mesma API pública de antes (`operadores`, `handleFecharCaixa`, etc.), agora parametrizado por evento. `Operador.id` passa a ser o `perfilEventoId` (não mais o `funcionarioId`) — é o que `atualizarPerfilEvento`/futuras ações de equipe precisam; `handleFecharCaixa`/`handleRegistrarSangria` continuam usando `caixaId` internamente (inalterado, já que `Caixa` ainda referencia `operadorId` = identidade).

- [ ] **Step 1: Substituir o arquivo inteiro**

```ts
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  atualizarPerfilEvento,
  fecharCaixa,
  listarCaixasAbertos,
  listarEquipeDoEvento,
  registrarSangria,
  ApiError,
  type CaixaApi,
  type SangriaApi,
} from "../lib/api";
import { reaisParaCentavos } from "../lib/moeda";
import { getSupabase } from "../lib/supabase";
import { tocarErro, tocarSucesso } from "../lib/sons";
import type { NivelAlertaNumerario } from "../lib/numerario";

export type StatusCaixaOperador = "ABERTO" | "FECHADO";

export interface Operador {
  /** Id do PerfilEvento (não do funcionário) — é o que as ações de equipe usam. */
  id: string;
  funcionarioId: string;
  nome: string;
  cargo: string;
  fotoUrl: string | null;
  areaTrabalho: string | null;
  statusCaixa: StatusCaixaOperador;
  /** Só relevante quando statusCaixa === "ABERTO". */
  saldoAtualCentavos: number;
  /** Id do caixa aberto — necessário para chamar fechar(); null se não há turno. */
  caixaId: string | null;
  /** Regra de negócio nº 2 (revisada) — NORMAL quando não há caixa aberto. */
  nivelAlerta: NivelAlertaNumerario;
  limiteAtencaoCentavos: number;
  limiteCriticoCentavos: number;
}

export interface DadosFechamento {
  valorFinalConfirmadoCentavos: number;
  motivo: string;
}

export interface DadosLimites {
  limiteAtencaoCentavos: number;
  limiteCriticoCentavos: number;
}

export function filtrarPorBusca(operadores: Operador[], busca: string): Operador[] {
  const termo = busca.trim().toLowerCase();
  if (!termo) return operadores;
  return operadores.filter((operador) => operador.nome.toLowerCase().includes(termo));
}

export function filtrarPorArea(operadores: Operador[], area: string | null): Operador[] {
  if (!area) return operadores;
  return operadores.filter((operador) => operador.areaTrabalho === area);
}

export function extrairAreasDisponiveis(operadores: Array<{ areaTrabalho: string | null }>): string[] {
  const areas = new Set<string>();
  for (const operador of operadores) {
    if (operador.areaTrabalho) areas.add(operador.areaTrabalho);
  }
  return Array.from(areas).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * Carrega a equipe (PerfilEvento) do evento selecionado + caixas abertos e
 * expõe busca/filtro/fechamento/sangria/edição de limites. `eventoId` null
 * (nenhum evento escolhido ainda) mantém a lista vazia sem chamar a API.
 */
export function useGerenciamentoEquipe(eventoId: string | null) {
  const [operadores, setOperadores] = useState<Operador[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [areaSelecionada, setAreaSelecionada] = useState<string | null>(null);
  const [fechandoId, setFechandoId] = useState<string | null>(null);
  const [registrandoSangriaId, setRegistrandoSangriaId] = useState<string | null>(null);
  const [salvandoLimitesId, setSalvandoLimitesId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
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
          .filter((p) => p.perfilAcesso === "OPERADOR" && p.statusAprovacao === "APROVADO" && p.ativo)
          .map((p): Operador => {
            const caixa = caixaPorOperador.get(p.funcionarioId);
            return {
              id: p.id,
              funcionarioId: p.funcionarioId,
              nome: p.nomeCompleto || p.email,
              cargo: p.cargo,
              fotoUrl: p.fotoUrl,
              areaTrabalho: p.areaTrabalho,
              statusCaixa: caixa ? "ABERTO" : "FECHADO",
              saldoAtualCentavos: caixa ? reaisParaCentavos(caixa.saldoEmEspecie) : 0,
              caixaId: caixa?.id ?? null,
              nivelAlerta: caixa?.nivelAlerta ?? "NORMAL",
              limiteAtencaoCentavos: reaisParaCentavos(p.limiteAtencao),
              limiteCriticoCentavos: reaisParaCentavos(p.limiteCritico),
            };
          }),
      );
    } catch (excecao) {
      setErro(excecao instanceof ApiError ? excecao.message : "Falha ao carregar a equipe.");
    } finally {
      setCarregando(false);
    }
  }, [eventoId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    const canal = getSupabase()
      .channel("gerenciamento-equipe-vendas")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "vendas" },
        () => carregar(),
      )
      .subscribe();

    return () => {
      void getSupabase().removeChannel(canal);
    };
  }, [carregar]);

  const operadoresFiltrados = useMemo(
    () => filtrarPorArea(filtrarPorBusca(operadores, busca), areaSelecionada),
    [operadores, busca, areaSelecionada],
  );

  const areasDisponiveis = useMemo(() => extrairAreasDisponiveis(operadores), [operadores]);

  const operadoresParaRecolhimento = useMemo(
    () =>
      operadores
        .filter(
          (operador) =>
            operador.statusCaixa === "ABERTO" && operador.nivelAlerta !== "NORMAL",
        )
        .sort((a, b) => (a.nivelAlerta === b.nivelAlerta ? 0 : a.nivelAlerta === "CRITICO" ? -1 : 1)),
    [operadores],
  );

  const handleFecharCaixa = useCallback(
    async (perfilEventoId: string, dados: DadosFechamento): Promise<CaixaApi | null> => {
      const operador = operadores.find((o) => o.id === perfilEventoId);
      if (!operador?.caixaId) return null;

      setFechandoId(perfilEventoId);
      setErro(null);
      try {
        const fechado = await fecharCaixa(
          operador.caixaId,
          dados.valorFinalConfirmadoCentavos,
          dados.motivo,
        );
        tocarSucesso();
        await carregar();
        return fechado;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao fechar o caixa.");
        return null;
      } finally {
        setFechandoId(null);
      }
    },
    [operadores, carregar],
  );

  const handleRegistrarSangria = useCallback(
    async (perfilEventoId: string, valorCentavos: number): Promise<SangriaApi | null> => {
      const operador = operadores.find((o) => o.id === perfilEventoId);
      if (!operador?.caixaId) return null;

      setRegistrandoSangriaId(perfilEventoId);
      setErro(null);
      try {
        const sangria = await registrarSangria(operador.caixaId, valorCentavos);
        tocarSucesso();
        await carregar();
        return sangria;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao registrar a sangria.");
        return null;
      } finally {
        setRegistrandoSangriaId(null);
      }
    },
    [operadores, carregar],
  );

  const handleAtualizarLimites = useCallback(
    async (perfilEventoId: string, dados: DadosLimites): Promise<boolean> => {
      const operador = operadores.find((o) => o.id === perfilEventoId);
      if (!operador || !eventoId) return false;

      setSalvandoLimitesId(perfilEventoId);
      setErro(null);
      try {
        await atualizarPerfilEvento(eventoId, perfilEventoId, {
          cargo: operador.cargo,
          areaTrabalho: operador.areaTrabalho,
          limiteAtencaoCentavos: dados.limiteAtencaoCentavos,
          limiteCriticoCentavos: dados.limiteCriticoCentavos,
        });
        tocarSucesso();
        await carregar();
        return true;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao atualizar os limites.");
        return false;
      } finally {
        setSalvandoLimitesId(null);
      }
    },
    [operadores, eventoId, carregar],
  );

  return {
    operadores: operadoresFiltrados,
    totalOperadores: operadores.length,
    operadoresParaRecolhimento,
    areasDisponiveis,
    carregando,
    erro,
    limparErro: () => setErro(null),
    busca,
    setBusca,
    areaSelecionada,
    setAreaSelecionada,
    fechandoId,
    handleFecharCaixa,
    registrandoSangriaId,
    handleRegistrarSangria,
    salvandoLimitesId,
    handleAtualizarLimites,
    recarregar: carregar,
  };
}
```

- [ ] **Step 2: Rodar o type-check**

```bash
cd frontend && npx tsc --noEmit
```

Esperado: erro em `GerenciamentoEquipe.tsx` (`useGerenciamentoEquipe()` agora exige um argumento) — corrigido no próximo task.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/hooks/useGerenciamentoEquipe.ts
git commit -m "refactor(front): useGerenciamentoEquipe passa a ser por evento"
```

---

## Task 13: `GerenciamentoEquipe.tsx` — seletor de evento + "Adicionar à Equipe"

**Files:**
- Modify: `frontend/src/pages/GerenciamentoEquipe.tsx`
- Create: `frontend/src/components/equipe/AdicionarEquipeModal.tsx`

**Interfaces:**
- Consumes: `useEventos` (Task já existente, `frontend/src/hooks/useEventos.ts`), `adicionarAEquipe` (Task 11), `useGerenciamentoEquipe(eventoId)` (Task 12).
- Produces: seletor de evento local (temporário — será substituído pela navegação real quando a fatia 4 trouxer `/admin-dashboard/eventos/:eventoId/*`) + botão "Adicionar à Equipe" que abre o novo modal.

- [ ] **Step 1: Criar `AdicionarEquipeModal.tsx`**

```tsx
import { useState } from "react";
import Modal from "../ui/Modal";
import Botao from "../ui/Botao";
import { AREAS_TRABALHO } from "../../constants/areasTrabalho";
import type { CargoFuncionario } from "../../lib/api";

const CAMPO_TEXTO =
  "w-full rounded-lg border border-leather-500/50 bg-wood-900 p-2.5 text-[14px] text-leather-200 outline-none transition-colors duration-200 placeholder:text-leather-400/60 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20";
const RUBRICA = "mb-1.5 block text-[13px] font-medium text-leather-200";

const CARGOS: CargoFuncionario[] = ["ADMIN", "SUPERVISOR", "CAIXA", "GARCOM", "PORTARIA"];

export interface DadosAdicionarEquipe {
  email: string;
  cargo: CargoFuncionario;
  areaTrabalho: string | null;
  limiteAtencaoCentavos: number;
  limiteCriticoCentavos: number;
}

/**
 * Busca uma identidade JÁ CADASTRADA por e-mail e a adiciona à equipe do
 * evento selecionado — nasce PENDENTE (Contextos Hierárquicos, fatia 1).
 * Não cria conta nova: a pessoa precisa ter se cadastrado antes em /auth.
 */
export default function AdicionarEquipeModal({
  enviando,
  onConfirmar,
  onCancelar,
}: {
  enviando: boolean;
  onConfirmar: (dados: DadosAdicionarEquipe) => void;
  onCancelar: () => void;
}) {
  const [email, setEmail] = useState("");
  const [cargo, setCargo] = useState<CargoFuncionario>("GARCOM");
  const [areaTrabalho, setAreaTrabalho] = useState("");
  const [limiteAtencao, setLimiteAtencao] = useState("5000");
  const [limiteCritico, setLimiteCritico] = useState("10000");

  const podeConfirmar =
    email.trim().length > 0 &&
    areaTrabalho.length > 0 &&
    Number(limiteAtencao) > 0 &&
    Number(limiteCritico) > Number(limiteAtencao) &&
    !enviando;

  function confirmar() {
    if (!podeConfirmar) return;
    onConfirmar({
      email: email.trim(),
      cargo,
      areaTrabalho,
      limiteAtencaoCentavos: Math.round(Number(limiteAtencao) * 100),
      limiteCriticoCentavos: Math.round(Number(limiteCritico) * 100),
    });
  }

  return (
    <Modal titulo="Adicionar à equipe" onFechar={onCancelar}>
      <div className="mt-4 space-y-4">
        <div>
          <label className={RUBRICA} htmlFor="equipe-email">E-mail já cadastrado</label>
          <input
            id="equipe-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="peao@arena.com"
            className={CAMPO_TEXTO}
          />
          <p className="mt-1 text-xs text-steel-400">
            A pessoa precisa já ter se cadastrado em /auth — isto não cria conta nova.
          </p>
        </div>

        <div>
          <label className={RUBRICA} htmlFor="equipe-cargo">Cargo</label>
          <select
            id="equipe-cargo"
            value={cargo}
            onChange={(e) => setCargo(e.target.value as CargoFuncionario)}
            className={`${CAMPO_TEXTO} [color-scheme:dark]`}
          >
            {CARGOS.map((opcao) => (
              <option key={opcao} value={opcao}>
                {opcao}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={RUBRICA} htmlFor="equipe-area">Área de trabalho</label>
          <select
            id="equipe-area"
            value={areaTrabalho}
            onChange={(e) => setAreaTrabalho(e.target.value)}
            className={`${CAMPO_TEXTO} [color-scheme:dark]`}
          >
            <option value="" disabled>Selecione...</option>
            {AREAS_TRABALHO.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={RUBRICA} htmlFor="equipe-limite-atencao">Limite de atenção (R$)</label>
            <input
              id="equipe-limite-atencao"
              type="number"
              min={0}
              step="0.01"
              value={limiteAtencao}
              onChange={(e) => setLimiteAtencao(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
          <div>
            <label className={RUBRICA} htmlFor="equipe-limite-critico">Limite crítico (R$)</label>
            <input
              id="equipe-limite-critico"
              type="number"
              min={0}
              step="0.01"
              value={limiteCritico}
              onChange={(e) => setLimiteCritico(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
        </div>
        {Number(limiteCritico) > 0 && Number(limiteCritico) <= Number(limiteAtencao) && (
          <p role="alert" className="text-sm text-rust-300">
            O limite crítico precisa ser maior que o de atenção.
          </p>
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <Botao variante="couro" tamanho="lg" onClick={onCancelar}>
          Cancelar
        </Botao>
        <Botao
          variante="latao"
          tamanho="lg"
          disabled={!podeConfirmar}
          carregando={enviando}
          rotuloCarregando="Adicionando..."
          onClick={confirmar}
        >
          Adicionar
        </Botao>
      </div>
    </Modal>
  );
}
```

- [ ] **Step 2: Adicionar o tipo `CargoFuncionario` em `lib/api.ts`** (usado pelo modal acima) — inserir perto do topo do arquivo, junto dos outros type aliases:

```ts
export type CargoFuncionario = "ADMIN" | "SUPERVISOR" | "CAIXA" | "GARCOM" | "PORTARIA";
```

- [ ] **Step 3: Editar `GerenciamentoEquipe.tsx`** — adicionar os imports, o seletor de evento e o botão/modal de "Adicionar à Equipe". No topo do arquivo, junto dos outros imports:

```tsx
import { useEffect, useState } from "react";
import AdicionarEquipeModal, { type DadosAdicionarEquipe } from "../components/equipe/AdicionarEquipeModal";
import { useEventos } from "../hooks/useEventos";
import { adicionarAEquipe, ApiError } from "../lib/api";
import { tocarErro, tocarSucesso } from "../lib/sons";
```
(o `import { useState } from "react";` já existente vira `import { useEffect, useState } from "react";`)

Dentro do componente `GerenciamentoEquipe`, logo no início do corpo da função, adicionar o seletor de evento (substitui a chamada sem argumento de `useGerenciamentoEquipe`):

```tsx
const { eventos, carregando: carregandoEventos } = useEventos();
const [eventoId, setEventoId] = useState<string | null>(null);
const [mostrarAdicionarEquipe, setMostrarAdicionarEquipe] = useState(false);
const [adicionandoEquipe, setAdicionandoEquipe] = useState(false);
const [erroAdicionarEquipe, setErroAdicionarEquipe] = useState<string | null>(null);

useEffect(() => {
  if (!eventoId && eventos.length > 0) {
    setEventoId(eventos[0].id);
  }
}, [eventos, eventoId]);
```

Substituir a chamada `useGerenciamentoEquipe()` (sem argumento) por `useGerenciamentoEquipe(eventoId)`, e capturar `recarregar` do retorno junto dos demais campos já desestruturados.

Adicionar a função de submissão do novo modal, junto das outras funções `confirmar*` do componente:

```tsx
async function confirmarAdicionarEquipe(dados: DadosAdicionarEquipe) {
  if (!eventoId) return;
  setAdicionandoEquipe(true);
  setErroAdicionarEquipe(null);
  try {
    await adicionarAEquipe(eventoId, dados);
    tocarSucesso();
    setMostrarAdicionarEquipe(false);
    await recarregar();
  } catch (excecao) {
    tocarErro();
    setErroAdicionarEquipe(
      excecao instanceof ApiError ? excecao.message : "Falha ao adicionar à equipe.",
    );
  } finally {
    setAdicionandoEquipe(false);
  }
}
```

No JSX, logo abaixo do `<h1>` atual (dentro do `<div className="flex items-center justify-between gap-4">`), adicionar o seletor de evento antes do bloco de botões existente ("Valores"):

```tsx
<select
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
```

E adicionar o botão "Adicionar à Equipe" junto do botão "Valores" já existente:

```tsx
<Botao
  variante="latao"
  tamanho="sm"
  disabled={!eventoId}
  onClick={() => setMostrarAdicionarEquipe(true)}
>
  Adicionar à Equipe
</Botao>
```

Por fim, junto dos outros modais renderizados condicionalmente no final do JSX (perto de `{mostrarValoresHora && ...}`):

```tsx
{erroAdicionarEquipe && (
  <Alerta tipo="erro" className="mt-4" onDispensar={() => setErroAdicionarEquipe(null)}>
    {erroAdicionarEquipe}
  </Alerta>
)}

{mostrarAdicionarEquipe && (
  <AdicionarEquipeModal
    enviando={adicionandoEquipe}
    onConfirmar={confirmarAdicionarEquipe}
    onCancelar={() => setMostrarAdicionarEquipe(false)}
  />
)}
```

- [ ] **Step 4: Rodar o type-check**

```bash
cd frontend && npx tsc --noEmit
```

Esperado: zero erros em todo o projeto.

- [ ] **Step 5: Testar manualmente** (ver checklist completo no Task 14) — pelo menos: selecionar um evento, clicar "Adicionar à Equipe", buscar um e-mail já cadastrado, confirmar que a pessoa aparece com status PENDENTE após recarregar (o grid só mostra APROVADO — verificar isso consultando `perfis_evento` direto no Supabase, já que a UI de aprovação em si é o e-mail/link, não uma tela).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/pages/GerenciamentoEquipe.tsx frontend/src/components/equipe/AdicionarEquipeModal.tsx frontend/src/lib/api.ts
git commit -m "feat(front): seletor de evento e Adicionar a Equipe em Gerenciamento de Equipe"
```

---

## Task 14: Verificação manual ponta a ponta

**Files:** nenhum (só verificação).

- [ ] **Step 1: Rodar o back-end**

```bash
cd backend && ./run-local.sh
```

- [ ] **Step 2: Rodar o front-end** (em outro terminal)

```bash
cd frontend && npm run dev
```

- [ ] **Step 3: Roteiro de verificação**

1. Cadastrar um novo usuário em `/auth` (Cadastro) — confirmar que **não** há campo de Área de Trabalho, e que o cadastro completa normalmente (tela "Cadastro enviado, aguardando aprovação").
2. Logar como o MASTER_ADMIN existente, ir em `/admin-dashboard/eventos` e confirmar (ou criar) pelo menos um evento.
3. Ir em `/admin-dashboard/equipe`, confirmar que o seletor de evento aparece e lista o(s) evento(s).
4. Clicar "Adicionar à Equipe", informar o e-mail do usuário cadastrado no passo 1, cargo/área/limites, confirmar.
5. Verificar no Supabase (Table Editor) que `perfis_evento` tem uma linha nova com `status_aprovacao = PENDENTE` para aquele evento.
6. Verificar que o e-mail "Aprovar Peão" chegou (ou checar o log do back-end / caixa de entrada configurada em `SMTP_USERNAME`) com um link contendo `perfilEventoId=`.
7. Abrir o link — confirmar a página de sucesso "Porteira liberada!" e que `perfis_evento.status_aprovacao` virou `APROVADO` no Supabase.
8. Logar com a conta recém-aprovada — confirmar que ela entra direto no `/operador-dashboard` (gate de aprovação passando pelo novo agregado).
9. De volta como Admin em `/admin-dashboard/equipe`, confirmar que a pessoa aparece no grid (já que agora está APROVADO), e testar "Editar limites" (ícone de ajuste no card) — mudar os limiares e confirmar que salvam (`PUT /api/eventos/{eventoId}/equipe/{id}`).
10. Abrir um caixa para essa pessoa (`/admin-dashboard/abrir-caixa`) e fazer uma venda em DINHEIRO acima de R$ 5.000 — confirmar que o alerta de numerário muda para ATENCAO (limiar temporário fixo, não o que foi editado no passo 9 — comportamento esperado nesta fatia, documentado no spec).
11. Fechar o caixa e confirmar que o comprovante de fechamento aparece normalmente (valor/hora global, sem quebra).

- [ ] **Step 4: Reportar ao usuário** quaisquer divergências encontradas antes de considerar a fatia 1 concluída.

---

## Nota final

Fatias 2–7 dos Contextos Hierárquicos (evento_id em Caixa, endpoints filtrados por eventoId, rotas aninhadas `/admin-dashboard/eventos/:eventoId/*`, Workspace de Eventos, Sidebar em duas camadas) **não fazem parte deste plano** — cada uma recebe seu próprio ciclo brainstorming → spec → plano quando for a vez, conforme o roadmap já documentado em CLAUDE.md.

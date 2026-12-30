# Etapa 1: Estabilização — Plano de Implementação

> **Para quem executa:** use a skill superpowers:subagent-driven-development ou
> superpowers:executing-plans, tarefa por tarefa. Os passos usam checkbox
> (`- [ ]`) para acompanhamento.

**Goal:** a operação básica funciona de ponta a ponta: a gerência aprova o operador pela tela, abre o caixa, o operador vende e a gerência acompanha ao vivo, com testes automáticos em todo PR.

**Architecture:** duas entregas. A primeira cria a CI (back-end, front-end e login no navegador com Supabase simulado). A segunda usa essa base para corrigir a atualização ao vivo por RLS e publicação do Realtime (migration 015), criar a aprovação pela tela e endurecer o SOS.

**Tech Stack:** Java 21, Spring Boot 3, JUnit 5 e Mockito; React 18, TypeScript, Vite e Playwright; PostgreSQL no Supabase; GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-29-estabilizacao-etapa-1-design.md`

## Global Constraints

- Dinheiro é `BigDecimal`, scale 2, `RoundingMode.HALF_EVEN`. Nunca `double` ou `float`.
- Textos de UI e mensagens de erro em pt-BR.
- Aprovar, recusar, abrir e fechar caixa: `@PreAuthorize("hasRole('MASTER_ADMIN')")`.
- O sistema nunca bloqueia venda por excesso de numerário.
- UI segue `DESIGN-SYSTEM.md` § Direção Porteira. Texto sobre `.tabua` usa `lona-50`, `lona-100` ou `gold-200`.
- Nenhum teste automático acessa o Supabase real nem usa segredos.
- **A migration 015 só é aplicada no Supabase com ok explícito do usuário**, depois de revisada no PR.
- Preservar a quebra de linha de cada arquivo (a maioria usa CRLF).
- Vite na faixa 6 (`^6.4.6`). Não subir para 7 ou 8.

## Branches

| Entrega | Branch | Base |
|---|---|---|
| 1. CI | `chore/estabilizacao-etapa-1` (já existe) | `main`, depois do merge do PR #10 |
| 2. Operação ao vivo | `feat/operacao-ao-vivo` (nova) | `main`, depois do merge da CI e de `feat/direcao-visual-porteira` |

A entrega 2 altera telas que a direção Porteira redesenhou. Se a Porteira ainda não estiver na `main`, crie `feat/operacao-ao-vivo` a partir dela, com a CI incorporada.

## Review Focus

1. **Operador recusado por engano.** Precisa poder ser adicionado de novo; hoje responde 409 sem aparecer na lista. → Tarefa 5
2. **Aprovar alguém já removido da equipe.** Não pode parecer que deu certo, porque `ativo = false` continua sem acesso. → Tarefa 5
3. **Dois admins decidindo ao mesmo tempo.** Recusar quem o outro acabou de aprovar não pode derrubar um operador que já está vendendo. → Tarefa 5
4. **Caixa fechado enquanto o operador aciona o SOS.** Ele vê o motivo e a tela volta ao estado certo, em vez de "Gerência acionada". → Tarefa 8
5. **API fora do ar durante o SOS.** O aviso ao vivo ainda precisa sair. → Tarefa 8

---

# Entrega 1: CI

### Task 1: Dependências do front

**Files:**
- Modify: `frontend/package.json`, `frontend/package-lock.json`

**Interfaces:**
- Produces: `vite@^6.4.6`, usado pelas tarefas 2 e 3.

- [ ] **Step 1: Registrar o estado atual.** Em `frontend`, `npm audit`. Esperado: 11 alertas, incluindo `react-router`.
- [ ] **Step 2: Corrigir o que não quebra versão.** `npm audit fix`, depois `npm run build`. Esperado: build limpo; restam só `vite` e `esbuild`.
- [ ] **Step 3: Commit** `chore(front): corrige dependências com falhas de segurança`.
- [ ] **Step 4: Subir o Vite, em separado.** `npm install -D vite@^6.4.6`, depois `npm run build` e `npm audit`. Esperado: build limpo e 0 alertas.
- [ ] **Step 5: Commit** `chore(front): atualiza o Vite para a versão 6`. Se a tarefa 2 falhar por causa dele, reverta só este commit e registre no PR.

### Task 2: Teste de login no navegador

**Files:**
- Create: `frontend/playwright.config.ts`, `frontend/e2e/apoio.ts`, `frontend/e2e/login.spec.ts`
- Modify: `frontend/package.json` (dev dependency `@playwright/test`, script `"test:e2e": "playwright test"`), `.gitignore` (`frontend/test-results/`, `frontend/playwright-report/`)

**Interfaces:**
- Produces, em `e2e/apoio.ts` (reusado nas tarefas 7 e 8):

```ts
export type Papel = "MASTER_ADMIN" | "OPERADOR";
export type StatusAprovacao = "PENDENTE" | "APROVADO" | "REJEITADO";
export interface Cenario {
  papel: Papel;
  perfisEvento?: StatusAprovacao[];               // padrão: []
  atrasoPerfilMs?: [number, number];              // 1ª e 2ª leitura; padrão: [0, 0]
  comSessao?: boolean;                            // já entra logado; padrão: false
}
/** Intercepta todo o tráfego de *.supabase.co (HTTP e WebSocket) e da API. */
export async function simularSupabase(page: Page, cenario: Cenario): Promise<{
  /** Broadcasts "sos" que o front tentou enviar. */
  broadcastsSos: unknown[];
}>;
/** Responde rotas da API; rota não declarada responde 500 e reprova o teste. */
export async function simularApi(page: Page, rotas: Record<string, (r: Route) => unknown>): Promise<void>;
export async function entrar(page: Page): Promise<void>; // preenche #login-email e #login-password e clica "Entrar na Arena"
```

As chaves de `rotas` têm o formato `"POST /api/sos"`. A sessão simulada vai na chave `sb-exemplo-auth-token` do `localStorage`, com um JWT falso que expira em 10 horas.

- [ ] **Step 1: Configurar o Playwright.** Só Chromium, `locale: "pt-BR"`. `webServer` roda `npm run build && npm run preview -- --port 4173`, com `VITE_SUPABASE_URL=https://exemplo.supabase.co`, `VITE_SUPABASE_ANON_KEY=chave-de-teste` e `VITE_API_URL=http://localhost:8080` no `env`.
- [ ] **Step 2: Escrever os seis cenários do PR #10.**

```ts
const entram = [
  ["admin sem perfil de evento", { papel: "MASTER_ADMIN" }, "/admin-dashboard"],
  ["admin com a 1ª leitura lenta", { papel: "MASTER_ADMIN", atrasoPerfilMs: [1500, 0] }, "/admin-dashboard"],
  ["admin com a 2ª leitura lenta", { papel: "MASTER_ADMIN", atrasoPerfilMs: [0, 1500] }, "/admin-dashboard"],
  ["operador aprovado", { papel: "OPERADOR", perfisEvento: ["APROVADO"] }, "/operador-dashboard"],
] as const;
// Cada um: entrar(), expect(page).toHaveURL(rota), esperar 2000 ms e conferir a URL
// de novo (o defeito do PR #10 mostrava o painel por um instante e voltava).

const ficam = [
  ["operador pendente", ["PENDENTE"], "Sua entrada ainda não foi autorizada pela gerência."],
  ["operador recusado", ["REJEITADO"], "Seu cadastro foi recusado pela gerência."],
] as const;
// Cada um: a mensagem fica visível e a URL continua /auth.
```

- [ ] **Step 3: Provar que o teste pega o defeito.** Rode com `AuthPage.tsx` e `lib/auth.tsx` da versão anterior ao PR #10 (`git show 68d0a52:<arquivo>`), numa cópia fora da árvore de trabalho. Esperado: os quatro cenários de entrada falham.
- [ ] **Step 4: Rodar na versão atual.** `npm run test:e2e`. Esperado: 6 passed.
- [ ] **Step 5: Commit** `test(front): cobre o login no navegador`.

### Task 3: GitHub Actions

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: Criar o workflow `CI`,** em `pull_request` e em `push` na `main`, com `permissions: contents: read` e três jobs paralelos em `ubuntu-latest`:

| Job | Preparação | Comando |
|---|---|---|
| `back-end` | `setup-java` Temurin 21, cache `maven` | `./mvnw -B verify` em `backend` |
| `front-end` | `setup-node` 22, cache `npm` | `npm ci && npm run build` em `frontend` |
| `login` | igual ao anterior, mais `npx playwright install --with-deps chromium` | `npm run test:e2e` em `frontend` |

O job `login` publica `playwright-report` como artefato quando falha.

- [ ] **Step 2: Commit** `ci: valida back-end, front-end e login em todo PR`.
- [ ] **Step 3: Com ok do usuário, push e PR.** `gh pr checks --watch`. Esperado: os três jobs verdes.

---

# Entrega 2: Operação ao vivo

### Task 4: Migration 015

**Files:**
- Create: `backend/db/015_realtime_e_storage.sql`, `backend/db/testes/015_verificacao.sql`

**Interfaces:**
- Produces: `caixas` na publicação `supabase_realtime`; políticas `gerencia le vendas` e `upload de imagens de evento pela gerencia`.

- [ ] **Step 1: Escrever a verificação.** Um script `begin; … rollback;` que insere um caixa e uma venda de teste, simula cada usuário com `set local role authenticated` e `set local request.jwt.claims`, e usa `raise exception` quando a regra falha:

| Quem | Ação | Esperado |
|---|---|---|
| `MASTER_ADMIN` ativo | `select` em `vendas` | vê a venda |
| Operador dono do caixa | `select` em `vendas` | 0 linhas |
| `MASTER_ADMIN` com `ativo = false` | `select` em `vendas` | 0 linhas |
| `MASTER_ADMIN` ativo | `insert` em `storage.objects`, bucket `eventos-imagens` | aceito |
| Operador | mesmo `insert` | recusado pela política |
| — | `pg_publication_tables` | `caixas` e `vendas` presentes |

- [ ] **Step 2: Escrever a migration,** segura para rodar mais de uma vez:
  1. `caixas` entra em `supabase_realtime` só se ainda não estiver (bloco `do $$`, consultando `pg_publication_tables`).
  2. Política de `select` em `vendas` para `authenticated`.
  3. `insert` do bucket `eventos-imagens` (público, 5242880 bytes, `image/jpeg`, `image/png`, `image/webp`) com `on conflict (id) do nothing`.
  4. Recria `leitura publica de imagens de evento` e remove `upload autenticado de imagens de evento`, trocando-a pela nova.

  A condição de gerência é a mesma nas duas políticas. O alias é obrigatório, porque `storage.objects` também tem uma coluna `id`:

```sql
exists (
  select 1 from public.perfis_funcionarios p
  where p.id = (select auth.uid())
    and p.perfil_acesso = 'MASTER_ADMIN'
    and p.ativo
)
```

- [ ] **Step 3: Commit** `feat(db): libera atualização ao vivo e restringe imagens de evento`.
- [ ] **Step 4: Pedir ok ao usuário.** Só então aplicar no Supabase e rodar a verificação duas vezes, com a migration reaplicada no meio. Esperado: nenhuma exceção e nenhuma linha nova em `caixas` ou `vendas`.

### Task 5: Aprovar e recusar no back-end

**Files:**
- Modify: `backend/src/main/java/com/arena/rodeio/model/PerfilEvento.java`, `service/PerfilEventoService.java`, `controller/PerfilEventoController.java`
- Test: `backend/src/test/java/com/arena/rodeio/service/PerfilEventoServiceTest.java`, `backend/src/test/java/com/arena/rodeio/controller/PerfilEventoControllerSegurancaTest.java` (novo)

**Interfaces:**
- Produces:
  - `PerfilEvento.recusar(): void`
  - `PerfilEventoService.aprovar(UUID eventoId, UUID id): PerfilEventoResponse`
  - `PerfilEventoService.recusar(UUID eventoId, UUID id): PerfilEventoResponse`
  - `PUT /api/eventos/{eventoId}/equipe/{id}/aprovar` e `PUT …/{id}/recusar`, sem corpo
- `aprovar(UUID id)`, usado pelo link do e-mail, continua como está.

- [ ] **Step 1: Escrever os testes do serviço,** no padrão da classe existente:

| Teste | Esperado |
|---|---|
| `aprovarNoEvento_marcaAprovado` | `APROVADO` |
| `aprovarNoEvento_lanca404QuandoPerfilEDeOutroEvento` | 404 "Perfil de equipe não encontrado neste evento." |
| `aprovarNoEvento_lanca409QuandoPerfilFoiRemovido` | 409 "Esta pessoa não faz mais parte da equipe. Adicione de novo antes de aprovar." |
| `recusar_marcaRejeitado` (partindo de `PENDENTE`) | `REJEITADO` |
| `recusar_eIdempotente` (já `REJEITADO`) | `REJEITADO`, sem erro |
| `recusar_lanca409QuandoPerfilFoiRemovido` | 409 "Esta pessoa não faz mais parte da equipe." |
| `recusar_lanca409QuandoJaAprovado` | 409 "Este operador já foi aprovado. Atualize a página." e continua `APROVADO` |
| `adicionarAEquipe_readicionaQuemFoiRecusado` | `PENDENTE`, com o cargo e os limites do novo pedido |

- [ ] **Step 2: Rodar e ver falhar.** `./mvnw -q test -Dtest=PerfilEventoServiceTest`. Esperado: erro de compilação nos métodos novos.
- [ ] **Step 3: Implementar.** Em `adicionarAEquipe`, a condição de "já faz parte" passa a exigir ativo **e** não `REJEITADO`; os demais casos reusam `reativar(...)`.
- [ ] **Step 4: Teste de permissão** com `@WebMvcTest(PerfilEventoController.class)`, `SecurityConfig` importado e o conversor, o `JwtDecoder` e o serviço simulados. Para `aprovar` e `recusar`: sem token, 401; `ROLE_OPERADOR`, 403; `ROLE_MASTER_ADMIN`, 200.
- [ ] **Step 5: Rodar tudo.** `./mvnw -q verify`. Esperado: sem falhas.
- [ ] **Step 6: Commit** `feat(back): gerência aprova e recusa operador pela API`.

### Task 6: SOS confere o dono do caixa

**Files:**
- Modify: `backend/src/main/java/com/arena/rodeio/service/SosAlertaService.java`, `controller/SosAlertaController.java`, `dto/SosAlertaRequest.java`
- Test: `backend/src/test/java/com/arena/rodeio/service/SosAlertaServiceTest.java` (novo)

**Interfaces:**
- Consumes: `CaixaService.buscarCaixaAberto(UUID): Caixa` (404 ou 409) e `CaixaService.calcularSaldoEmEspecie(Caixa): BigDecimal`.
- Produces: `SosAlertaService.registrar(UUID solicitanteId, boolean isMasterAdmin, SosAlertaRequest request): SosAlertaResponse`. O construtor troca `CaixaRepository` por `CaixaService`.

- [ ] **Step 1: Escrever os testes.**

| Teste | Esperado |
|---|---|
| `registrar_recusaCaixaDeOutroOperador` | 403 "Este caixa pertence a outro operador. Acione o SOS pelo seu próprio caixa."; nada é salvo |
| `registrar_recusaCaixaFechado` | 409 vindo de `buscarCaixaAberto`; nada é salvo |
| `registrar_gravaSaldoCalculadoNoServidor` | request com `99999.00`, serviço calcula `270.00`: grava `270.00` |
| `registrar_aceitaRequestSemSaldo` | `saldoEmEspecie = null` funciona |
| `registrar_liberaMasterAdminEmQualquerCaixa` | salva |

- [ ] **Step 2: Rodar e ver falhar.** `./mvnw -q test -Dtest=SosAlertaServiceTest`.
- [ ] **Step 3: Implementar.** `saldoEmEspecie` continua no record, sem validações e com um comentário dizendo que é ignorado. O controller resolve `isMasterAdmin` do mesmo jeito que o endpoint de venda.
- [ ] **Step 4: Rodar tudo.** `./mvnw -q verify`. Esperado: sem falhas.
- [ ] **Step 5: Commit** `fix(back): SOS só vale para o próprio caixa aberto`.

### Task 7: Aprovar e recusar pela tela

**Files:**
- Modify: `frontend/src/lib/api.ts`, `frontend/src/hooks/useGerenciamentoEquipe.ts`, `frontend/src/components/equipe/OperadorCard.tsx`, `frontend/src/pages/GerenciamentoEquipe.tsx`, `CLAUDE.md` (regra nº 5: a aprovação também pode ser feita pela tela)
- Test: `frontend/e2e/equipe.spec.ts`

**Interfaces:**
- Consumes: endpoints da tarefa 5; `simularSupabase` e `simularApi` da tarefa 2.
- Produces:
  - `api.ts`: `aprovarPerfilEvento(eventoId: string, id: string): Promise<PerfilEventoApi>` e `recusarPerfilEvento(...)`, com a mesma assinatura
  - hook: `decidindoId: string | null`, `handleAprovar(id: string): Promise<boolean>`, `handleRecusar(id: string): Promise<boolean>`
  - `OperadorCard`: props `decidindo: boolean`, `onAprovar(operador: Operador): void`, `onRecusar(operador: Operador): void`

- [ ] **Step 1: Escrever os testes,** com a equipe simulada devolvendo um operador pendente:
  - Clicar em "Aprovar" chama o `PUT …/aprovar` uma vez, e o cartão passa a mostrar "Nenhum caixa aberto".
  - "Recusar" abre um modal; "Voltar" não chama a API; "Recusar operador" chama o `PUT …/recusar` e o cartão some.
  - Resposta 409: a mensagem do servidor aparece e a lista é recarregada.
  - Em 390px, os dois botões cabem no cartão.
- [ ] **Step 2: Rodar e ver falhar.** `npm run test:e2e -- equipe`.
- [ ] **Step 3: Implementar.** No cartão pendente, os botões "Aprovar" (`latao`) e "Recusar" (`couro`) substituem "Aguardando aprovação da gerência". O modal usa `Modal`, com o título "Recusar operador" e o texto "[Nome] não terá acesso a este evento. Você pode adicionar a pessoa de novo depois."
- [ ] **Step 4: Rodar.** `npm run build && npm run test:e2e`. Esperado: sem falhas.
- [ ] **Step 5: Commit** `feat(front): aprova e recusa operador em Gerenciamento de Equipe`.

### Task 8: SOS recusado não vira aviso

**Files:**
- Modify: `frontend/src/hooks/useCaixa.ts` (`chamarGerencia`)
- Test: `frontend/e2e/sos.spec.ts`

**Interfaces:**
- Consumes: `simularSupabase(...).broadcastsSos` da tarefa 2; respostas 403 e 409 da tarefa 6.

- [ ] **Step 1: Escrever os testes,** com operador aprovado e caixa aberto:

| `POST /api/sos` responde | Broadcasts | Tela |
|---|---|---|
| 201 | 1 | "Gerência acionada" |
| 403 | 0 | mensagem do servidor; o botão SOS volta a ficar disponível |
| 409, e `GET /api/caixas/meu` passa a 204 | 0 | volta para "Aguardando gerência abrir caixa" |
| conexão recusada | 1, com `id: null` | "Gerência acionada" |
| 500 | 1, com `id: null` | "Gerência acionada" |

- [ ] **Step 2: Rodar e ver falhar.** `npm run test:e2e -- sos`. Esperado: falham as linhas 403 e 409.
- [ ] **Step 3: Implementar.** Em `chamarGerencia`, um `ApiError` com status 403 ou 409 encerra antes do broadcast: toca o som de erro, mostra a mensagem, volta `sosStatus` para `idle` e chama `buscarStatus()`. Qualquer outro erro segue como hoje.
- [ ] **Step 4: Rodar.** `npm run build && npm run test:e2e`. Esperado: sem falhas.
- [ ] **Step 5: Commit** `fix(front): SOS recusado pela API não avisa a gerência`.

### Task 9: Validação com o ambiente real

**Files:** nenhum. Exige ok do usuário para gravar dados "[TESTE]" no banco da nuvem, e é o usuário quem digita as senhas.

- [ ] **Step 1:** Com a 015 aplicada, abrir duas janelas: gerência e operador.
- [ ] **Step 2: Conferir cada critério de aceite da spec:**
  - Adicionar e aprovar um operador só pela interface; ele entra.
  - Abrir o caixa; a tela do operador muda **sem recarregar**.
  - Vender em dinheiro acima do limite; "Recolhimento Recomendado" aparece **sem recarregar**.
  - Acionar o SOS; o aviso chega à gerência sem cobrir o título.
  - Com a sessão do operador, tentar enviar um arquivo para `eventos-imagens`; é recusado.
  - Enviar uma imagem pelo formulário de evento como gerência e vê-la no site.
- [ ] **Step 3: Limpar o que o sistema permite:** fechar o caixa, despublicar o evento de teste e listar para o usuário o que ficou no banco.
- [ ] **Step 4: Com ok do usuário, push e PR,** com o resultado de cada critério na descrição.

# CLAUDE.md — Controle da Arena (Plataforma Velho Promoções)

O **Controle da Arena** é a plataforma completa de gestão de eventos da
**Velho Promoções** — não mais só o back-office interno de um rodeio. A
plataforma é composta por quatro grandes áreas, que compartilham o mesmo
domínio e nunca duplicam cadastro entre si:

- **Área Pública** — Landing Page institucional, divulgação de eventos,
  vitrine somente-leitura sobre os eventos publicados pelo Admin, compra
  de ingressos (futuro).
- **Gestão de Eventos** — Nível 1→2 da "Arquitetura de Contextos
  Hierárquicos" abaixo: o painel onde o Master Admin cadastra, publica e
  seleciona qual evento vai administrar, antes de entrar na operação
  daquele evento especificamente.
- **Operação do Evento** — o Centro de Operações (Nível 3): Financeiro,
  Caixas, Sangrias, Equipe, Histórico, Scorecards, Catálogo Operacional,
  SOS — tudo escopado ao evento selecionado.
- **Inteligência e Analytics** — Relatórios, Indicadores, Dashboards,
  Assistente Inteligente, Previsões (todos futuros — ver Roadmap).

O núcleo funcional segue sendo o mesmo: bilheteria, bares, caixas, sangrias
e prestação de contas em tempo real.

> **Decisão confirmada:** o local do evento sempre tem internet estável —
> a plataforma não precisa (e não deve) investir em arquitetura
> offline-first. Ver Regra de Negócio nº 1 (removida) e o Roadmap.

## Arquitetura de Contextos Hierárquicos (princípio estrutural)

Toda a plataforma é organizada em **três níveis de contexto**, e toda
funcionalidade nova deve responder a uma destas perguntas antes de ser
implementada — nunca misturar responsabilidades entre elas:

```
NÍVEL 1 — EMPRESA (Velho Promoções)
    Landing Page · Catálogo Operacional · Usuários/Permissões ·
    Configurações globais (ex.: ConfiguracaoValorHora) · Estatísticas gerais
    │
    ▼ Workspace de Eventos (lista, cria, seleciona um evento)
NÍVEL 2 — EVENTO (ex.: Rodeio Lages 2027)
    Dados próprios e isolados: banner, datas, local, Equipe do evento,
    Financeiro, Estoque alocado, Histórico, KPIs
    │
    ▼ "Administrar Evento" (troca de contexto)
NÍVEL 3 — CENTRO DE OPERAÇÕES (do evento selecionado)
    Financeiro · Caixa · Equipe · PDV · Histórico · Scorecard · SOS ·
    Estoque · Relatórios · Analytics — tudo aqui pertence exclusivamente
    ao evento atualmente selecionado, nunca a outro
```

Nenhum dado operacional é compartilhado entre eventos. Isso inclui a
**Equipe**: ao contrário de uma decisão anterior (já revertida), o perfil
operacional do funcionário — área de trabalho, cargo, limites de
numerário, aprovação da gerência — passa a ser **por evento**, não mais
uma entidade global reaproveitada. Ver "Entidade Central: Evento" e a
regra inegociável nº 5 abaixo para o desenho exato dessa separação.

O que continua em **Nível 1 (Empresa)**, sem exceção: Landing Page,
Catálogo Operacional (ver seção própria) e `ConfiguracaoValorHora`
(política de RH, não do evento) — nenhum desses três duplica por evento.

## Visão de Produto e Arquitetura de Rotas

Fluxo de navegação oficial:

```
/                → Landing Page pública (institucional + eventos publicados)
   ↓ "Entrar"
/auth            → Login/Cadastro (tela preservada, só muda de rota)
   ↓ (RBAC resolve o perfil)
/admin-dashboard      → Workspace de Eventos do Admin (Nível 1 — Empresa)
   ↓ "Administrar Evento"
/admin-dashboard/eventos/:eventoId/*  → Centro de Operações daquele evento (Nível 3)
/operador-dashboard   → Área Operacional do Operador
```

- A raiz `/` deixou de ser a tela de login — agora é a Landing Page pública.
- `AuthPage` migra para `/auth`, sem nenhuma mudança de comportamento interno.
- Rota desconhecida (`*`) redireciona para `/` (Landing), não mais para o login.
- A Landing **não tem lógica própria de eventos** — consome exclusivamente
  eventos com `status = PUBLICADO`, cadastrados pelo Admin. Ver "Entidade
  Central: Evento" abaixo.
- **`/admin-dashboard/eventos/:eventoId/*` é arquitetura-alvo, ainda não
  implementada.** Hoje `/admin-dashboard/*` ainda é um espaço operacional
  único e global (sem seletor de evento) — é exatamente o que o roadmap
  revisado (ver "Roadmap de Módulos") existe para corrigir. Toda rota
  operacional nova (Caixa, Equipe, Scorecard, Histórico, SOS, Estoque)
  deve nascer já aninhada sob `:eventoId`, nunca mais como rota global.
- **Assets oficiais de marca:** a pasta `images/` na raiz do repositório
  contém os materiais oficiais da Velho Promoções (logo, banner de
  divulgação, foto de evento de demonstração). Toda implementação de Landing
  Page ou interface pública deve usar esses assets — nunca placeholder
  genérico quando um asset oficial já existe.

## Entidade Central: Evento

`Evento` é o aggregate root de todo o domínio — Landing, Administração,
Operação, Financeiro, Caixa, Sangrias, Jornada, Relatórios, Catálogo e
Analytics futuros são todos alimentados pelo mesmo cadastro de evento, sem
duplicidade.

**Propagação por escopo transitivo, não por FK duplicado em toda tabela.**
`Caixa` é o único ponto que referencia `evento_id` diretamente; `Venda` e
`Sangria` já referenciam `caixa_id`, então herdam o escopo do evento
transitivamente pela cadeia `Evento → Caixa → Venda/Sangria`. Não adicionar
`evento_id` em `Venda`/`Sangria`/tabelas derivadas — seria redundante.

**`PerfilFuncionario` deixa de ser persistente/compartilhado entre eventos
(decisão revertida).** Equipe é Nível 2/3 (ver "Arquitetura de Contextos
Hierárquicos") — nenhum dado operacional do funcionário é reaproveitado
entre eventos. O desenho passa a separar duas coisas que hoje estão
misturadas numa tabela só:
- **Identidade global** (Nível 1, ligada a `auth.users` — nunca muda por
  evento): `sub` do JWT, nome completo, e-mail, foto. Existe uma vez por
  pessoa, para sempre.
- **Perfil operacional por evento** (Nível 2/3, tabela `perfis_evento` —
  ✅ implementada na fatia 1): área de trabalho, cargo, `status_aprovacao`,
  `limiteAtencao`/`limiteCritico`.

A aprovação da gerência (regra inegociável nº 5) também vira por evento:
uma pessoa aprovada no Rodeio de Lages não está automaticamente aprovada
no de Joinville — faz sentido para o negócio real (cidades/equipes
diferentes por evento), não só arquitetura por arquitetura.

> **Decisão confirmada na fatia 1 (revisa o parágrafo acima):**
> `perfil_acesso` (`MASTER_ADMIN`/`OPERADOR`) **não** foi para
> `perfis_evento` — continua global em `perfis_funcionarios`, sem variar
> por evento. Redesenhar RBAC pra depender do `eventoId` do contexto
> atual foi avaliado e adiado deliberadamente (escopo grande demais pra
> esta fatia); a regra inegociável nº 6 abaixo **não muda** por causa
> disso. O que passou a ser por evento é só o *gate* de aprovação: o
> `SupabaseJwtAuthenticationConverter` agora exige "aprovado em pelo
> menos um evento" (via `perfis_evento`) antes de conceder qualquer role,
> mas a role em si (`perfil_acesso`) continua uma única por pessoa.

**Continuam fora do escopo do evento, em Nível 1 (Empresa):** o Catálogo
Operacional (reutilizável entre eventos por design — ver seção própria) e
`ConfiguracaoValorHora` (política de RH da empresa, não do evento).

**Contrato Landing ↔ Admin:** `Evento` tem um status de publicação
(`RASCUNHO` / `PUBLICADO` / `ENCERRADO`). Só o endpoint público de leitura
filtra por `PUBLICADO`; o CRUD administrativo enxerga todos os status. O
DTO público (`EventoPublicoResponse` ou equivalente) deve ser distinto do
DTO administrativo — nunca reaproveitar o mesmo response, para não vazar
campo sensível por engano numa serialização futura.

**Duplicar evento (futuro, roadmap).** Ação administrativa que cria um
`Evento` novo em `RASCUNHO` copiando os campos institucionais de um evento
existente (nome, descrição, local, banner) — nunca copia dado operacional
(Caixa, Equipe, Financeiro), que é sempre por evento e nasce vazio no
novo. Útil pra edições recorrentes do mesmo rodeio ano a ano.

**Histórico de Eventos é consulta, não cópia.** Um evento `ENCERRADO`/
`ARQUIVADO` continua consultável (Equipe, horas, financeiro, caixas,
sangrias, produtos usados, SOS, scorecards) simplesmente porque nada é
apagado e tudo já é escopado por `evento_id` (direto ou transitivo via
`Caixa`) — **não criar uma tabela de snapshot/cópia separada**, seria
duplicação de dado e um segundo lugar pra manter sincronizado. O Centro de
Operações de um evento encerrado é a mesma tela, só que em modo
somente-leitura (sem "Abrir Caixa", sem SOS ativo).

## Catálogo Operacional (antigo "Estoque")

O módulo antes chamado "Estoque" evolui para o domínio **Catálogo
Operacional** — fonte única de produtos para toda a plataforma (PDV,
estoque, combos, itens de consumo, relatórios, inventário, conciliação,
compras futuras). Todo produto é cadastrado uma única vez e reutilizado
entre eventos (por isso não é escopado por `evento_id` — ver seção acima).

A entidade `Produto` já existente (peça 1/6 entregue) ganha os campos
`unidade`, `fornecedor` (texto simples — não vale criar entidade
`Fornecedor` própria enquanto não houver um segundo consumidor do dado) e
`observacoes`.

**Fluxos de cadastro nesta fase:**
1. Cadastro manual (já existente, evoluído com os campos acima).
2. Importação em lote via **arquivo JSON** — carga inicial e reaproveitamento
   entre eventos. Implementar como uma porta/estratégia de parsing
   desacoplada do formato (só JSON agora), para CSV/Excel/API entrarem depois
   sem reabrir o contrato de `ProdutoService`. Validação item a item do
   array (mesmo padrão de Bean Validation de `ProdutoRequest`), com
   relatório de erro por linha — nunca tudo-ou-nada silencioso.

**IA local removida do escopo, permanentemente.** Motivo: o hardware
disponível não suporta modelos locais de forma consistente. Não usar OCR,
visão computacional, reconhecimento de imagem, modelos locais nem
classificação automática de produto em nenhuma frente do roadmap — os itens
6 e 7 do antigo backlog do Master Admin (cadastro de estoque por foto e
leitura de vendas por foto) foram removidos definitivamente, não adiados.

> Isso **não** proíbe IA em geral — só modelo local rodando na própria
> máquina, pelo motivo de hardware acima. O módulo **Assistente
> Inteligente** (ver Roadmap) é IA hospedada em nuvem, um chat de texto
> pra apoiar o Admin, sem nenhuma relação com OCR/visão computacional —
> não conflita com esta regra.

## Stack Tecnológica (OFICIAL)

> Nota histórica: menções anteriores a "Fable" referiam-se ao modelo de IA usado no
> escopo, **não** ao compilador F#. A stack F#/Elmish foi descartada e removida.

### Back-end — `backend/`
- **Linguagem:** Java 21+
- **Framework:** Spring Boot 3 (Maven)
- **Persistência:** Spring Data JPA → PostgreSQL gerenciado pelo Supabase
- **Segurança:** Spring Security como OAuth2 Resource Server, validando os
  tokens JWT emitidos pelo Supabase Auth. Este projeto usa as **JWT Signing
  Keys assimétricas (ES256)** do Supabase — não o "JWT Secret" HS256 legado.
  A validação usa o endpoint JWKS (`{SUPABASE_URL}/auth/v1/.well-known/jwks.json`),
  configurado via `SUPABASE_URL`.
- **Pacote raiz:** `com.arena.rodeio` com camadas `controller`, `service`,
  `repository`, `model`, `dto`, `config`. Ver "Recomendações de Arquitetura
  para Escalabilidade" abaixo para a evolução recomendada desse pacote à
  medida que Evento e Área Pública entram.

### Front-end — `frontend/`
- **Framework:** React 18 + TypeScript + Vite
- **Estilo:** Tailwind CSS com temática **"Rodeio Premium"** — tons profundos de
  madeira (`wood`), couro desgastado (`leather`), ferrugem para erros (`rust`) e
  dourado fosco para destaques (`gold`); títulos em Alfa Slab One, corpo em Inter
- **Autenticação:** SDK oficial `@supabase/supabase-js` (signInWithPassword / signUp)
- A raiz `/` é a **Landing Page pública** da Velho Promoções (institucional +
  eventos publicados); o login/cadastro mora em `/auth` — ver "Visão de
  Produto e Arquitetura de Rotas" acima.
- **Landing Pages por perfil (pós-login):** cada nível de acesso tem uma página
  inicial própria, dedicada — não um dashboard genérico com `if`:
  - `AdminLandingPage.tsx` (`/admin-dashboard`) — grid de módulos (cards
    grandes) que levam a sub-fluxos: Abrir Caixa, Gerenciar Equipe, etc.
  - `OperadorLandingPage.tsx` (`/operador-dashboard`) — foco em **status**:
    "Aguardando gerência abrir caixa" ou "Caixa Aberto: R$ X de troco"; a
    interface de venda (PDV) só aparece quando o próprio status mostra caixa
    aberto.

## Linguagem Visual e Experiência do Usuário (Rodeio Premium)

> **Decisão confirmada (2026-12-29): direção visual "Porteira" no sistema
> inteiro.** Site público e painel passam a ter uma identidade só: madeira de
> galpão, couro, latão e a logo verde da Velho Promoções sempre sobre placa
> clara. A referência é o rodeio do Sul do Brasil; as marcas americanas
> listadas em "Referências Visuais" abaixo deixam de guiar telas novas. Regras
> e peças em `DESIGN-SYSTEM.md` § Direção Porteira, que prevalece em caso de
> conflito.

O sistema "Controle da Arena" NÃO deve seguir a estética padrão de dashboards
SaaS, fintechs ou templates genéricos de Tailwind/Shadcn.

O objetivo visual é criar a sensação de estar operando os bastidores financeiros
de um grande rodeio brasileiro premium.

### Princípios Visuais

A identidade visual deve transmitir:

- Confiança financeira
- Robustez operacional
- Tradição do rodeio
- Luxo rústico
- Operação em ambiente real de evento
- Alta legibilidade em ambientes com pouca iluminação

### Referências Visuais

Utilizar como inspiração estética:

- Professional Bull Riders (PBR)
- Wrangler
- Ariat
- Yellowstone
- Jack Daniel's
- Cartazes antigos de rodeio
- Couro artesanal premium
- Fivelas western
- Madeira envelhecida
- Metal oxidado
- Arena de rodeio noturna
- Rótulos premium de whisky

### Paleta Conceitual

- Madeira escura (`wood`)
- Couro envelhecido (`leather`)
- Ferrugem controlada (`rust`)
- Dourado fosco (`gold`)
- Aço envelhecido (`steel`)
- Tons escuros de arena (`arena-dark`)

> **Spec executável:** todas as paletas (incluindo `steel` e `arena` — o
> "arena-dark" desta lista), semânticas (`campo` para valores positivos,
> `bordo` para destrutivo/SOS), tipografia, materiais, componentes e
> animações estão definidos em **`DESIGN-SYSTEM.md`** (fonte da verdade do
> design) e implementados em `frontend/tailwind.config.js` +
> `frontend/src/index.css`. Toda tela nova segue o checklist pre-flight do
> DESIGN-SYSTEM.md; telas antigas migram conforme o mapa de migração dele.

### Tipografia

- Títulos: Alfa Slab One
- Conteúdo: Inter
- Valores monetários: fonte altamente legível e tabular
- A hierarquia tipográfica deve ser forte e clara

### Componentes Visuais

Os componentes devem parecer:

- Sólidos
- Táteis
- Profissionais
- Operacionais
- Inspirados em materiais físicos

Evitar:

- Glassmorphism
- Neumorphism
- Gradientes neon
- Estética cyberpunk
- Dashboards SaaS genéricos
- Cards excessivamente arredondados
- Aparência padrão de Tailwind
- Aparência padrão de Shadcn
- Hero sections genéricas
- Centralização excessiva dos elementos

### Linguagem de Feedback Visual

Substituir elementos genéricos por elementos temáticos:

| Contexto | Elemento Visual |
|----------|----------------|
| Loading | Laço girando |
| Processando | Poeira da arena |
| Sucesso | Ferradura dourada |
| Aviso | Placa de arena iluminada |
| Erro | Metal oxidado |
| SOS | Lampião vermelho pulsante |
| Sangria | Malote de couro |
| Caixa Aberto | Ferradura iluminada |
| Caixa Fechado | Ferradura escurecida |
| Administração | Brasão western |
| Operação | Distintivo de peão |
| Relatórios | Livro-caixa antigo |

### Animações

As animações devem ser:

- Curtas
- Sutis
- Funcionais
- Elegantes

Inspiradas em:

- Movimento de laço
- Poeira de arena
- Reflexo metálico
- Movimento de couro
- Vibração de ferraduras

Nunca utilizar:

- Bounce excessivo
- Efeitos caricatos
- Animações infantis
- Efeitos futuristas
- Transições exageradas

### Filosofia de Design

O usuário deve sentir que está utilizando:

> "Um sistema operacional premium para gerenciamento financeiro de grandes eventos de rodeio brasileiros"

e não:

> "Um dashboard SaaS adaptado para tema cowboy".

## Regras Inegociáveis

1. **Dinheiro é `BigDecimal`.** Toda transação, cálculo ou agregação monetária no
   Java usa `java.math.BigDecimal` (scale 2, `RoundingMode.HALF_EVEN`).
   **Nunca** `double` ou `float`. No banco, colunas `NUMERIC(12,2)`.
2. Imutabilidade e tipagem forte onde possível (records para DTOs, entidades com
   validação Bean Validation).
3. Textos de UI e mensagens de erro em **pt-BR**.
4. UI consistente com o tema Rodeio Premium em todas as telas (sem spinners
   genéricos — usar as animações temáticas: laço girando, poeira da arena,
   ferradura pulsando).
5. **Aprovação de Gerência obrigatória, por evento — para o OPERADOR.**
   Nenhum operador acessa o Centro de Operações de um evento sem
   `status_aprovacao = APROVADO` (e `ativo = true`) no perfil operacional
   **daquele evento** (ver "Entidade Central: Evento" — o perfil
   operacional não é mais compartilhado entre eventos). Todo perfil de
   evento nasce `PENDENTE`, dispara e-mail para a gerência com link
   assinado (HMAC) "Aprovar Peão", e o front-end bloqueia o acesso
   enquanto não for aprovado. A gerência também aprova ou recusa pela tela
   (`Gerenciamento de Equipe`); quem foi recusado sai da lista e pode ser
   adicionado de novo, voltando a `PENDENTE`. A identidade global (`auth.users`) é criada
   uma única vez; quem se repete a cada evento é a solicitação de
   aprovação. Remover alguém da equipe de um evento (`ativo = false`)
   **revoga o acesso na hora** — não basta o `status_aprovacao` antigo.

   > **Exceção deliberada: perfis administrativos não passam por este
   > gate.** Um `MASTER_ADMIN` é autorizado pelo `perfil_acesso` global
   > (Nível 1 — Empresa), sem precisar de perfil aprovado em evento
   > nenhum. Motivo concreto (descoberto em teste ponta a ponta contra
   > banco zerado, não em teste unitário): exigir isso da gerência cria um
   > **deadlock de bootstrap** — criar evento e aprovar perfil exigem
   > `MASTER_ADMIN`, então num banco novo ninguém teria role para dar o
   > primeiro passo. Conceitualmente: quem aprova peão *é* a gerência, ela
   > não se autoaprova. Um admin é autorizado por **outro admin** no
   > cadastro (ver "Gestão de perfis administrativos" no Backlog
   > Estratégico). Vale para todos os perfis administrativos, incluindo o
   > futuro Operador Max.
6. **RBAC também no back-end; a role é global, o gate é por evento.**
   `SupabaseJwtAuthenticationConverter` resolve a role (`ROLE_MASTER_ADMIN`
   / `ROLE_OPERADOR`) pelo `perfil_acesso` da identidade global, achada
   pelo `sub` do JWT — **a role é uma só por pessoa, não varia por
   evento**. O que a fatia 1 mudou não foi a role, e sim o *gate* que a
   libera: um `OPERADOR` só recebe `ROLE_OPERADOR` se estiver `APROVADO` e
   `ativo` em pelo menos um evento; perfis administrativos passam direto
   (ver a exceção na regra nº 5). Identidade global inativa
   (`perfis_funcionarios.ativo = false`) nunca recebe role — kill-switch
   da plataforma inteira.

   > **Desenho avaliado e rejeitado:** fazer `perfil_acesso` variar por
   > evento (a mesma pessoa ser `OPERADOR` num rodeio e `MASTER_ADMIN` em
   > outro) obrigaria todo `@PreAuthorize` a conhecer o `eventoId` do
   > contexto — redesenho grande do Spring Security, adiado até haver
   > necessidade real de negócio.

   Endpoints sensíveis usam
   `@PreAuthorize("hasRole(...)")` ou `hasAnyRole(...)` — nunca só
   `authenticated()`, que não garante aprovação da gerência. **Única exceção
   deliberada:** o endpoint público de leitura de eventos publicados (Área
   Pública/Landing), que deve usar um matcher `permitAll()` explícito e
   restrito (só `GET`, só o path de eventos públicos, só o DTO público) no
   `SecurityConfig` — nunca uma regra genérica que amplie o `permitAll` além
   desse escopo.
7. **Abertura e fechamento de caixa são exclusivos do MASTER_ADMIN.** O
   Operador **não tem autonomia** para abrir nem fechar o próprio caixa —
   essa responsabilidade é 100% da gerência. Fluxo: o Admin acessa "Abrir
   Caixa", escolhe um operador numa lista (com foto e área de trabalho),
   define o valor do troco inicial e confirma; o back-end grava quem
   executou a ação (`aberto_por_admin_id`) separado de quem é o dono do
   caixa (`operador_id`). O Operador apenas visualiza o status do próprio
   caixa e vende — nunca abre/fecha. `POST /api/caixas/abrir` e
   `PUT /api/caixas/{id}/fechar` exigem `hasRole('MASTER_ADMIN')`.

## Regras de Negócio do Domínio

**1. ~~Operação Offline-First~~ — REMOVIDA.** Decisão do PO: o local do
evento sempre tem internet estável, não existe cenário de rede
intermitente a resolver. Não implementar Service Workers, IndexedDB nem
fila de sincronização em nenhuma frente do roadmap — module de PWA
offline-first saiu definitivamente (ver Roadmap de Módulos). Número
mantido (não renumerado) para não invalidar as referências cruzadas às
regras 2–6 abaixo.

**2. Alertas Automatizados de Sangria (Segurança Física)**
O sistema **nunca bloqueia venda** — faturamento não pode parar num rodeio
lotado. Em vez de um limite binário, cada operador tem dois limiares
configuráveis de dinheiro em espécie (`limiteAtencao` e `limiteCritico`,
`BigDecimal`, campos de `perfis_evento` — por evento desde a fatia 1 dos
Contextos Hierárquicos, ver seção própria) que alimentam o
`NivelAlertaNumerario` (`NORMAL` / `ATENCAO` / `CRITICO`), recalculado a
cada venda e exposto em toda resposta de caixa/venda. O papel do sistema é
monitorar e alertar a gerência — nunca decidir ou impedir; quem decide
recolher o dinheiro e registrar a **Sangria** é sempre a gerência (regra
inegociável nº 7).

> **Nota de transição:** `CaixaService` ainda não lê os limiares de
> `perfis_evento` — usa limiares fixos temporários (idênticos aos
> defaults antigos) até a fatia 2 dar `evento_id` a `Caixa` e permitir
> resolver qual `PerfilEvento` vale para um caixa aberto.

**3. Conciliação Automática: Dinheiro vs. Estoque**
Módulo de "Carga de Pista/Bar": o garçom recebe um volume X de bebida. No
fechamento, `dinheiro + débito + crédito` deve coincidir com
`(estoque inicial − estoque devolvido) × valor da bebida`.

**4. Autenticação por QR Code ou PIN Rápido**
Além do login por e-mail/senha (administrativo), funcionários operacionais usam
PIN numérico de 4 dígitos ou QR Code exclusivo do evento para acesso rápido em
terminais compartilhados com pouca luz.

**5. Preparação para Sistema Cashless**
O modelo de dados deve estar pronto para absorver "Fichas Virtuais" / pulseiras
RFID: recarga numa Central de Caixa e débito do saldo na venda.

**6. Rastreabilidade Rigorosa de Cortesias (Passe Livre)**
Emissão de passe livre exige **Motivo** (Staff, Convidado do Patrocinador,
Sorteio, Fornecedor) e **Autorizador** obrigatórios. O painel do Admin destaca
quem mais emitiu cortesias na noite.

## Backlog de Funcionalidades — Painéis (RBAC)

Ideias de produto para os painéis `OPERADOR` e `MASTER_ADMIN`, a implementar ao
longo do roadmap (não são módulos novos, são features desses painéis).

### Painel do Operador

1. **Calculadora de Troco Inteligente** — o operador digita o valor pago pelo
   cliente (em cédulas) e o valor da venda; o sistema calcula o troco. Cálculo
   em `BigDecimal` (regra inegociável nº 1).
2. **Bip de Confirmação por Áudio Dinâmico** — cada ação crítica (venda
   concluída, sangria solicitada, ponto batido) emite um som curto e distinto
   (estalo/metálico); erros emitem som grave e longo. Reforça o tema Rodeio
   Premium sem depender de leitura de tela em ambiente barulhento.
3. **Lançamento Rápido Combinado (Combo-Click)** — botões pré-configurados por
   posto (ex.: portaria: "1 ingresso Rodeio", "1 ingresso Baile", "1
   estacionamento", "Rodeio + estacionamento (desconto)") para venda em um
   clique, sem digitar valores.
4. **Botão de Pânico de Caixa ("SOS")** — botão discreto que abre uma tela de
   categorias (Troco / Problema na máquina / Mais gente / Confusão). Se a
   categoria for Troco, o operador seleciona dinamicamente quais notas precisa
   (ex.: "preciso de notas de R$ 5,00"). Dispara alerta em tempo real no painel
   do Admin — elo direto com o item "Alertas em Tempo Real" abaixo.

### Painel do Master Admin

1. **Alertas em Tempo Real (recebe o SOS do Operador)** — alerta piscando por
   caixa/posto com a categoria e o detalhe (ex.: "Caixa 2 (Estacionamento)
   precisa de notas de R$ 5,00"). Evita que o operador abandone o posto ou
   grite no meio do evento para chamar a gerência.
2. **Gráfico de Velocidade de Sangria (Previsão de Cofre)** — analisa o ritmo
   de vendas em dinheiro por bar/posto e classifica em tempo real: "Bar muito
   movimentado" / "Bar mediano" / "Bar parado".
3. **Histórico de Divergência de Peão (Scorecard de Operadores)** — relatório
   do histórico de sobra/falta de cada funcionário ao longo dos dias do
   evento; padrão recorrente de falta (ex.: sempre R$ 20 ou R$ 50) gera alerta
   para acompanhamento daquele operador/posto.
4. **Gestão de Fornecedores e Comitivas (Rateio de Lucro)** — cadastro de alas
   terceirizadas (ex.: parque de diversões, barracas) com taxa de comissão
   configurável (ex.: 15%); repasse calculado automaticamente no fechamento do
   dia.
5. **Dashboard de Custo de Funcionário em Tempo Real** — custo acumulado da
   equipe ativa durante o evento (ex.: "15 funcionários ativos, custo da hora
   corrente: R$ 450,00"), calculado a partir do registro de ponto.

> **Removidos permanentemente:** os antigos itens 6 ("Cadastro de Estoque
> por Foto/IA-OCR") e 7 ("Leitura de Vendas por Foto") saíram do backlog —
> ver "IA local removida do escopo" na seção do Catálogo Operacional. A
> conciliação da regra de negócio nº 3 (Dinheiro vs. Estoque) continua no
> roadmap, só que sempre por lançamento manual/itemização de venda, nunca
> por leitura automática de imagem.

## Backlog Estratégico de Longo Prazo

Itens de visão de produto pra vários anos — **não implementar agora**,
só entram no roadmap quando sua vez chegar. Cada um recebe brainstorming
e spec própria antes de qualquer código, como todo módulo grande do
projeto.

- **Gestão de perfis administrativos ("Operador Max").** Hoje só existem
  dois níveis de acesso (`MASTER_ADMIN` / `OPERADOR`). Entra um terceiro,
  intermediário: um perfil com poderes administrativos (gerenciar equipe,
  operar caixa) **mas sem enxergar o financeiro do rodeio** — faturamento,
  divergências, valores devidos, scorecard. Junto com ele, a regra de
  cadastro: **só um admin cadastra/aprova outro admin**, por uma ação
  própria na tela de Gerenciamento de Equipe (é isso que autoriza um
  perfil administrativo — ver a exceção na regra inegociável nº 5, que já
  vale para todos os perfis administrativos). Impacto conhecido: enum
  `PerfilAcesso`, migration, `SupabaseJwtAuthenticationConverter`,
  `@PreAuthorize` dos endpoints financeiros, e as telas que hoje assumem
  "ou é admin, ou é operador". Precisa de brainstorming próprio,
  principalmente pra definir **a fronteira exata do que é "informação
  financeira"** — é a decisão que dá ou tira sentido ao perfil inteiro.

- **Evolução dos Operadores por Cargo.** Hoje `CargoFuncionario`
  (`ADMIN`/`SUPERVISOR`/`CAIXA`/`GARCOM`/`PORTARIA`) já existe no modelo,
  mas todo mundo cai no mesmo PDV genérico. Visão futura: cada cargo
  ganha sua própria experiência de tela — Caixa (PDV, troco, vendas,
  fechamento — já existe), Portaria (controle de entrada/estacionamento,
  validação de acesso, controle de veículos), Bar (conferência de
  estoque, reposição, estimativa de consumo, apuração de perdas, sugestão
  de compra pro próximo evento), Estoque (entrada/saída/transferência/
  inventário). Arquitetura deve permitir novo cargo sem refatoração —
  cada experiência de cargo é uma tela própria consumindo o mesmo
  Catálogo Operacional e a mesma API de Caixa, nunca um sistema paralelo.
- **Configurações (modal, acessível pela Sidebar).** Substitui o antigo
  item genérico "Sistema de Temas" por um desenho concreto: um item
  **"Configurações"** na navegação de Empresa da Sidebar (já previsto na
  fatia 7 dos Contextos Hierárquicos) abre um modal com duas opções:
  - **Tema** — alterna entre as identidades visuais da plataforma (ex.:
    Velho Promoções, Controle da Arena/Rodeio Premium). Mesma ressalva de
    sempre: exige reestruturar `DESIGN-SYSTEM.md`/`tailwind.config.js`
    pra tokens parametrizáveis antes de qualquer tela assumir um tema fixo.
  - **Modo Performance** — desliga as animações decorativas/ambiente
    (poeira da arena, textura de grão, flicker do holofote, hover
    scale/transição) pra pesar menos em máquinas mais fracas de terminal
    de evento. **Nunca** remove feedback que carrega informação real
    (laço girando de carregamento, ferradura de sucesso, lampião pulsante
    de SOS) — esses continuam existindo, só sem a camada decorativa por
    cima, pra não perder a leitura de estado do sistema.
  Preferência de tema/performance persiste (ex.: `localStorage`), não é
  por sessão.
- **Assistente Inteligente.** Chat de apoio ao Admin — consultar
  indicadores, tirar dúvida sobre o evento, explicar divergência de
  caixa, sugerir decisão, gerar relatório, consultar estoque/histórico.
  Modelos hospedados em nuvem (ver nota na seção do Catálogo Operacional
  sobre IA local vs. IA em nuvem). **Nunca acoplar a lógica do sistema
  direto a um provedor de IA específico** — criar uma camada de
  abstração (`ProvedorIA` ou equivalente) desde o primeiro commit, pra
  trocar de provedor no futuro sem tocar no resto do sistema. Mesmo
  princípio de porta/estratégia já usado pro importador de Catálogo.
- **Aprovação de usuários com foto no e-mail.** O e-mail "Aprovar Peão"
  (regra inegociável nº 5) passa a incluir a fotografia enviada no
  cadastro, além do link — a gerência identifica visualmente quem está
  aprovando sem precisar abrir o sistema primeiro.
- **Melhorias futuras da Landing Page.** Mais conteúdo institucional,
  galerias, parceiros, patrocinadores, linha do tempo, vídeos,
  depoimentos — experiência mais premium. Depende da Landing base (já
  entregue) estar publicada e validada com uso real antes de investir
  em conteúdo adicional.

## Recomendações de Arquitetura para Escalabilidade

À medida que Evento, Área Pública e Catálogo Operacional entram, o projeto
deve seguir estas diretrizes para não perder a limpeza arquitetural:

1. **Reorganizar por domínio, não só por camada técnica.** O pacote flat
   atual (`controller/service/repository/model/dto` únicos) funcionava com 7
   controllers; não escala bem misturando endpoints públicos e operacionais.
   Evoluir para subpacotes por domínio — `com.arena.rodeio.evento`,
   `.catalogo`, `.caixa`, `.publico` — mantendo a mesma disciplina de
   camadas dentro de cada um.
2. **DTOs públicos e administrativos nunca compartilhados 1:1.** Mesmo
   quando a entidade é a mesma (`Evento`), a Landing e o Admin devem ter
   response shapes distintos desde o primeiro commit — evita vazar campo
   sensível por uma serialização futura descuidada.
3. **Matchers de segurança explícitos por área**, não uma regra geral com
   exceções pontuais — `/api/eventos/publicos/**` com `permitAll()`
   restrito a `GET`, resto do sistema continua exigindo role. Mais fácil de
   auditar (ver regra inegociável nº 6).
4. **Importação de catálogo como porta/estratégia desacoplada do formato**
   (`ImportadorProdutos`, hoje só `Json`) — CSV/Excel/API entram como novas
   implementações, nunca como `if/else` dentro do mesmo método.
5. **Disciplina incremental, sem antecipar abstração.** Mesma prática já
   usada no projeto (ex.: não criar entidade `Fornecedor` enquanto só há um
   campo de texto consumindo o dado) — Evento e Catálogo devem crescer em
   fatias pequenas e testáveis, como o Módulo 2 já foi entregue.
6. **`eventoId` como parâmetro explícito, nunca estado escondido.** A
   navegação por Contextos Hierárquicos (ver seção própria) deve propagar
   o evento ativo pela **URL** (`/admin-dashboard/eventos/:eventoId/*`) e
   por parâmetro explícito nos endpoints — nunca por um "evento atual"
   guardado só em memória/localStorage sem refletir na rota. Isso mantém
   link direto, compartilhável e permite abrir dois eventos em abas
   diferentes sem um "vazar" pro outro.

## Como Rodar

```bash
# Back-end (requer JDK 21+ e variáveis de ambiente do Supabase)
cd backend
.\mvnw.cmd spring-boot:run   # macOS/Linux: ./mvnw spring-boot:run

# Front-end
cd frontend
npm install
npm run dev   # http://localhost:5173
```

Variáveis de ambiente: ver `backend/src/main/resources/application.yml` e
`frontend/.env.example`.

## Requisitos de Cadastro (Módulo 1)

Além de nome, e-mail e senha, o cadastro do Peão (`AuthPage`, formulário de
Cadastro) exige:
- **Foto** (captura por câmera ou upload) — coluna `foto_url`. Usada pelo
  Admin para identificação visual imediata (a lista de operadores mostra a
  foto ao lado do nome). Upload vai para o bucket `fotos-funcionarios` do
  Supabase Storage; a trigger de criação do perfil copia a URL junto com os
  demais metadados do cadastro.

> **Fatia 1 dos Contextos Hierárquicos concluída:** `area_trabalho`,
> `cargo`, `status_aprovacao` e os limites de numerário migraram de
> `perfis_funcionarios` para a nova tabela `perfis_evento` (por evento) —
> só `nome_completo`/`email`/`foto_url`/`perfil_acesso` (RBAC, continua
> global) permanecem na identidade. O cadastro público não pede mais
> Área de Trabalho: quem define cargo/área/limites agora é o Admin, ao
> adicionar a identidade já cadastrada à equipe de um evento específico
> (`Gerenciamento de Equipe` → "Adicionar à Equipe"). Ver "Entidade
> Central: Evento" acima e o módulo 6 do roadmap, fatia 1.

## Roadmap de Módulos

1. **Autenticação e Gestão de Funcionários** ✅ concluído (inclui Aprovação de
   Gerência, RBAC validado ponta a ponta, Foto no cadastro)
2. **Caixas, Vendas e Sangrias** ← em desenvolvimento
   - Back-end pronto: entidades `Caixa`/`Venda`/`Sangria`, saldo em espécie
     sempre derivado (nunca armazenado), alerta `ALERTA_SANGRIA_ATINGIDO` na
     resposta de venda em DINHEIRO, rotas em `/api/caixas` (scripts SQL 004–006)
   - Abertura/fechamento 100% do Admin (regra inegociável nº 7): fluxo
     "Abrir Caixa" com lista de operadores (foto + área); fechamento exige
     valor contado fisicamente + motivo, calculando `divergencia`
     (sobra/falta) contra o saldo derivado dos lançamentos
   - `GET /api/caixas/meu` (Operador acompanha o próprio status) e
     `GET /api/caixas/abertos` (Admin vê o status de todo mundo)
   - Landing do Operador vira hub de funções ("Vender" leva ao PDV em
     `/operador-dashboard/venda`; só habilitado com caixa aberto)
   - Gerenciamento de Equipe do Admin (`/admin-dashboard/equipe`): busca,
     filtro por área, grid de operadores com badge de status de caixa e
     fluxo de fechamento com teclado numérico + motivo
   - PDV do Operador (venda): Combo-Click, Calculadora de Troco, bips por
     Web Audio, `SeloNumerario` com o `NivelAlertaNumerario` do caixa
     (nunca bloqueia DINHEIRO) e SOS via Supabase Realtime (canal `arena-sos`)
   - ✅ Painel do Admin assina o canal `arena-sos` (alerta piscando em
     qualquer tela, `DashboardLayout` + `useSosAlertas`), sangria é
     registrada pela UI (`Gerenciamento de Equipe` → `SangriaModal`), o SOS
     é persistido no back-end (`sos_alertas`, script 007 — histórico
     sobrevive a um Admin que estava offline) e o Scorecard de Divergência
     (`/admin-dashboard/scorecard`) consolida sobra/falta por operador com
     alerta de padrão recorrente
   - ✅ Regra de negócio nº 2 revisada: `limiteSangria` binário virou dois
     limiares por operador (`limiteAtencao`/`limiteCritico`, script 008) que
     alimentam o `NivelAlertaNumerario`; painel "Recolhimento Recomendado"
     em Gerenciamento de Equipe lista caixas em ATENCAO/CRITICO em tempo
     real (Realtime na tabela `vendas`) com ação direta de Registrar Sangria
3. **Evento (entidade central)** ✅ Sprint 1 concluída — migration
   (`012_eventos.sql`), entidade `Evento`, CRUD administrativo
   (`/api/eventos`) e state machine completa de status (`RASCUNHO` →
   `PUBLICADO` → `EM_ANDAMENTO` → `ENCERRADO`, mais `CANCELADO`/`ARQUIVADO`),
   com slug gerado e imutável. Tela simples `/admin-dashboard/eventos` só
   para validar o domínio — sem UX refinada ainda. Isolado por design:
   nenhum outro módulo (Caixa, Funcionário, Catálogo) referencia Evento
   nesta entrega (ver "Entidade Central: Evento" acima).
4. **Landing Page Pública** ← próximo — rota `/`, endpoint público de leitura de
   eventos publicados, consumo dos assets oficiais em `images/`. Depende de (3).
5. **Reorganização de Rotas** — `AuthPage` migra para `/auth`, ajusta
   `ProtectedRoute` e o redirect de rota desconhecida. Depende de (4) estar
   funcional, para não deixar a raiz sem Landing.
6. **Contextos Hierárquicos (Empresa → Evento → Centro de Operações)** ←
   próximo — substitui o antigo "Caixa × Evento" por um escopo maior,
   decidido junto com a separação de Equipe em identidade global vs.
   perfil operacional por evento (ver "Entidade Central: Evento" e regras
   inegociáveis nº 5/6). Decompõe em fatias, nesta ordem (cada uma só
   avança depois da anterior estar testada):
   1. ✅ **concluída** — tabela `perfis_evento`: área de trabalho, cargo,
      `status_aprovacao`, limites de numerário, tudo por evento; a
      identidade global em `perfis_funcionarios` encolheu pro mínimo
      (nome, e-mail, foto, `perfil_acesso`). Decisão confirmada nesta
      entrega: `perfil_acesso` (a role de RBAC em si) **continua
      global** — não virou por evento, pra não exigir redesenho do
      `SupabaseJwtAuthenticationConverter`/`@PreAuthorize` agora. O que
      passou a exigir aprovação por evento foi só o *gate* de acesso
      ("aprovado em pelo menos um evento", já que ainda não há seletor
      de evento nenhum na UI — isso é a fatia 4). Cadastro público não
      pede mais Área de Trabalho; quem define cargo/área/limites agora é
      o Admin, em Gerenciamento de Equipe → "Adicionar à Equipe".
   2. `Caixa` ganha `evento_id`. Retrofit de schema — decisão pendente
      sobre backfill de caixas históricos sem evento associado.
   3. Backend: todo endpoint operacional (`/api/caixas/*`, `/api/sos/*`,
      scorecard, histórico) passa a exigir `eventoId` e filtrar por ele.
   4. Frontend: rotas migram para `/admin-dashboard/eventos/:eventoId/*`
      (ver "Visão de Produto e Arquitetura de Rotas").
   5. Tela nova **Workspace de Eventos** em `/admin-dashboard` — lista de
      eventos (futuros/em andamento/encerrados), estatística geral,
      "Administrar Evento" leva ao Centro de Operações daquele evento.
   6. `AdminLandingPage` (hoje "Centro de Operações" global) passa a
      renderizar dados **só do evento selecionado**.
   7. `Sidebar`/`AdminLayout` se reorganizam em duas camadas: navegação de
      Empresa (Workspace, Catálogo, Configurações) e, só depois de entrar
      num evento, a navegação do Centro de Operações daquele evento
      (Caixa, Equipe, Scorecard, Histórico, SOS, Estoque).
7. **Catálogo Operacional (evolução)** — campos `unidade`/`fornecedor`/
   `observacoes` em `Produto` + importação em lote via JSON.
8. Itemização de Venda (`Venda` ganha produto+quantidade) — pré-requisito da
   conciliação.
9. Carga de pista/bar (alocação de estoque a operador/posto no início do turno).
10. Conciliação Dinheiro × Estoque no fechamento (regra de negócio nº 3) —
    depende de (8) e (9), sempre manual (sem IA — ver acima).
11. Cortesias e relatórios do Admin
12. Cashless/RFID (preparação de modelo de dados para pulseira/ficha
    virtual — regra de negócio nº 5). **PWA offline-first removido
    definitivamente do roadmap** (ver Regra de Negócio nº 1): o local do
    evento sempre tem internet estável, não há cenário de rede
    intermitente a resolver.
13. Ver "Backlog Estratégico de Longo Prazo" (Gestão de perfis
    administrativos/"Operador Max", Evolução dos Operadores por Cargo,
    Configurações — Tema e Modo Performance, Assistente Inteligente,
    melhorias da Landing) — sem posição fixa ainda, entram quando a vez
    chegar.

## Dívida Técnica de Design

✅ **Quitada na migração total do front-end (2026-07-02).** Todo o front foi
refatorado para o DESIGN-SYSTEM.md: zero glassmorphism (superfícies sólidas
de madeira), zero cor crua do Tailwind (só tokens), zero `rounded-2xl`,
`min-h-dvh` em toda página, dígitos tabulares em todo valor monetário,
ícones 100% SVG próprios e componentes compartilhados em
`frontend/src/components/ui/` (`Botao`, `Alerta`, `Modal`, `Avatar`,
`SeloCaixa`). O checklist pre-flight do DESIGN-SYSTEM.md roda mecanicamente
por grep e deve continuar zerado em toda tela nova.

## Pendências Técnicas

- **Avatar do rodapé da sidebar do Admin sempre mostra a silhueta.**
  `PerfilUsuario` (`frontend/src/lib/auth.tsx`) ainda não expõe `foto_url` —
  `RodapeUsuario` em `frontend/src/components/navigation/Sidebar.tsx` chama
  `Avatar` com `fotoUrl={null}` hardcoded. Resolver exige estender
  `buscarPerfil` para trazer `foto_url` de `perfis_funcionarios` e propagar
  pelo `AuthContext`. Não é regressão (o header antigo do Admin nem exibia
  foto), mas o Master Admin com foto cadastrada continua vendo o fallback
  genérico até isso ser feito.

package com.arena.rodeio.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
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
import com.arena.rodeio.model.Evento;
import com.arena.rodeio.model.FormaPagamento;
import com.arena.rodeio.model.NivelAlertaNumerario;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.Sangria;
import com.arena.rodeio.model.StatusAprovacao;
import com.arena.rodeio.model.StatusCaixa;
import com.arena.rodeio.model.StatusEvento;
import com.arena.rodeio.repository.CaixaRepository;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
import com.arena.rodeio.repository.SangriaRepository;
import com.arena.rodeio.repository.VendaRepository;

@Service
public class CaixaService {

    /**
     * Fallback dos limiares de numerário: usado quando não existe NENHUM
     * PerfilEvento para o par (eventoId, operadorId) do caixa — ex.: dado
     * legado de antes desta tabela existir, ou uma remoção manual da linha
     * no banco. Não cobre "operador desativado da equipe": PerfilEventoService
     * .desativar() só marca ativo=false, a linha continua existindo e
     * avaliarNivelAlerta não filtra por ativo — então o desativado continua
     * com os limiares reais dele, que é o comportamento correto (o caixa
     * já aberto não pode quebrar por uma mudança de equipe no meio do turno).
     * São os mesmos valores dos defaults de coluna de perfis_evento.
     */
    private static final BigDecimal LIMITE_ATENCAO_PADRAO = new BigDecimal("5000.00");
    private static final BigDecimal LIMITE_CRITICO_PADRAO = new BigDecimal("10000.00");

    /**
     * Status de Evento em que "Abrir Caixa" deixa de fazer sentido: o
     * Centro de Operações de um evento nesses estados é somente-leitura
     * (ver CLAUDE.md § Histórico de Eventos) — RASCUNHO, PUBLICADO e
     * EM_ANDAMENTO continuam liberados.
     */
    private static final Set<StatusEvento> STATUS_EVENTO_BLOQUEIAM_ABERTURA =
        EnumSet.of(StatusEvento.ENCERRADO, StatusEvento.CANCELADO, StatusEvento.ARQUIVADO);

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

        var evento = eventoRepository.findById(eventoId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Evento não encontrado."));

        // Centro de Operações de evento ENCERRADO/CANCELADO/ARQUIVADO é
        // somente-leitura (ver CLAUDE.md § Histórico de Eventos) — nunca
        // "Abrir Caixa". RASCUNHO/PUBLICADO/EM_ANDAMENTO continuam liberados.
        if (STATUS_EVENTO_BLOQUEIAM_ABERTURA.contains(evento.getStatus())) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                "Não é possível abrir caixa num evento %s.".formatted(evento.getStatus()));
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

    /**
     * Sangria: recolhimento de dinheiro físico por um MASTER_ADMIN.
     * O @PreAuthorize do controller garante a role; aqui garantimos as
     * invariantes financeiras (caixa aberto, valor disponível em espécie).
     */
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

    /**
     * Lista todas as sangrias já registradas, mais recentes primeiro —
     * alimenta o Activity Feed do Centro de Operações do Evento. Resumo
     * enxuto (sem saldoEmEspecie) porque o feed só precisa mostrar
     * "quanto, quando, de qual operador".
     */
    @Transactional(readOnly = true)
    public List<SangriaResumoResponse> listarTodasSangrias() {
        return sangriaRepository.findAllByOrderByRegistradaEmDesc().stream()
            .map(SangriaResumoResponse::from)
            .toList();
    }

    /**
     * Fechamento de caixa: exclusivo do MASTER_ADMIN (regra inegociável nº 7).
     * O valor contado fisicamente (request.valorFinalConfirmado) é gravado
     * junto com o saldo calculado no momento — a divergência entre os dois
     * (sobra/falta) fica registrada para sempre, mesmo que vendas futuras de
     * OUTRO caixa mudem os totais do operador.
     *
     * O snapshot de valor/hora resolve a área do operador pelo PerfilEvento
     * daquele evento (override por área); sem perfil, cai no valor global.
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

        var perfilEvento = perfilEventoRepository
            .findByEventoIdAndFuncionarioId(caixa.getEventoId(), caixa.getOperadorId())
            .orElse(null);
        var areaTrabalho = perfilEvento == null ? null : perfilEvento.getAreaTrabalho();
        var valorHoraAplicado = valorHoraService.resolverValorHoraEfetivoAgora(areaTrabalho).orElse(null);
        var minutosTrabalhados = Duration.between(caixa.getDataAbertura(), Instant.now()).toMinutes();
        var valorTotalCalculado = valorHoraAplicado == null
            ? null
            : valorHoraAplicado.multiply(BigDecimal.valueOf(minutosTrabalhados))
                .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_EVEN);

        caixa.fechar(valorFinal, request.motivo().trim(), valorHoraAplicado, valorTotalCalculado);

        return CaixaResponse.from(caixa, saldoEmEspecie, avaliarComPerfil(perfilEvento, saldoEmEspecie));
    }

    /** Lista todos os caixas ABERTO — tela Gerenciamento de Equipe do Admin. */
    @Transactional(readOnly = true)
    public List<CaixaResponse> listarAbertos() {
        return caixaRepository.findByStatus(StatusCaixa.ABERTO).stream()
            .map(this::paraResponse)
            .toList();
    }

    /**
     * Lista todos os caixas FECHADO, mais recentes primeiro — alimenta o
     * Scorecard de Divergência (Master Admin backlog, item 3). Cada resposta
     * já carrega a divergência (sobra/falta) travada no fechamento.
     */
    @Transactional(readOnly = true)
    public List<CaixaResponse> listarFechados() {
        return caixaRepository.findByStatusOrderByDataFechamentoDesc(StatusCaixa.FECHADO).stream()
            .map(this::paraResponse)
            .toList();
    }

    /**
     * Status do próprio caixa do Operador (tela "Aguardando gerência abrir
     * caixa" / "Caixa Aberto"). Optional vazio quando não há turno aberto —
     * não é um erro, é o estado normal antes do Admin abrir o caixa.
     */
    @Transactional(readOnly = true)
    public Optional<CaixaResponse> buscarMeuCaixaAberto(UUID operadorId) {
        return caixaRepository.findByOperadorIdAndStatus(operadorId, StatusCaixa.ABERTO)
            .map(this::paraResponse);
    }

    private CaixaResponse paraResponse(Caixa caixa) {
        var saldoEmEspecie = calcularSaldoEmEspecie(caixa);
        return CaixaResponse.from(caixa, saldoEmEspecie, avaliarNivelAlerta(caixa, saldoEmEspecie));
    }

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

    /**
     * Perfil nulo (nenhum PerfilEvento para este par evento/operador — ver
     * comentário dos limiares padrão acima) cai nos limiares de fallback.
     * Um operador desativado (ativo=false) NÃO cai aqui: a linha continua
     * existindo e é encontrada normalmente, com os limiares reais dele.
     */
    private NivelAlertaNumerario avaliarComPerfil(PerfilEvento perfilEvento, BigDecimal saldoEmEspecie) {
        var atencao = perfilEvento == null ? LIMITE_ATENCAO_PADRAO : perfilEvento.getLimiteAtencao();
        var critico = perfilEvento == null ? LIMITE_CRITICO_PADRAO : perfilEvento.getLimiteCritico();
        return NivelAlertaNumerario.avaliar(saldoEmEspecie, atencao, critico);
    }

    /**
     * Fonte única da verdade do dinheiro físico no caixa:
     * saldo_inicial + vendas em DINHEIRO − sangrias, tudo somado no banco.
     * Débito/crédito/PIX não acumulam espécie e ficam fora da conta.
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

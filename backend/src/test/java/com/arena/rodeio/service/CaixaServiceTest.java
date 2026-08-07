package com.arena.rodeio.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.AberturaCaixaRequest;
import com.arena.rodeio.dto.FecharCaixaRequest;
import com.arena.rodeio.model.Caixa;
import com.arena.rodeio.model.CargoFuncionario;
import com.arena.rodeio.model.Evento;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.Sangria;
import com.arena.rodeio.model.StatusCaixa;
import com.arena.rodeio.repository.CaixaRepository;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
import com.arena.rodeio.repository.SangriaRepository;
import com.arena.rodeio.repository.VendaRepository;

@ExtendWith(MockitoExtension.class)
class CaixaServiceTest {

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

    private PerfilEvento perfilPendente(UUID eventoId, UUID operadorId,
                                        String area, String atencao, String critico) {
        return new PerfilEvento(eventoId, operadorId, CargoFuncionario.CAIXA,
            area, new BigDecimal(atencao), new BigDecimal(critico));
    }

    /**
     * Evento fictício em RASCUNHO (status default de Evento) — usado nos
     * testes de abrir() que não exercitam a validação de status em si,
     * só precisam de um Evento existente e num estado permitido.
     */
    private Evento eventoRascunho() {
        return new Evento("Rodeio Teste", "rodeio-teste", UUID.randomUUID(),
            LocalDate.now(), LocalDate.now().plusDays(1));
    }

    /** Evento avançado até ENCERRADO pela sequência real de transições. */
    private Evento eventoEncerrado() {
        var evento = eventoRascunho();
        evento.publicar();
        evento.iniciar();
        evento.encerrar();
        return evento;
    }

    @Test
    void fechar_calculaMinutosEValorTotalQuandoValorHoraConfigurado() {
        var operadorId = UUID.randomUUID();
        var caixa = mock(Caixa.class);
        when(caixa.getId()).thenReturn(UUID.randomUUID());
        when(caixa.getOperadorId()).thenReturn(operadorId);
        when(caixa.estaAberto()).thenReturn(true);
        when(caixa.getSaldoInicial()).thenReturn(new BigDecimal("100.00"));
        when(caixa.getDataAbertura()).thenReturn(Instant.now().minus(570, ChronoUnit.MINUTES));
        when(caixaRepository.findById(any())).thenReturn(Optional.of(caixa));
        when(vendaRepository.somarPorCaixaEFormaPagamento(any(), any())).thenReturn(BigDecimal.ZERO);
        when(sangriaRepository.somarPorCaixa(any())).thenReturn(BigDecimal.ZERO);

        when(caixa.getEventoId()).thenReturn(UUID.randomUUID());
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(any(), any()))
            .thenReturn(Optional.empty());

        // Sem PerfilEvento cadastrado para este operador neste evento
        // (stub acima retorna Optional.empty()) a área de trabalho não é
        // resolvida — o snapshot de valor/hora cai no valor GLOBAL (null).
        when(valorHoraService.resolverValorHoraEfetivoAgora(null))
            .thenReturn(Optional.of(new BigDecimal("20.00")));

        service.fechar(caixa.getId(), new FecharCaixaRequest(new BigDecimal("150.00"), "Fim de turno"));

        // Verifica a chamada a fechar(...) com os 4 argumentos: 570 minutos
        // (9h30) × R$20,00/h = R$190,00.
        org.mockito.Mockito.verify(caixa).fechar(
            org.mockito.ArgumentMatchers.eq(new BigDecimal("150.00")),
            org.mockito.ArgumentMatchers.eq("Fim de turno"),
            org.mockito.ArgumentMatchers.argThat(valor -> valor != null && valor.compareTo(new BigDecimal("20.00")) == 0),
            org.mockito.ArgumentMatchers.argThat(valor -> valor != null && valor.compareTo(new BigDecimal("190.00")) == 0));
    }

    @Test
    void fechar_gravaSnapshotNuloQuandoValorHoraNaoConfigurado() {
        var operadorId = UUID.randomUUID();
        var caixa = mock(Caixa.class);
        when(caixa.getId()).thenReturn(UUID.randomUUID());
        when(caixa.getOperadorId()).thenReturn(operadorId);
        when(caixa.estaAberto()).thenReturn(true);
        when(caixa.getSaldoInicial()).thenReturn(new BigDecimal("100.00"));
        when(caixa.getDataAbertura()).thenReturn(Instant.now().minus(60, ChronoUnit.MINUTES));
        when(caixaRepository.findById(any())).thenReturn(Optional.of(caixa));
        when(vendaRepository.somarPorCaixaEFormaPagamento(any(), any())).thenReturn(BigDecimal.ZERO);
        when(sangriaRepository.somarPorCaixa(any())).thenReturn(BigDecimal.ZERO);

        when(caixa.getEventoId()).thenReturn(UUID.randomUUID());
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(any(), any()))
            .thenReturn(Optional.empty());

        when(valorHoraService.resolverValorHoraEfetivoAgora(null)).thenReturn(Optional.empty());

        service.fechar(caixa.getId(), new FecharCaixaRequest(new BigDecimal("150.00"), "Fim de turno"));

        org.mockito.Mockito.verify(caixa).fechar(
            org.mockito.ArgumentMatchers.eq(new BigDecimal("150.00")),
            org.mockito.ArgumentMatchers.eq("Fim de turno"),
            org.mockito.ArgumentMatchers.isNull(),
            org.mockito.ArgumentMatchers.isNull());
    }

    @Test
    void fechar_aplicaValorHoraDoOverrideDaAreaDoPerfilDoEvento() {
        var eventoId = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        var caixa = mock(Caixa.class);
        when(caixa.getId()).thenReturn(UUID.randomUUID());
        when(caixa.getEventoId()).thenReturn(eventoId);
        when(caixa.getOperadorId()).thenReturn(operadorId);
        when(caixa.estaAberto()).thenReturn(true);
        when(caixa.getSaldoInicial()).thenReturn(new BigDecimal("100.00"));
        when(caixa.getDataAbertura()).thenReturn(Instant.now().minus(60, ChronoUnit.MINUTES));
        when(caixaRepository.findById(any())).thenReturn(Optional.of(caixa));
        when(vendaRepository.somarPorCaixaEFormaPagamento(any(), any())).thenReturn(BigDecimal.ZERO);
        when(sangriaRepository.somarPorCaixa(any())).thenReturn(BigDecimal.ZERO);

        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.of(perfilAprovado(eventoId, operadorId, "Portaria", "5000.00", "10000.00")));
        // Override da area vale mais que o global: se o service passar null,
        // este stub nao casa e o valor/hora sai nulo, quebrando o teste.
        when(valorHoraService.resolverValorHoraEfetivoAgora("Portaria"))
            .thenReturn(Optional.of(new BigDecimal("40.00")));

        service.fechar(caixa.getId(), new FecharCaixaRequest(new BigDecimal("100.00"), "Fim de turno"));

        // 60 min a R$40,00/h = R$40,00
        org.mockito.Mockito.verify(caixa).fechar(
            org.mockito.ArgumentMatchers.eq(new BigDecimal("100.00")),
            org.mockito.ArgumentMatchers.eq("Fim de turno"),
            org.mockito.ArgumentMatchers.argThat(v -> v != null && v.compareTo(new BigDecimal("40.00")) == 0),
            org.mockito.ArgumentMatchers.argThat(v -> v != null && v.compareTo(new BigDecimal("40.00")) == 0));
    }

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
        when(eventoRepository.findById(eventoId)).thenReturn(Optional.of(eventoRascunho()));
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.empty());

        var request = new AberturaCaixaRequest(operadorId, new BigDecimal("100.00"));

        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("não faz parte da equipe");
    }

    @Test
    void abrir_rejeitaOperadorComPerfilPendenteNoEvento() {
        var eventoId = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        when(eventoRepository.findById(eventoId)).thenReturn(Optional.of(eventoRascunho()));
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.of(perfilPendente(eventoId, operadorId, "Bar de Fora", "5000.00", "10000.00")));

        var request = new AberturaCaixaRequest(operadorId, new BigDecimal("100.00"));

        // Perfil existe mas ainda não passou pela aprovação da gerência
        // (regra inegociável nº 5) — não pode abrir caixa.
        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("não faz parte da equipe");
    }

    @Test
    void abrir_rejeitaOperadorComPerfilAprovadoMasInativoNoEvento() {
        var eventoId = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        when(eventoRepository.findById(eventoId)).thenReturn(Optional.of(eventoRascunho()));
        var perfil = perfilAprovado(eventoId, operadorId, "Bar de Fora", "5000.00", "10000.00");
        perfil.desativar();
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.of(perfil));

        var request = new AberturaCaixaRequest(operadorId, new BigDecimal("100.00"));

        // Perfil aprovado no passado, mas removido da equipe deste evento
        // (ativo = false) — não pode abrir caixa.
        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("não faz parte da equipe");
    }

    @Test
    void abrir_rejeitaEventoInexistente() {
        var eventoId = UUID.randomUUID();
        when(eventoRepository.findById(eventoId)).thenReturn(Optional.empty());

        var request = new AberturaCaixaRequest(UUID.randomUUID(), new BigDecimal("100.00"));

        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Evento não encontrado");
    }

    @Test
    void abrir_rejeitaEventoEncerrado() {
        var eventoId = UUID.randomUUID();
        when(eventoRepository.findById(eventoId)).thenReturn(Optional.of(eventoEncerrado()));

        var request = new AberturaCaixaRequest(UUID.randomUUID(), new BigDecimal("100.00"));

        // Centro de Operações de evento ENCERRADO é somente-leitura — nunca
        // "Abrir Caixa" (ver CLAUDE.md § Histórico de Eventos).
        assertThatThrownBy(() -> service.abrir(UUID.randomUUID(), eventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Não é possível abrir caixa")
            .hasMessageContaining("ENCERRADO")
            .satisfies(exception -> assertThat(((ResponseStatusException) exception).getStatusCode().value())
                .isEqualTo(422));
    }

    @Test
    void abrir_rejeitaQuemJaTemCaixaAbertoCitandoOEvento() {
        var eventoDestino = UUID.randomUUID();
        var eventoDoCaixaAberto = UUID.randomUUID();
        var operadorId = UUID.randomUUID();
        when(eventoRepository.findById(eventoDestino)).thenReturn(Optional.of(eventoRascunho()));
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
        when(eventoRepository.findById(eventoId)).thenReturn(Optional.of(eventoRascunho()));
        // Limiares baixos (50/100) com saldo inicial de 60: só sai ATENCAO se
        // o service realmente usar ESTE perfil — 5000/10000 (o fallback)
        // classificaria o mesmo saldo como NORMAL e não provaria nada
        // (Achado 5 da revisão).
        when(perfilEventoRepository.findByEventoIdAndFuncionarioId(eventoId, operadorId))
            .thenReturn(Optional.of(perfilAprovado(eventoId, operadorId, "Bar de Fora", "50.00", "100.00")));
        when(caixaRepository.findByOperadorIdAndStatus(operadorId, StatusCaixa.ABERTO))
            .thenReturn(Optional.empty());
        when(caixaRepository.save(any())).thenAnswer(invocacao -> invocacao.getArgument(0));

        var resposta = service.abrir(adminId, eventoId, new AberturaCaixaRequest(operadorId, new BigDecimal("60.00")));

        assertThat(resposta.operadorId()).isEqualTo(operadorId);
        assertThat(resposta.nivelAlerta().name()).isEqualTo("ATENCAO");
        org.mockito.Mockito.verify(caixaRepository).save(org.mockito.ArgumentMatchers.argThat(
            c -> eventoId.equals(c.getEventoId()) && operadorId.equals(c.getOperadorId())));
    }

    @Test
    void listarTodasSangrias_retornaResumoComOperadorIdDoCaixa() {
        var operadorId = UUID.randomUUID();
        var caixaId = UUID.randomUUID();
        var sangriaId = UUID.randomUUID();
        var agora = Instant.now();

        var caixa = mock(Caixa.class);
        when(caixa.getId()).thenReturn(caixaId);
        when(caixa.getOperadorId()).thenReturn(operadorId);

        var sangria = mock(Sangria.class);
        when(sangria.getId()).thenReturn(sangriaId);
        when(sangria.getCaixa()).thenReturn(caixa);
        when(sangria.getValor()).thenReturn(new BigDecimal("50.00"));
        when(sangria.getRegistradaEm()).thenReturn(agora);

        when(sangriaRepository.findAllByOrderByRegistradaEmDesc()).thenReturn(List.of(sangria));

        var resultado = service.listarTodasSangrias();

        assertThat(resultado).hasSize(1);
        var resumo = resultado.get(0);
        assertThat(resumo.id()).isEqualTo(sangriaId);
        assertThat(resumo.caixaId()).isEqualTo(caixaId);
        assertThat(resumo.operadorId()).isEqualTo(operadorId);
        assertThat(resumo.valor()).isEqualByComparingTo("50.00");
        assertThat(resumo.registradaEm()).isEqualTo(agora);
    }
}

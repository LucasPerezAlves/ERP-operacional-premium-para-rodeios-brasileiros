package com.arena.rodeio.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.SosAlertaRequest;
import com.arena.rodeio.model.Caixa;
import com.arena.rodeio.model.CategoriaSos;
import com.arena.rodeio.repository.SosAlertaRepository;

import jakarta.validation.Validation;

@ExtendWith(MockitoExtension.class)
class SosAlertaServiceTest {

    private static final UUID CAIXA_ID = UUID.randomUUID();
    private static final UUID DONO = UUID.randomUUID();

    @Mock private SosAlertaRepository sosAlertaRepository;
    @Mock private CaixaService caixaService;

    private SosAlertaService service;
    private Caixa caixa;

    @BeforeEach
    void setUp() {
        service = new SosAlertaService(sosAlertaRepository, caixaService);
        caixa = new Caixa(UUID.randomUUID(), DONO, UUID.randomUUID(), new BigDecimal("200.00"));
    }

    private SosAlertaRequest request(BigDecimal saldoInformado) {
        return new SosAlertaRequest(CAIXA_ID, "Peão de Teste", CategoriaSos.TROCO, saldoInformado);
    }

    private void dadoCaixaAbertoComSaldo(String saldo) {
        when(caixaService.buscarCaixaAberto(CAIXA_ID)).thenReturn(caixa);
        when(caixaService.calcularSaldoEmEspecie(caixa)).thenReturn(new BigDecimal(saldo));
        when(sosAlertaRepository.save(any())).thenAnswer(invocacao -> invocacao.getArgument(0));
    }

    @Test
    void registrar_recusaCaixaDeOutroOperador() {
        when(caixaService.buscarCaixaAberto(CAIXA_ID)).thenReturn(caixa);

        assertThatThrownBy(() -> service.registrar(UUID.randomUUID(), false, request(null)))
            .isInstanceOfSatisfying(ResponseStatusException.class, excecao -> {
                assertThat(excecao.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
                assertThat(excecao.getReason()).isEqualTo(
                    "Este caixa pertence a outro operador. Acione o SOS pelo seu próprio caixa.");
            });
        verifyNoInteractions(sosAlertaRepository);
    }

    @Test
    void registrar_recusaCaixaFechado() {
        when(caixaService.buscarCaixaAberto(CAIXA_ID))
            .thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Este caixa já foi fechado."));

        assertThatThrownBy(() -> service.registrar(DONO, false, request(null)))
            .isInstanceOfSatisfying(ResponseStatusException.class,
                excecao -> assertThat(excecao.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
        verifyNoInteractions(sosAlertaRepository);
    }

    @Test
    void registrar_gravaSaldoCalculadoNoServidor() {
        dadoCaixaAbertoComSaldo("270.00");

        var resposta = service.registrar(DONO, false, request(new BigDecimal("99999.00")));

        assertThat(resposta.saldoEmEspecie()).isEqualByComparingTo("270.00");
        assertThat(resposta.operadorId()).isEqualTo(DONO);
    }

    @Test
    void registrar_aceitaRequestSemSaldo() {
        dadoCaixaAbertoComSaldo("270.00");
        try (var fabrica = Validation.buildDefaultValidatorFactory()) {
            assertThat(fabrica.getValidator().validate(request(null))).isEmpty();
        }

        var resposta = service.registrar(DONO, false, request(null));

        assertThat(resposta.saldoEmEspecie()).isEqualByComparingTo("270.00");
    }

    @Test
    void registrar_liberaMasterAdminEmQualquerCaixa() {
        dadoCaixaAbertoComSaldo("270.00");

        var resposta = service.registrar(UUID.randomUUID(), true, request(null));

        assertThat(resposta.categoria()).isEqualTo(CategoriaSos.TROCO);
    }
}

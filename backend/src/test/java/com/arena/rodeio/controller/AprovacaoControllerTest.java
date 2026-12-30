package com.arena.rodeio.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.HtmlUtils;

import com.arena.rodeio.service.AprovacaoTokenService;
import com.arena.rodeio.service.PerfilEventoService;

/** Página que a gerência vê ao clicar no link do e-mail. */
@ExtendWith(MockitoExtension.class)
class AprovacaoControllerTest {

    private static final UUID PERFIL = UUID.randomUUID();

    @Mock private PerfilEventoService perfilEventoService;
    @Mock private AprovacaoTokenService tokenService;
    @InjectMocks private AprovacaoController controller;

    @Test
    void mostraOMotivoQuandoAAprovacaoNaoEPossivel() {
        when(tokenService.validarToken(PERFIL, "token")).thenReturn(true);
        when(perfilEventoService.aprovar(PERFIL)).thenThrow(
            new ResponseStatusException(HttpStatus.CONFLICT, "Este operador foi recusado."));

        var resposta = controller.aprovar(PERFIL, "token");

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(HtmlUtils.htmlUnescape(resposta.getBody()))
            .contains("Aprovação não realizada", "Este operador foi recusado.")
            .doesNotContain("Porteira liberada");
    }

    @Test
    void cadastroInexistenteContinuaComAMensagemPropria() {
        when(tokenService.validarToken(PERFIL, "token")).thenReturn(true);
        when(perfilEventoService.aprovar(PERFIL)).thenThrow(
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Perfil de equipe não encontrado."));

        var resposta = controller.aprovar(PERFIL, "token");

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(HtmlUtils.htmlUnescape(resposta.getBody())).contains("Cadastro não encontrado");
    }
}

package com.arena.rodeio.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;

import com.arena.rodeio.config.SecurityConfig;
import com.arena.rodeio.config.SupabaseJwtAuthenticationConverter;
import com.arena.rodeio.dto.SosAlertaResponse;
import com.arena.rodeio.model.CategoriaSos;
import com.arena.rodeio.model.StatusSos;
import com.arena.rodeio.service.SosAlertaService;

/** Só a gerência pode acionar o SOS por um caixa que não é o seu. */
@WebMvcTest(controllers = SosAlertaController.class, properties = {
    "supabase.url=https://exemplo.supabase.co",
    "app.cors.allowed-origins=http://localhost:5173"
})
@Import(SecurityConfig.class)
class SosAlertaControllerTest {

    @Autowired private MockMvc mvc;
    @MockBean private SosAlertaService service;
    @MockBean private SupabaseJwtAuthenticationConverter conversor;
    @MockBean private JwtDecoder jwtDecoder;

    @ParameterizedTest
    @CsvSource({"ROLE_OPERADOR,false", "ROLE_MASTER_ADMIN,true"})
    void informaAoServicoSeQuemAcionaEDaGerencia(String role, boolean daGerencia) throws Exception {
        var usuario = UUID.randomUUID();
        var caixa = UUID.randomUUID();
        when(service.registrar(any(), eq(daGerencia), any())).thenReturn(new SosAlertaResponse(
            UUID.randomUUID(), caixa, usuario, "Peão", CategoriaSos.TROCO, BigDecimal.TEN,
            StatusSos.ABERTO, Instant.now(), null, null));

        mvc.perform(post("/api/sos")
                .with(jwt().jwt(token -> token.subject(usuario.toString()))
                    .authorities(new SimpleGrantedAuthority(role)))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"caixaId": "%s", "operadorNome": "Peão", "categoria": "TROCO"}
                    """.formatted(caixa)))
            .andExpect(status().isCreated());

        verify(service).registrar(eq(usuario), eq(daGerencia), any());
    }
}

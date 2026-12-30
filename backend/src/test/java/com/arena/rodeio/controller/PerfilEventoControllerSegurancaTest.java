package com.arena.rodeio.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;

import com.arena.rodeio.config.SecurityConfig;
import com.arena.rodeio.config.SupabaseJwtAuthenticationConverter;
import com.arena.rodeio.service.PerfilEventoService;

/** Aprovar e recusar operador é exclusivo da gerência (regra inegociável nº 5). */
@WebMvcTest(controllers = PerfilEventoController.class, properties = {
    "supabase.url=https://exemplo.supabase.co",
    "app.cors.allowed-origins=http://localhost:5173"
})
@Import(SecurityConfig.class)
class PerfilEventoControllerSegurancaTest {

    private static final UUID EVENTO = UUID.randomUUID();
    private static final UUID PERFIL = UUID.randomUUID();

    @Autowired private MockMvc mvc;
    @MockBean private PerfilEventoService service;
    @MockBean private SupabaseJwtAuthenticationConverter conversor;
    @MockBean private JwtDecoder jwtDecoder;

    private static String rota(String acao) {
        return "/api/eventos/%s/equipe/%s/%s".formatted(EVENTO, PERFIL, acao);
    }

    @ParameterizedTest
    @ValueSource(strings = {"aprovar", "recusar"})
    void semTokenRecebe401(String acao) throws Exception {
        mvc.perform(put(rota(acao))).andExpect(status().isUnauthorized());
        verifyNoInteractions(service);
    }

    @ParameterizedTest
    @ValueSource(strings = {"aprovar", "recusar"})
    void operadorRecebe403(String acao) throws Exception {
        mvc.perform(put(rota(acao)).with(jwt().authorities(new SimpleGrantedAuthority("ROLE_OPERADOR"))))
            .andExpect(status().isForbidden());
        verifyNoInteractions(service);
    }

    @Test
    void gerenciaAprova() throws Exception {
        mvc.perform(put(rota("aprovar"))
                .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_MASTER_ADMIN"))))
            .andExpect(status().isOk());
        verify(service).aprovar(EVENTO, PERFIL);
    }

    @Test
    void gerenciaRecusa() throws Exception {
        mvc.perform(put(rota("recusar"))
                .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_MASTER_ADMIN"))))
            .andExpect(status().isOk());
        verify(service).recusar(EVENTO, PERFIL);
    }
}

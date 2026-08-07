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

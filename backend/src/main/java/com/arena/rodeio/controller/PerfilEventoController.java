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
        return service.atualizar(eventoId, id, request);
    }

    @PutMapping("/{id}/aprovar")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilEventoResponse aprovar(@PathVariable UUID eventoId, @PathVariable UUID id) {
        return service.aprovar(eventoId, id);
    }

    @PutMapping("/{id}/recusar")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilEventoResponse recusar(@PathVariable UUID eventoId, @PathVariable UUID id) {
        return service.recusar(eventoId, id);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public PerfilEventoResponse desativar(@PathVariable UUID eventoId, @PathVariable UUID id) {
        return service.desativar(eventoId, id);
    }
}

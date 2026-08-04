package com.arena.rodeio.controller;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arena.rodeio.dto.EquipeResumoResponse;
import com.arena.rodeio.service.PerfilEventoService;

/**
 * Visão agregada da equipe através de todos os eventos — exclusiva das
 * telas que ainda são globais nesta fatia (Abrir Caixa, Centro de
 * Operações, Histórico de Turnos, Scorecard). Não substitui
 * PerfilEventoController: aquele é por evento, este é o resumo entre
 * eventos usado enquanto essas telas não ganham seletor de evento próprio.
 */
@RestController
@RequestMapping("/api/equipe")
public class EquipeResumoController {

    private final PerfilEventoService service;

    public EquipeResumoController(PerfilEventoService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasRole('MASTER_ADMIN')")
    public List<EquipeResumoResponse> listar() {
        return service.listarResumoGlobal();
    }
}

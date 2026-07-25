package com.arena.rodeio.dto;

import java.util.UUID;

import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.StatusAprovacao;

/**
 * Visão agregada de um funcionário através de TODOS os eventos — usada só
 * pelas telas que ainda são globais nesta fatia (Abrir Caixa, Centro de
 * Operações, Histórico de Turnos, Scorecard). areaTrabalho/statusAprovacao
 * não têm mais um valor único por funcionário (moraram em PerfilEvento);
 * aqui viram: statusAprovacao agregado (APROVADO se aprovado em qualquer
 * evento) e areaTrabalho do PerfilEvento mais recentemente atualizado.
 */
public record EquipeResumoResponse(
    UUID funcionarioId,
    String nomeCompleto,
    String email,
    String fotoUrl,
    PerfilAcesso perfilAcesso,
    boolean ativo,
    String areaTrabalho,
    StatusAprovacao statusAprovacao
) {}

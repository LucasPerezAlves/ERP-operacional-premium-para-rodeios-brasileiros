package com.arena.rodeio.dto;

import java.time.Instant;
import java.util.UUID;

import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.PerfilFuncionario;

public record PerfilFuncionarioResponse(
    UUID id,
    String nomeCompleto,
    String email,
    PerfilAcesso perfilAcesso,
    String fotoUrl,
    boolean ativo,
    Instant criadoEm,
    Instant atualizadoEm
) {

    public static PerfilFuncionarioResponse from(PerfilFuncionario perfil) {
        return new PerfilFuncionarioResponse(
            perfil.getId(),
            perfil.getNomeCompleto(),
            perfil.getEmail(),
            perfil.getPerfilAcesso(),
            perfil.getFotoUrl(),
            perfil.isAtivo(),
            perfil.getCriadoEm(),
            perfil.getAtualizadoEm());
    }
}

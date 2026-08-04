package com.arena.rodeio.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import com.arena.rodeio.model.CargoFuncionario;
import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.model.StatusAprovacao;

public record PerfilEventoResponse(
    UUID id,
    UUID eventoId,
    UUID funcionarioId,
    String nomeCompleto,
    String email,
    String fotoUrl,
    PerfilAcesso perfilAcesso,
    CargoFuncionario cargo,
    String areaTrabalho,
    StatusAprovacao statusAprovacao,
    BigDecimal limiteAtencao,
    BigDecimal limiteCritico,
    boolean ativo,
    Instant criadoEm,
    Instant atualizadoEm
) {

    public static PerfilEventoResponse from(PerfilEvento perfilEvento, PerfilFuncionario identidade) {
        return new PerfilEventoResponse(
            perfilEvento.getId(),
            perfilEvento.getEventoId(),
            perfilEvento.getFuncionarioId(),
            identidade.getNomeCompleto(),
            identidade.getEmail(),
            identidade.getFotoUrl(),
            identidade.getPerfilAcesso(),
            perfilEvento.getCargo(),
            perfilEvento.getAreaTrabalho(),
            perfilEvento.getStatusAprovacao(),
            perfilEvento.getLimiteAtencao(),
            perfilEvento.getLimiteCritico(),
            perfilEvento.isAtivo(),
            perfilEvento.getCriadoEm(),
            perfilEvento.getAtualizadoEm());
    }
}

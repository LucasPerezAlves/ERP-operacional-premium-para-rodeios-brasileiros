package com.arena.rodeio.dto;

import java.math.BigDecimal;
import java.util.UUID;

import com.arena.rodeio.model.CategoriaSos;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record SosAlertaRequest(

    @NotNull(message = "Informe o caixa que está acionando a gerência.")
    UUID caixaId,

    @NotBlank(message = "Informe o nome do operador.")
    @Size(max = 200, message = "Nome muito longo (máximo 200 caracteres).")
    String operadorNome,

    @NotNull(message = "Informe a categoria do SOS.")
    CategoriaSos categoria,

    /** Ignorado: o servidor calcula o saldo. Mantido para não quebrar o front atual. */
    BigDecimal saldoEmEspecie
) {}

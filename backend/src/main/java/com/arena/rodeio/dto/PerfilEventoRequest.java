package com.arena.rodeio.dto;

import java.math.BigDecimal;

import com.arena.rodeio.model.CargoFuncionario;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

/** Atualização completa (PUT substitui o registro inteiro, mesmo padrão de Evento/PerfilFuncionario). */
public record PerfilEventoRequest(

    @NotNull(message = "Informe o cargo.")
    CargoFuncionario cargo,

    String areaTrabalho,

    @NotNull(message = "Informe o limite de atenção.")
    @DecimalMin(value = "0.00", message = "O limite de atenção não pode ser negativo.")
    @Digits(integer = 10, fraction = 2, message = "Use no máximo 2 casas decimais.")
    BigDecimal limiteAtencao,

    @NotNull(message = "Informe o limite crítico.")
    @DecimalMin(value = "0.00", message = "O limite crítico não pode ser negativo.")
    @Digits(integer = 10, fraction = 2, message = "Use no máximo 2 casas decimais.")
    BigDecimal limiteCritico
) {}

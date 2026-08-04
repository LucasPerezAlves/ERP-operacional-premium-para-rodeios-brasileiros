package com.arena.rodeio.dto;

import jakarta.validation.constraints.NotBlank;

/**
 * Payload de atualização da identidade global (o perfil é CRIADO pela
 * trigger do banco; e-mail pertence ao Supabase Auth, não editável por
 * aqui). Cargo/área/limites/aprovação migraram para PerfilEvento
 * (Contextos Hierárquicos, fatia 1).
 */
public record PerfilFuncionarioRequest(

    @NotBlank(message = "Informe o nome completo do funcionário.")
    String nomeCompleto
) {}

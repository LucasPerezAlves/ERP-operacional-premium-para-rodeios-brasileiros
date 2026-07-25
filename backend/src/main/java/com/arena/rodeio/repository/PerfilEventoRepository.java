package com.arena.rodeio.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.StatusAprovacao;

public interface PerfilEventoRepository extends JpaRepository<PerfilEvento, UUID> {

    List<PerfilEvento> findByEventoId(UUID eventoId);

    Optional<PerfilEvento> findByEventoIdAndFuncionarioId(UUID eventoId, UUID funcionarioId);

    /**
     * Usado por SupabaseJwtAuthenticationConverter: sem nenhuma tela de
     * seleção de evento ainda, "aprovado em pelo menos um evento" é o
     * equivalente mais próximo do antigo gate global de RBAC (regra
     * inegociável nº 6) — mesma lógica de agregação usada no gate do
     * front-end (lib/auth.tsx).
     */
    boolean existsByFuncionarioIdAndStatusAprovacao(UUID funcionarioId, StatusAprovacao statusAprovacao);
}

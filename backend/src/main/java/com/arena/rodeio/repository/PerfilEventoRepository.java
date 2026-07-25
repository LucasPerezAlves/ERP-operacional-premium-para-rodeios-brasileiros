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

    /** Usado por atualizar/desativar: garante que o id pertence AO evento da URL. */
    Optional<PerfilEvento> findByIdAndEventoId(UUID id, UUID eventoId);

    /**
     * Usado por SupabaseJwtAuthenticationConverter: sem nenhuma tela de
     * seleção de evento ainda, "aprovado em pelo menos um evento" é o
     * equivalente mais próximo do antigo gate global de RBAC (regra
     * inegociável nº 6) — mesma lógica de agregação usada no gate do
     * front-end (lib/auth.tsx). AndAtivoTrue: um perfil desativado
     * (removido daquele evento) nunca deve continuar concedendo role,
     * mesmo que o status_aprovacao ainda esteja como APROVADO.
     */
    boolean existsByFuncionarioIdAndStatusAprovacaoAndAtivoTrue(UUID funcionarioId, StatusAprovacao statusAprovacao);
}

package com.arena.rodeio.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import com.arena.rodeio.model.PerfilEvento;

public interface PerfilEventoRepository extends JpaRepository<PerfilEvento, UUID> {

    List<PerfilEvento> findByEventoId(UUID eventoId);

    Optional<PerfilEvento> findByEventoIdAndFuncionarioId(UUID eventoId, UUID funcionarioId);
}

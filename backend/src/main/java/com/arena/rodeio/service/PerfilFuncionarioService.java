package com.arena.rodeio.service;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.PerfilFuncionarioRequest;
import com.arena.rodeio.dto.PerfilFuncionarioResponse;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;

@Service
public class PerfilFuncionarioService {

    private final PerfilFuncionarioRepository repository;

    public PerfilFuncionarioService(PerfilFuncionarioRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<PerfilFuncionarioResponse> listar() {
        return repository.findAll().stream()
            .map(PerfilFuncionarioResponse::from)
            .toList();
    }

    /** O id do perfil É o id do usuário no Supabase (claim "sub" do JWT). */
    @Transactional(readOnly = true)
    public PerfilFuncionarioResponse buscarPorId(UUID id) {
        return PerfilFuncionarioResponse.from(buscarEntidade(id));
    }

    @Transactional
    public PerfilFuncionarioResponse atualizar(UUID id, PerfilFuncionarioRequest request) {
        var perfil = buscarEntidade(id);
        perfil.setNomeCompleto(request.nomeCompleto().trim());
        return PerfilFuncionarioResponse.from(perfil);
    }

    /** Desativação lógica (kill-switch global): histórico financeiro nunca é apagado. */
    @Transactional
    public PerfilFuncionarioResponse desativar(UUID id) {
        var perfil = buscarEntidade(id);
        perfil.setAtivo(false);
        return PerfilFuncionarioResponse.from(perfil);
    }

    private PerfilFuncionario buscarEntidade(UUID id) {
        return repository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Funcionário não encontrado."));
    }
}

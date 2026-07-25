package com.arena.rodeio.service;

import java.math.RoundingMode;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.AdicionarEquipeRequest;
import com.arena.rodeio.dto.EquipeResumoResponse;
import com.arena.rodeio.dto.PerfilEventoRequest;
import com.arena.rodeio.dto.PerfilEventoResponse;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.model.StatusAprovacao;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;

@Service
public class PerfilEventoService {

    private final PerfilEventoRepository repository;
    private final PerfilFuncionarioRepository perfilFuncionarioRepository;
    private final EventoRepository eventoRepository;

    public PerfilEventoService(PerfilEventoRepository repository,
                               PerfilFuncionarioRepository perfilFuncionarioRepository,
                               EventoRepository eventoRepository) {
        this.repository = repository;
        this.perfilFuncionarioRepository = perfilFuncionarioRepository;
        this.eventoRepository = eventoRepository;
    }

    /**
     * Admin adiciona uma identidade JÁ CADASTRADA à equipe de um evento —
     * nasce PENDENTE (regra inegociável nº 5, por evento). O Database
     * Webhook do Supabase dispara o e-mail "Aprovar Peão" no INSERT.
     */
    @Transactional
    public PerfilEventoResponse adicionarAEquipe(UUID eventoId, AdicionarEquipeRequest request) {
        if (!eventoRepository.existsById(eventoId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Evento não encontrado.");
        }

        var funcionario = perfilFuncionarioRepository.findByEmailIgnoreCase(request.email().trim())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Nenhum cadastro encontrado com este e-mail. A pessoa precisa se cadastrar primeiro."));

        if (repository.findByEventoIdAndFuncionarioId(eventoId, funcionario.getId()).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Este funcionário já faz parte da equipe deste evento.");
        }

        var perfilEvento = new PerfilEvento(
            eventoId,
            funcionario.getId(),
            request.cargo(),
            request.areaTrabalho() == null ? null : request.areaTrabalho().trim(),
            request.limiteAtencao().setScale(2, RoundingMode.HALF_EVEN),
            request.limiteCritico().setScale(2, RoundingMode.HALF_EVEN));

        repository.save(perfilEvento);
        return PerfilEventoResponse.from(perfilEvento, funcionario);
    }

    @Transactional(readOnly = true)
    public List<PerfilEventoResponse> listarPorEvento(UUID eventoId) {
        var perfis = repository.findByEventoId(eventoId);
        var identidades = perfilFuncionarioRepository.findAllById(
            perfis.stream().map(PerfilEvento::getFuncionarioId).toList());
        var identidadePorId = identidades.stream()
            .collect(Collectors.toMap(PerfilFuncionario::getId, Function.identity()));

        return perfis.stream()
            .map(perfil -> PerfilEventoResponse.from(perfil, identidadePorId.get(perfil.getFuncionarioId())))
            .toList();
    }

    /**
     * Visão agregada através de TODOS os eventos — usada pelas telas ainda
     * globais nesta fatia (Abrir Caixa, Centro de Operações, Histórico de
     * Turnos, Scorecard), que precisam de "aprovado em algum evento" e uma
     * área representativa sem ter nenhum seletor de evento próprio ainda.
     */
    @Transactional(readOnly = true)
    public List<EquipeResumoResponse> listarResumoGlobal() {
        var perfisPorFuncionario = repository.findAll().stream()
            .collect(Collectors.groupingBy(PerfilEvento::getFuncionarioId));

        return perfilFuncionarioRepository.findAll().stream()
            .map(identidade -> {
                var perfis = perfisPorFuncionario.getOrDefault(identidade.getId(), List.of());
                var areaRepresentativa = perfis.stream()
                    .max(Comparator.comparing(PerfilEvento::getAtualizadoEm))
                    .map(PerfilEvento::getAreaTrabalho)
                    .orElse(null);

                return new EquipeResumoResponse(
                    identidade.getId(),
                    identidade.getNomeCompleto(),
                    identidade.getEmail(),
                    identidade.getFotoUrl(),
                    identidade.getPerfilAcesso(),
                    identidade.isAtivo(),
                    areaRepresentativa,
                    agregarStatusAprovacao(perfis));
            })
            .toList();
    }

    private StatusAprovacao agregarStatusAprovacao(List<PerfilEvento> perfis) {
        if (perfis.stream().anyMatch(p -> p.getStatusAprovacao() == StatusAprovacao.APROVADO)) {
            return StatusAprovacao.APROVADO;
        }
        if (perfis.stream().anyMatch(p -> p.getStatusAprovacao() == StatusAprovacao.PENDENTE)) {
            return StatusAprovacao.PENDENTE;
        }
        return perfis.isEmpty() ? StatusAprovacao.PENDENTE : StatusAprovacao.REJEITADO;
    }

    @Transactional
    public PerfilEventoResponse atualizar(UUID id, PerfilEventoRequest request) {
        var perfilEvento = buscarEntidade(id);
        perfilEvento.setCargo(request.cargo());
        perfilEvento.setAreaTrabalho(request.areaTrabalho() == null ? null : request.areaTrabalho().trim());
        perfilEvento.setLimiteAtencao(request.limiteAtencao().setScale(2, RoundingMode.HALF_EVEN));
        perfilEvento.setLimiteCritico(request.limiteCritico().setScale(2, RoundingMode.HALF_EVEN));

        return PerfilEventoResponse.from(perfilEvento, buscarIdentidade(perfilEvento.getFuncionarioId()));
    }

    /** Aprovação de Gerência: chamada pelo link "Aprovar Peão" do e-mail. Idempotente. */
    @Transactional
    public PerfilEventoResponse aprovar(UUID id) {
        var perfilEvento = buscarEntidade(id);
        perfilEvento.aprovar();
        return PerfilEventoResponse.from(perfilEvento, buscarIdentidade(perfilEvento.getFuncionarioId()));
    }

    /** Remove logicamente a pessoa da equipe DESTE evento — outros eventos não são afetados. */
    @Transactional
    public PerfilEventoResponse desativar(UUID id) {
        var perfilEvento = buscarEntidade(id);
        perfilEvento.desativar();
        return PerfilEventoResponse.from(perfilEvento, buscarIdentidade(perfilEvento.getFuncionarioId()));
    }

    private PerfilEvento buscarEntidade(UUID id) {
        return repository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Perfil de equipe não encontrado."));
    }

    private PerfilFuncionario buscarIdentidade(UUID funcionarioId) {
        return perfilFuncionarioRepository.findById(funcionarioId)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Funcionário não encontrado."));
    }
}

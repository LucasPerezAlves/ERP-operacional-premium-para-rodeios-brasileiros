package com.arena.rodeio.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import com.arena.rodeio.dto.AdicionarEquipeRequest;
import com.arena.rodeio.model.CargoFuncionario;
import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.PerfilEvento;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.model.StatusAprovacao;
import com.arena.rodeio.repository.EventoRepository;
import com.arena.rodeio.repository.PerfilEventoRepository;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;

@ExtendWith(MockitoExtension.class)
class PerfilEventoServiceTest {

    @Mock private PerfilEventoRepository repository;
    @Mock private PerfilFuncionarioRepository perfilFuncionarioRepository;
    @Mock private EventoRepository eventoRepository;

    private PerfilEventoService service;

    @BeforeEach
    void setUp() {
        service = new PerfilEventoService(repository, perfilFuncionarioRepository, eventoRepository);
    }

    private AdicionarEquipeRequest requestValido() {
        return new AdicionarEquipeRequest(
            "peao@arena.com", CargoFuncionario.CAIXA, "Bar de Fora",
            new BigDecimal("5000.00"), new BigDecimal("10000.00"));
    }

    private PerfilFuncionario identidade(UUID id) {
        return criarIdentidadeViaReflexao(id);
    }

    // PerfilFuncionario só tem construtor protegido (linha criada pela trigger
    // do banco) — em teste, populamos via reflexão, mesmo padrão que outros
    // testes do projeto usam para entidades sem construtor público de teste.
    private PerfilFuncionario criarIdentidadeViaReflexao(UUID id) {
        try {
            var construtor = PerfilFuncionario.class.getDeclaredConstructor();
            construtor.setAccessible(true);
            var instancia = construtor.newInstance();

            setCampo(instancia, "id", id);
            setCampo(instancia, "nomeCompleto", "Peão de Teste");
            setCampo(instancia, "email", "peao@arena.com");
            setCampo(instancia, "perfilAcesso", PerfilAcesso.OPERADOR);
            return instancia;
        } catch (ReflectiveOperationException excecao) {
            throw new IllegalStateException(excecao);
        }
    }

    private void setCampo(Object alvo, String nome, Object valor) throws ReflectiveOperationException {
        var campo = PerfilFuncionario.class.getDeclaredField(nome);
        campo.setAccessible(true);
        campo.set(alvo, valor);
    }

    @Test
    void adicionarAEquipe_criaPendentePorPadrao() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.of(identidade(funcionarioId)));
        when(repository.findByEventoIdAndFuncionarioId(eventoId, funcionarioId))
            .thenReturn(Optional.empty());
        when(repository.save(any())).thenAnswer(invocacao -> invocacao.getArgument(0));

        var resposta = service.adicionarAEquipe(eventoId, requestValido());

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.PENDENTE);
        assertThat(resposta.nomeCompleto()).isEqualTo("Peão de Teste");
    }

    @Test
    void adicionarAEquipe_rejeitaEventoInexistente() {
        var eventoId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(false);

        assertThatThrownBy(() -> service.adicionarAEquipe(eventoId, requestValido()))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Evento não encontrado");
    }

    @Test
    void adicionarAEquipe_rejeitaEmailSemCadastro() {
        var eventoId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.adicionarAEquipe(eventoId, requestValido()))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Nenhum cadastro encontrado");
    }

    @Test
    void adicionarAEquipe_rejeitaDuplicataNoMesmoEvento() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.of(identidade(funcionarioId)));
        when(repository.findByEventoIdAndFuncionarioId(eventoId, funcionarioId))
            .thenReturn(Optional.of(new PerfilEvento(eventoId, funcionarioId, CargoFuncionario.CAIXA,
                "Bar de Fora", new BigDecimal("5000.00"), new BigDecimal("10000.00"))));

        assertThatThrownBy(() -> service.adicionarAEquipe(eventoId, requestValido()))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("já faz parte da equipe");
    }

    @Test
    void aprovar_marcaStatusAprovado() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        var perfilEvento = new PerfilEvento(eventoId, funcionarioId, CargoFuncionario.CAIXA,
            "Bar de Fora", new BigDecimal("5000.00"), new BigDecimal("10000.00"));
        when(repository.findById(any())).thenReturn(Optional.of(perfilEvento));
        when(perfilFuncionarioRepository.findById(funcionarioId))
            .thenReturn(Optional.of(identidade(funcionarioId)));

        var resposta = service.aprovar(UUID.randomUUID());

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.APROVADO);
    }
}

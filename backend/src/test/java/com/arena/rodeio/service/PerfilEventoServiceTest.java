package com.arena.rodeio.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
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

    @Test
    void adicionarAEquipe_reativaPerfilRemovidoAntesEVoltaAPendente() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        var perfilRemovido = new PerfilEvento(eventoId, funcionarioId, CargoFuncionario.GARCOM,
            "Portaria", new BigDecimal("1000.00"), new BigDecimal("2000.00"));
        perfilRemovido.aprovar();
        perfilRemovido.desativar();

        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.of(identidade(funcionarioId)));
        when(repository.findByEventoIdAndFuncionarioId(eventoId, funcionarioId))
            .thenReturn(Optional.of(perfilRemovido));

        var resposta = service.adicionarAEquipe(eventoId, requestValido());

        assertThat(resposta.ativo()).isTrue();
        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.PENDENTE);
        assertThat(resposta.cargo()).isEqualTo(CargoFuncionario.CAIXA);
        assertThat(resposta.areaTrabalho()).isEqualTo("Bar de Fora");
    }

    @Test
    void listarResumoGlobal_ignoraPerfilInativoNaAgregacao() {
        var funcionarioId = UUID.randomUUID();
        var perfilInativoAprovado = new PerfilEvento(UUID.randomUUID(), funcionarioId,
            CargoFuncionario.CAIXA, "Bar de Fora", new BigDecimal("5000.00"), new BigDecimal("10000.00"));
        perfilInativoAprovado.aprovar();
        perfilInativoAprovado.desativar();

        when(repository.findAll()).thenReturn(List.of(perfilInativoAprovado));
        when(perfilFuncionarioRepository.findAll()).thenReturn(List.of(identidade(funcionarioId)));

        var resultado = service.listarResumoGlobal();

        assertThat(resultado).hasSize(1);
        // Removido daquele evento (ativo=false) não pode continuar contando
        // como aprovado, mesmo com status_aprovacao=APROVADO gravado.
        assertThat(resultado.get(0).statusAprovacao()).isEqualTo(StatusAprovacao.PENDENTE);
    }

    @Test
    void listarResumoGlobal_agregaAprovadoQuandoAprovadoEmAlgumEventoAtivo() {
        var funcionarioId = UUID.randomUUID();
        var pendenteEmOutroEvento = new PerfilEvento(UUID.randomUUID(), funcionarioId,
            CargoFuncionario.CAIXA, "Portaria", new BigDecimal("5000.00"), new BigDecimal("10000.00"));
        var aprovadoNesteEvento = new PerfilEvento(UUID.randomUUID(), funcionarioId,
            CargoFuncionario.CAIXA, "Bar de Fora", new BigDecimal("5000.00"), new BigDecimal("10000.00"));
        aprovadoNesteEvento.aprovar();

        when(repository.findAll()).thenReturn(List.of(pendenteEmOutroEvento, aprovadoNesteEvento));
        when(perfilFuncionarioRepository.findAll()).thenReturn(List.of(identidade(funcionarioId)));

        var resultado = service.listarResumoGlobal();

        assertThat(resultado).hasSize(1);
        assertThat(resultado.get(0).statusAprovacao()).isEqualTo(StatusAprovacao.APROVADO);
    }

    @Test
    void listarResumoGlobal_masterAdminSemPerfilEventoContaComoAprovado() {
        // Deadlock de bootstrap: num banco zerado o admin não tem (nem pode
        // ter) perfil_evento nenhum — quem cadastra e aprova peão é ele.
        // Perfis administrativos são autorizados pelo perfil_acesso global.
        var adminId = UUID.randomUUID();
        var admin = criarIdentidadeViaReflexao(adminId);
        try {
            setCampo(admin, "perfilAcesso", PerfilAcesso.MASTER_ADMIN);
        } catch (ReflectiveOperationException excecao) {
            throw new IllegalStateException(excecao);
        }

        when(repository.findAll()).thenReturn(List.of());
        when(perfilFuncionarioRepository.findAll()).thenReturn(List.of(admin));

        var resultado = service.listarResumoGlobal();

        assertThat(resultado).hasSize(1);
        assertThat(resultado.get(0).statusAprovacao()).isEqualTo(StatusAprovacao.APROVADO);
    }

    @Test
    void listarResumoGlobal_semNenhumPerfilEventoCaiEmPendente() {
        var funcionarioId = UUID.randomUUID();
        when(repository.findAll()).thenReturn(List.of());
        when(perfilFuncionarioRepository.findAll()).thenReturn(List.of(identidade(funcionarioId)));

        var resultado = service.listarResumoGlobal();

        assertThat(resultado).hasSize(1);
        assertThat(resultado.get(0).statusAprovacao()).isEqualTo(StatusAprovacao.PENDENTE);
        assertThat(resultado.get(0).areaTrabalho()).isNull();
    }

    @Test
    void atualizar_lanca404QuandoPerfilNaoPertenceAoEvento() {
        var eventoErrado = UUID.randomUUID();
        var perfilEventoId = UUID.randomUUID();
        when(repository.findByIdAndEventoId(perfilEventoId, eventoErrado)).thenReturn(Optional.empty());

        var request = new com.arena.rodeio.dto.PerfilEventoRequest(
            CargoFuncionario.CAIXA, "Bar de Fora", new BigDecimal("5000.00"), new BigDecimal("10000.00"));

        assertThatThrownBy(() -> service.atualizar(eventoErrado, perfilEventoId, request))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("não encontrado neste evento");
    }

    // --- Aprovar e recusar pela tela (escopado ao evento da URL) ---

    private PerfilEvento perfilPendente(UUID eventoId, UUID funcionarioId) {
        return new PerfilEvento(eventoId, funcionarioId, CargoFuncionario.GARCOM,
            "Portaria", new BigDecimal("1000.00"), new BigDecimal("2000.00"));
    }

    private void dadoOPerfil(UUID id, UUID eventoId, PerfilEvento perfil) {
        when(repository.findByIdAndEventoId(id, eventoId)).thenReturn(Optional.of(perfil));
    }

    private void dadaAIdentidade(UUID funcionarioId) {
        when(perfilFuncionarioRepository.findById(funcionarioId))
            .thenReturn(Optional.of(identidade(funcionarioId)));
    }

    private void espera(HttpStatus status, String mensagem, ThrowingCallable acao) {
        assertThatThrownBy(acao)
            .isInstanceOfSatisfying(ResponseStatusException.class, excecao -> {
                assertThat(excecao.getStatusCode()).isEqualTo(status);
                assertThat(excecao.getReason()).isEqualTo(mensagem);
            });
    }

    @Test
    void aprovarNoEvento_marcaAprovado() {
        var id = UUID.randomUUID();
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        dadoOPerfil(id, eventoId, perfilPendente(eventoId, funcionarioId));
        dadaAIdentidade(funcionarioId);

        var resposta = service.aprovar(eventoId, id);

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.APROVADO);
    }

    @Test
    void aprovarNoEvento_lanca404QuandoPerfilEDeOutroEvento() {
        var id = UUID.randomUUID();
        var outroEvento = UUID.randomUUID();
        when(repository.findByIdAndEventoId(id, outroEvento)).thenReturn(Optional.empty());

        espera(HttpStatus.NOT_FOUND, "Perfil de equipe não encontrado neste evento.",
            () -> service.aprovar(outroEvento, id));
    }

    @Test
    void aprovarNoEvento_lanca409QuandoPerfilFoiRemovido() {
        var id = UUID.randomUUID();
        var eventoId = UUID.randomUUID();
        var perfil = perfilPendente(eventoId, UUID.randomUUID());
        perfil.desativar();
        dadoOPerfil(id, eventoId, perfil);

        espera(HttpStatus.CONFLICT,
            "Esta pessoa não faz mais parte da equipe. Adicione de novo antes de aprovar.",
            () -> service.aprovar(eventoId, id));
        assertThat(perfil.getStatusAprovacao()).isEqualTo(StatusAprovacao.PENDENTE);
    }

    private static final String FOI_RECUSADO =
        "Este operador foi recusado. Adicione de novo à equipe antes de aprovar.";
    private static final String FOI_REMOVIDO =
        "Esta pessoa não faz mais parte da equipe. Adicione de novo antes de aprovar.";

    @Test
    void aprovarNoEvento_lanca409QuandoJaRecusado() {
        var id = UUID.randomUUID();
        var eventoId = UUID.randomUUID();
        var perfil = perfilPendente(eventoId, UUID.randomUUID());
        perfil.recusar();
        dadoOPerfil(id, eventoId, perfil);

        espera(HttpStatus.CONFLICT, FOI_RECUSADO, () -> service.aprovar(eventoId, id));
        assertThat(perfil.getStatusAprovacao()).isEqualTo(StatusAprovacao.REJEITADO);
    }

    @Test
    void aprovarPeloEmail_naoDesfazUmaRecusa() {
        var id = UUID.randomUUID();
        var perfil = perfilPendente(UUID.randomUUID(), UUID.randomUUID());
        perfil.recusar();
        when(repository.findById(id)).thenReturn(Optional.of(perfil));

        espera(HttpStatus.CONFLICT, FOI_RECUSADO, () -> service.aprovar(id));
        assertThat(perfil.getStatusAprovacao()).isEqualTo(StatusAprovacao.REJEITADO);
    }

    @Test
    void aprovarPeloEmail_recusaQuemFoiRemovido() {
        var id = UUID.randomUUID();
        var perfil = perfilPendente(UUID.randomUUID(), UUID.randomUUID());
        perfil.desativar();
        when(repository.findById(id)).thenReturn(Optional.of(perfil));

        espera(HttpStatus.CONFLICT, FOI_REMOVIDO, () -> service.aprovar(id));
    }

    @Test
    void recusar_marcaRejeitado() {
        var id = UUID.randomUUID();
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        dadoOPerfil(id, eventoId, perfilPendente(eventoId, funcionarioId));
        dadaAIdentidade(funcionarioId);

        var resposta = service.recusar(eventoId, id);

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.REJEITADO);
    }

    @Test
    void recusar_eIdempotente() {
        var id = UUID.randomUUID();
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        dadoOPerfil(id, eventoId, perfilPendente(eventoId, funcionarioId));
        dadaAIdentidade(funcionarioId);

        service.recusar(eventoId, id);
        var resposta = service.recusar(eventoId, id);

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.REJEITADO);
    }

    @Test
    void recusar_lanca409QuandoPerfilFoiRemovido() {
        var id = UUID.randomUUID();
        var eventoId = UUID.randomUUID();
        var perfil = perfilPendente(eventoId, UUID.randomUUID());
        perfil.desativar();
        dadoOPerfil(id, eventoId, perfil);

        espera(HttpStatus.CONFLICT, "Esta pessoa não faz mais parte da equipe.",
            () -> service.recusar(eventoId, id));
    }

    @Test
    void recusar_lanca409QuandoJaAprovado() {
        var id = UUID.randomUUID();
        var eventoId = UUID.randomUUID();
        var perfil = perfilPendente(eventoId, UUID.randomUUID());
        perfil.aprovar();
        dadoOPerfil(id, eventoId, perfil);

        espera(HttpStatus.CONFLICT, "Este operador já foi aprovado. Atualize a página.",
            () -> service.recusar(eventoId, id));
        assertThat(perfil.getStatusAprovacao()).isEqualTo(StatusAprovacao.APROVADO);
    }

    @Test
    void adicionarAEquipe_readicionaQuemFoiRecusado() {
        var eventoId = UUID.randomUUID();
        var funcionarioId = UUID.randomUUID();
        var perfilRecusado = perfilPendente(eventoId, funcionarioId);
        perfilRecusado.recusar();
        when(eventoRepository.existsById(eventoId)).thenReturn(true);
        when(perfilFuncionarioRepository.findByEmailIgnoreCase("peao@arena.com"))
            .thenReturn(Optional.of(identidade(funcionarioId)));
        when(repository.findByEventoIdAndFuncionarioId(eventoId, funcionarioId))
            .thenReturn(Optional.of(perfilRecusado));

        var resposta = service.adicionarAEquipe(eventoId, requestValido());

        assertThat(resposta.statusAprovacao()).isEqualTo(StatusAprovacao.PENDENTE);
        assertThat(resposta.ativo()).isTrue();
        assertThat(resposta.cargo()).isEqualTo(CargoFuncionario.CAIXA);
        assertThat(resposta.limiteAtencao()).isEqualByComparingTo("5000.00");
        assertThat(resposta.limiteCritico()).isEqualByComparingTo("10000.00");
    }
}

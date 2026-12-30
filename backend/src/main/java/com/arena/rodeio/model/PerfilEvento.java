package com.arena.rodeio.model;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/**
 * Perfil operacional de um funcionário DENTRO de um evento específico —
 * cargo, área de trabalho, aprovação da gerência e limiares de numerário
 * não são mais compartilhados entre eventos (Contextos Hierárquicos,
 * fatia 1). A identidade global (nome/e-mail/foto/perfil_acesso) continua
 * em PerfilFuncionario.
 */
@Entity
@Table(name = "perfis_evento")
public class PerfilEvento {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "evento_id", nullable = false)
    private UUID eventoId;

    @Column(name = "funcionario_id", nullable = false)
    private UUID funcionarioId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CargoFuncionario cargo;

    @Column(name = "area_trabalho", length = 60)
    private String areaTrabalho;

    @Enumerated(EnumType.STRING)
    @Column(name = "status_aprovacao", nullable = false, length = 10)
    private StatusAprovacao statusAprovacao = StatusAprovacao.PENDENTE;

    @Column(name = "limite_atencao", nullable = false, precision = 12, scale = 2)
    private BigDecimal limiteAtencao;

    @Column(name = "limite_critico", nullable = false, precision = 12, scale = 2)
    private BigDecimal limiteCritico;

    @Column(nullable = false)
    private boolean ativo = true;

    @Column(name = "criado_em", nullable = false, updatable = false)
    private Instant criadoEm;

    @Column(name = "atualizado_em", nullable = false)
    private Instant atualizadoEm;

    protected PerfilEvento() {
        // exigido pelo JPA
    }

    public PerfilEvento(UUID eventoId, UUID funcionarioId, CargoFuncionario cargo,
                        String areaTrabalho, BigDecimal limiteAtencao, BigDecimal limiteCritico) {
        this.eventoId = eventoId;
        this.funcionarioId = funcionarioId;
        this.cargo = cargo;
        this.areaTrabalho = areaTrabalho;
        this.limiteAtencao = limiteAtencao;
        this.limiteCritico = limiteCritico;
    }

    @PrePersist
    void aoCriar() {
        var agora = Instant.now();
        this.criadoEm = agora;
        this.atualizadoEm = agora;
    }

    @PreUpdate
    void aoAtualizar() {
        this.atualizadoEm = Instant.now();
    }

    public void aprovar() {
        this.statusAprovacao = StatusAprovacao.APROVADO;
    }

    public void recusar() {
        this.statusAprovacao = StatusAprovacao.REJEITADO;
    }

    public void desativar() {
        this.ativo = false;
    }

    /**
     * Readicionar alguém removido antes deste mesmo evento: reativa e
     * exige nova aprovação (regra inegociável nº 5) em vez de manter
     * cargo/área/limites antigos silenciosamente.
     */
    public void reativar(CargoFuncionario cargo, String areaTrabalho,
                         BigDecimal limiteAtencao, BigDecimal limiteCritico) {
        this.ativo = true;
        this.statusAprovacao = StatusAprovacao.PENDENTE;
        this.cargo = cargo;
        this.areaTrabalho = areaTrabalho;
        this.limiteAtencao = limiteAtencao;
        this.limiteCritico = limiteCritico;
    }

    // --- getters / setters ---

    public UUID getId() {
        return id;
    }

    public UUID getEventoId() {
        return eventoId;
    }

    public UUID getFuncionarioId() {
        return funcionarioId;
    }

    public CargoFuncionario getCargo() {
        return cargo;
    }

    public void setCargo(CargoFuncionario cargo) {
        this.cargo = cargo;
    }

    public String getAreaTrabalho() {
        return areaTrabalho;
    }

    public void setAreaTrabalho(String areaTrabalho) {
        this.areaTrabalho = areaTrabalho;
    }

    public StatusAprovacao getStatusAprovacao() {
        return statusAprovacao;
    }

    public BigDecimal getLimiteAtencao() {
        return limiteAtencao;
    }

    public void setLimiteAtencao(BigDecimal limiteAtencao) {
        this.limiteAtencao = limiteAtencao;
    }

    public BigDecimal getLimiteCritico() {
        return limiteCritico;
    }

    public void setLimiteCritico(BigDecimal limiteCritico) {
        this.limiteCritico = limiteCritico;
    }

    public boolean isAtivo() {
        return ativo;
    }

    public Instant getCriadoEm() {
        return criadoEm;
    }

    public Instant getAtualizadoEm() {
        return atualizadoEm;
    }
}

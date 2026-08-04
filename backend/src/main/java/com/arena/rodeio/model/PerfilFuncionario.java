package com.arena.rodeio.model;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/**
 * Identidade global do funcionário, 1:1 com auth.users do Supabase
 * (a PK é o próprio id do usuário no Supabase Auth). Cargo, área de
 * trabalho, aprovação e limites de numerário migraram para PerfilEvento
 * (Contextos Hierárquicos, fatia 1) — não são mais compartilhados entre
 * eventos.
 *
 * A LINHA É CRIADA PELA TRIGGER do banco (002_perfis_funcionarios.sql,
 * atualizada em 013_perfis_evento.sql) no momento do cadastro — o
 * back-end apenas lê e atualiza, nunca insere.
 */
@Entity
@Table(name = "perfis_funcionarios")
public class PerfilFuncionario {

    /** Mesmo id de auth.users (claim "sub" do JWT). */
    @Id
    private UUID id;

    @Column(name = "nome_completo", nullable = false)
    private String nomeCompleto;

    @Column(nullable = false)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(name = "perfil_acesso", nullable = false, length = 20)
    private PerfilAcesso perfilAcesso;

    /** URL pública da foto no bucket fotos-funcionarios (Supabase Storage). */
    @Column(name = "foto_url", length = 500)
    private String fotoUrl;

    /**
     * PIN de 4 dígitos para acesso rápido em terminais compartilhados
     * (regra de negócio nº 4). Armazenar apenas o hash em módulos futuros.
     */
    @Column(name = "pin_hash")
    private String pinHash;

    @Column(nullable = false)
    private boolean ativo = true;

    @Column(name = "criado_em", nullable = false, updatable = false)
    private Instant criadoEm;

    @Column(name = "atualizado_em", nullable = false)
    private Instant atualizadoEm;

    protected PerfilFuncionario() {
        // exigido pelo JPA
    }

    @PreUpdate
    void aoAtualizar() {
        this.atualizadoEm = Instant.now();
    }

    // --- getters / setters ---

    public UUID getId() {
        return id;
    }

    public String getNomeCompleto() {
        return nomeCompleto;
    }

    public void setNomeCompleto(String nomeCompleto) {
        this.nomeCompleto = nomeCompleto;
    }

    public String getEmail() {
        return email;
    }

    public PerfilAcesso getPerfilAcesso() {
        return perfilAcesso;
    }

    public void setPerfilAcesso(PerfilAcesso perfilAcesso) {
        this.perfilAcesso = perfilAcesso;
    }

    public String getFotoUrl() {
        return fotoUrl;
    }

    public void setFotoUrl(String fotoUrl) {
        this.fotoUrl = fotoUrl;
    }

    public String getPinHash() {
        return pinHash;
    }

    public void setPinHash(String pinHash) {
        this.pinHash = pinHash;
    }

    public boolean isAtivo() {
        return ativo;
    }

    public void setAtivo(boolean ativo) {
        this.ativo = ativo;
    }

    public Instant getCriadoEm() {
        return criadoEm;
    }

    public Instant getAtualizadoEm() {
        return atualizadoEm;
    }
}

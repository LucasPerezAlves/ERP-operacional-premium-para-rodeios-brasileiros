package com.arena.rodeio.config;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

import com.arena.rodeio.model.PerfilAcesso;
import com.arena.rodeio.model.PerfilFuncionario;
import com.arena.rodeio.model.StatusAprovacao;
import com.arena.rodeio.repository.PerfilEventoRepository;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;

/**
 * O JWT do Supabase autentica (prova quem é o usuário), mas não carrega a
 * role — MASTER_ADMIN/OPERADOR vive em perfis_funcionarios, no nosso banco.
 * Este conversor faz a ponte: para cada requisição, resolve o "sub" (UUID
 * do usuário) e consulta o perfil para montar as GrantedAuthority.
 *
 * Regra inegociável nº 5 (Aprovação de Gerência) é reforçada aqui, não só
 * no front-end: um perfil PENDENTE ou REJEITADO não recebe nenhuma role,
 * mesmo com um JWT assinado válido. Sem role, @PreAuthorize com hasRole/
 * hasAnyRole nega o acesso — só "authenticated()" continuaria passando,
 * por isso os endpoints usam hasAnyRole em vez de depender só disso.
 *
 * Contextos Hierárquicos, fatia 1: a aprovação saiu de PerfilFuncionario
 * e virou por evento (PerfilEvento). Sem nenhuma tela de seleção de
 * evento ainda, "aprovado em pelo menos um evento" é o equivalente mais
 * próximo do antigo gate global — mesma agregação usada no gate do
 * front-end (lib/auth.tsx). perfil_acesso (a ROLE em si) continua
 * inteiramente global, sem nenhuma mudança de desenho de RBAC.
 *
 * Exceção deliberada: perfis administrativos não passam por esse gate —
 * ver temAcessoLiberado(...) abaixo para o motivo (deadlock de bootstrap).
 *
 * Nota de produção: esta consulta roda em toda requisição autenticada. Se
 * o volume justificar, cachear o perfil por alguns segundos (ex.: Spring
 * Cache com TTL curto) reduz a carga no banco sem comprometer a segurança.
 */
@Component
public class SupabaseJwtAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {

    private static final Logger log = LoggerFactory.getLogger(SupabaseJwtAuthenticationConverter.class);

    private final PerfilFuncionarioRepository perfilFuncionarioRepository;
    private final PerfilEventoRepository perfilEventoRepository;

    public SupabaseJwtAuthenticationConverter(PerfilFuncionarioRepository perfilFuncionarioRepository,
                                              PerfilEventoRepository perfilEventoRepository) {
        this.perfilFuncionarioRepository = perfilFuncionarioRepository;
        this.perfilEventoRepository = perfilEventoRepository;
    }

    @Override
    public AbstractAuthenticationToken convert(Jwt jwt) {
        return new JwtAuthenticationToken(jwt, resolverAuthorities(jwt), jwt.getSubject());
    }

    private Collection<GrantedAuthority> resolverAuthorities(Jwt jwt) {
        UUID userId;
        try {
            userId = UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException exception) {
            log.warn("JWT com subject que não é um UUID válido: {}", jwt.getSubject());
            return List.of();
        }

        var identidade = perfilFuncionarioRepository.findById(userId).orElse(null);
        if (identidade == null) {
            log.debug("Sem role para o usuário {}: identidade ausente.", userId);
            return List.of();
        }

        // Kill-switch global da plataforma: conta desativada não recebe role
        // nenhuma, independente de aprovação em evento.
        if (!identidade.isAtivo()) {
            log.debug("Sem role para o usuário {}: identidade desativada.", userId);
            return List.of();
        }

        if (!temAcessoLiberado(identidade)) {
            return List.of();
        }

        return List.of(new SimpleGrantedAuthority("ROLE_" + identidade.getPerfilAcesso().name()));
    }

    /**
     * Perfis administrativos são autorizados pelo próprio `perfil_acesso`
     * global (Nível 1 — Empresa): quem cadastra e aprova peão É a gerência,
     * então exigir que ela se autoaprove num evento criaria um deadlock —
     * num banco zerado ninguém teria role para criar o primeiro evento nem
     * para aprovar o primeiro perfil. Um admin é autorizado por OUTRO admin
     * no momento do cadastro, não por evento.
     *
     * Só o OPERADOR passa pelo gate de aprovação por evento (regra
     * inegociável nº 5): ele não entra no Centro de Operações de um evento
     * sem estar APROVADO e ativo naquele evento.
     */
    private boolean temAcessoLiberado(PerfilFuncionario identidade) {
        if (identidade.getPerfilAcesso() == PerfilAcesso.MASTER_ADMIN) {
            return true;
        }

        var aprovado = perfilEventoRepository.existsByFuncionarioIdAndStatusAprovacaoAndAtivoTrue(
            identidade.getId(), StatusAprovacao.APROVADO);
        if (!aprovado) {
            log.debug("Sem role para o usuário {}: não aprovado em nenhum evento.", identidade.getId());
        }
        return aprovado;
    }
}

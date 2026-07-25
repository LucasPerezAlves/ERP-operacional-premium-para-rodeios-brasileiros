package com.arena.rodeio.controller;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arena.rodeio.dto.SupabaseWebhookPayload;
import com.arena.rodeio.repository.PerfilFuncionarioRepository;
import com.arena.rodeio.service.AprovacaoTokenService;
import com.arena.rodeio.service.EmailService;

/**
 * Recebe o Database Webhook do Supabase disparado a cada INSERT em
 * perfis_evento (ou seja, a cada vez que o Admin adiciona alguém à
 * equipe de um evento — Contextos Hierárquicos, fatia 1).
 *
 * Configuração no Supabase: Database > Webhooks > editar o webhook
 * existente
 *   - Table: perfis_evento (era perfis_funcionarios) | Events: INSERT
 *   - URL: {APP_PUBLIC_BASE_URL}/api/webhooks/novo-cadastro
 *   - HTTP Header: X-Webhook-Secret = {APP_WEBHOOK_SECRET}
 */
@RestController
@RequestMapping("/api/webhooks")
public class WebhookController {

    private static final Logger log = LoggerFactory.getLogger(WebhookController.class);

    private final EmailService emailService;
    private final AprovacaoTokenService tokenService;
    private final PerfilFuncionarioRepository perfilFuncionarioRepository;
    private final String webhookSecret;
    private final String publicBaseUrl;

    public WebhookController(EmailService emailService,
                             AprovacaoTokenService tokenService,
                             PerfilFuncionarioRepository perfilFuncionarioRepository,
                             @Value("${app.seguranca.webhook-secret}") String webhookSecret,
                             @Value("${app.public-base-url}") String publicBaseUrl) {
        this.emailService = emailService;
        this.tokenService = tokenService;
        this.perfilFuncionarioRepository = perfilFuncionarioRepository;
        this.webhookSecret = webhookSecret;
        this.publicBaseUrl = publicBaseUrl;
    }

    @PostMapping("/novo-cadastro")
    public ResponseEntity<Void> novoCadastro(
            @RequestHeader(value = "X-Webhook-Secret", required = false) String secretRecebido,
            @RequestBody SupabaseWebhookPayload payload) {

        if (!segredoValido(secretRecebido)) {
            log.warn("Webhook recusado: segredo ausente ou inválido.");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        if (!"INSERT".equalsIgnoreCase(payload.type())
                || !"perfis_evento".equals(payload.table())
                || payload.registro() == null) {
            // Evento que não interessa; responde 200 para o Supabase não reenviar
            return ResponseEntity.ok().build();
        }

        UUID perfilEventoId;
        UUID funcionarioId;
        try {
            perfilEventoId = UUID.fromString(String.valueOf(payload.registro().get("id")));
            funcionarioId = UUID.fromString(String.valueOf(payload.registro().get("funcionario_id")));
        } catch (IllegalArgumentException excecao) {
            // Payload sem os campos esperados: responde 200 para o Supabase
            // não reenviar indefinidamente (nunca fica preso em retry).
            log.warn("Webhook: payload de perfis_evento sem id/funcionario_id válidos.");
            return ResponseEntity.ok().build();
        }

        var funcionario = perfilFuncionarioRepository.findById(funcionarioId).orElse(null);
        if (funcionario == null) {
            log.warn("Webhook: funcionário {} não encontrado para o perfil de equipe {}",
                funcionarioId, perfilEventoId);
            return ResponseEntity.ok().build();
        }

        var linkAprovacao = "%s/api/auth/aprovar?perfilEventoId=%s&token=%s"
            .formatted(publicBaseUrl, perfilEventoId, tokenService.gerarToken(perfilEventoId));

        emailService.enviarPedidoAprovacao(funcionario.getNomeCompleto(), funcionario.getEmail(), linkAprovacao);
        log.info("Pedido de aprovação enviado à gerência para o perfil de equipe {}", perfilEventoId);

        return ResponseEntity.ok().build();
    }

    private boolean segredoValido(String recebido) {
        if (recebido == null) {
            return false;
        }
        return MessageDigest.isEqual(
            webhookSecret.getBytes(StandardCharsets.UTF_8),
            recebido.getBytes(StandardCharsets.UTF_8));
    }
}

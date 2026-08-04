package com.arena.rodeio.controller;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

/**
 * Converte erros de validação Bean Validation em um mapa campo → mensagem
 * (pt-BR), no formato que o front-end exibe junto de cada input.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleValidation(
            MethodArgumentNotValidException exception) {

        Map<String, String> campos = new LinkedHashMap<>();
        exception.getBindingResult().getFieldErrors().forEach(error ->
            campos.putIfAbsent(error.getField(), error.getDefaultMessage()));

        return ResponseEntity.badRequest().body(Map.of(
            "status", HttpStatus.BAD_REQUEST.value(),
            "mensagem", "Dados inválidos. Corrija os campos destacados.",
            "campos", campos));
    }

    /**
     * Expõe ao cliente o motivo das ResponseStatusException — que são
     * escritas à mão em pt-BR para o usuário final. Sem isto o front cai
     * numa mensagem genérica por status e a gerência não descobre, por
     * exemplo, em qual evento o operador já tem caixa aberto.
     *
     * Só o getReason() é exposto, nunca a mensagem de uma exceção não
     * tratada — por isso este handler em vez de server.error.include-message.
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleResponseStatus(ResponseStatusException exception) {
        var mensagem = exception.getReason() == null
            ? "Não foi possível concluir a operação."
            : exception.getReason();

        return ResponseEntity.status(exception.getStatusCode()).body(Map.of(
            "status", exception.getStatusCode().value(),
            "mensagem", mensagem));
    }
}

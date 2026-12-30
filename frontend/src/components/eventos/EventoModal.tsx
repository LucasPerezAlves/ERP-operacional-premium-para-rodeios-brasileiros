import { useEffect, useRef, useState } from "react";
import Modal from "../ui/Modal";
import Botao from "../ui/Botao";
import CampoImagem from "../ui/CampoImagem";
import type { DadosEvento } from "../../lib/api";
import { enviarImagemEvento, validarImagemEvento } from "../../lib/upload";
import type { Evento } from "../../hooks/useEventos";

const CAMPO_TEXTO =
  "w-full rounded-lg border border-leather-500/50 bg-wood-900 p-2.5 text-[14px] text-leather-200 outline-none transition-colors duration-200 placeholder:text-leather-400/60 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20";
const RUBRICA = "mb-1.5 block text-[13px] font-medium text-leather-200";

type CampoDeImagem = "destaque" | "banner";

/**
 * Cadastro/edição de Evento — formulário simples (Sprint 1: validar a
 * arquitetura do domínio, sem investimento de UX refinada ainda). Sem
 * campo de status: status só muda pelas ações da tela (Publicar,
 * Encerrar...). Slug é gerado pelo back-end, nunca editado aqui.
 */
export default function EventoModal({
  evento,
  salvando,
  onConfirmar,
  onCancelar,
}: {
  evento: Evento | null;
  salvando: boolean;
  onConfirmar: (dados: DadosEvento) => void;
  onCancelar: () => void;
}) {
  const [nome, setNome] = useState(evento?.nome ?? "");
  const [local, setLocal] = useState(evento?.local ?? "");
  const [cidade, setCidade] = useState(evento?.cidade ?? "");
  const [estado, setEstado] = useState(evento?.estado ?? "");
  const [endereco, setEndereco] = useState(evento?.endereco ?? "");
  const [dataInicio, setDataInicio] = useState(evento?.dataInicio ?? "");
  const [dataFim, setDataFim] = useState(evento?.dataFim ?? "");
  const [horarioAbertura, setHorarioAbertura] = useState(evento?.horarioAbertura?.slice(0, 5) ?? "");
  const [capacidade, setCapacidade] = useState(evento?.capacidade?.toString() ?? "");
  const [organizador, setOrganizador] = useState(evento?.organizador ?? "");
  const [descricaoCurta, setDescricaoCurta] = useState(evento?.descricaoCurta ?? "");
  const [descricaoCompleta, setDescricaoCompleta] = useState(evento?.descricaoCompleta ?? "");
  const [bannerUrl, setBannerUrl] = useState(evento?.bannerUrl ?? "");
  const [imagemDestaqueUrl, setImagemDestaqueUrl] = useState(evento?.imagemDestaqueUrl ?? "");
  const [observacoes, setObservacoes] = useState(evento?.observacoes ?? "");

  // Imagens escolhidas sobem só ao salvar: cancelar não deixa arquivo órfão.
  const [bannerArquivo, setBannerArquivo] = useState<File | null>(null);
  const [destaqueArquivo, setDestaqueArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Partial<Record<CampoDeImagem, string | null>>>({});
  const [enviandoImagem, setEnviandoImagem] = useState(false);
  const ocupado = salvando || enviandoImagem;

  // Fechar o modal durante o envio cancela o salvamento.
  const aberto = useRef(true);
  useEffect(() => {
    aberto.current = true;
    return () => {
      aberto.current = false;
    };
  }, []);

  function escolher(campo: CampoDeImagem, arquivo: File, definir: (arquivo: File) => void) {
    const erro = validarImagemEvento(arquivo);
    setErros((atual) => ({ ...atual, [campo]: erro }));
    if (!erro) definir(arquivo);
  }

  /** URL final do campo; undefined se o envio falhou (o erro já fica na tela). */
  async function resolverImagem(
    campo: CampoDeImagem,
    arquivo: File | null,
    urlAtual: string,
    aoEnviar: (url: string) => void,
  ): Promise<string | undefined> {
    if (!arquivo) return urlAtual;
    try {
      const url = await enviarImagemEvento(arquivo);
      aoEnviar(url);
      return url;
    } catch (excecao) {
      const mensagem = excecao instanceof Error ? excecao.message : "Falha ao enviar a imagem.";
      setErros((atual) => ({ ...atual, [campo]: mensagem }));
      return undefined;
    }
  }

  const podeConfirmar =
    nome.trim().length > 0 && dataInicio.length > 0 && dataFim.length > 0 && !ocupado;

  async function confirmar() {
    if (!podeConfirmar) return;

    setErros({});
    setEnviandoImagem(true);
    // Guarda a URL e solta o arquivo: tentar salvar de novo não reenvia a imagem.
    const [destaqueFinal, bannerFinal] = await Promise.all([
      resolverImagem("destaque", destaqueArquivo, imagemDestaqueUrl, (url) => {
        setImagemDestaqueUrl(url);
        setDestaqueArquivo(null);
      }),
      resolverImagem("banner", bannerArquivo, bannerUrl, (url) => {
        setBannerUrl(url);
        setBannerArquivo(null);
      }),
    ]);
    if (!aberto.current) return;
    setEnviandoImagem(false);
    if (destaqueFinal === undefined || bannerFinal === undefined) return;

    onConfirmar({
      nome: nome.trim(),
      descricaoCurta: descricaoCurta.trim() || null,
      descricaoCompleta: descricaoCompleta.trim() || null,
      bannerUrl: bannerFinal.trim() || null,
      imagemDestaqueUrl: destaqueFinal.trim() || null,
      cidade: cidade.trim() || null,
      estado: estado.trim() || null,
      endereco: endereco.trim() || null,
      local: local.trim() || null,
      dataInicio,
      dataFim,
      horarioAbertura: horarioAbertura || null,
      capacidade: capacidade ? Number(capacidade) : null,
      organizador: organizador.trim() || null,
      observacoes: observacoes.trim() || null,
    });
  }

  return (
    <Modal titulo={evento ? "Editar evento" : "Novo evento"} onFechar={onCancelar} larguraMax="max-w-2xl">
      <div className="mt-4 max-h-[65vh] space-y-4 overflow-y-auto pr-1">
        <div>
          <label className={RUBRICA} htmlFor="evento-nome">Nome</label>
          <input
            id="evento-nome"
            type="text"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Rodeio de Outono 2026"
            className={CAMPO_TEXTO}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={RUBRICA} htmlFor="evento-data-inicio">Data de início</label>
            <input
              id="evento-data-inicio"
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
          <div>
            <label className={RUBRICA} htmlFor="evento-data-fim">Data de término</label>
            <input
              id="evento-data-fim"
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={RUBRICA} htmlFor="evento-horario">Horário de abertura</label>
            <input
              id="evento-horario"
              type="time"
              value={horarioAbertura}
              onChange={(e) => setHorarioAbertura(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
          <div>
            <label className={RUBRICA} htmlFor="evento-capacidade">Capacidade</label>
            <input
              id="evento-capacidade"
              type="number"
              min={1}
              value={capacidade}
              onChange={(e) => setCapacidade(e.target.value)}
              placeholder="Opcional"
              className={CAMPO_TEXTO}
            />
          </div>
        </div>

        <div>
          <label className={RUBRICA} htmlFor="evento-local">Local</label>
          <input
            id="evento-local"
            type="text"
            value={local}
            onChange={(e) => setLocal(e.target.value)}
            placeholder="Ex.: Parque de Exposições"
            className={CAMPO_TEXTO}
          />
        </div>

        <div>
          <label className={RUBRICA} htmlFor="evento-endereco">Endereço</label>
          <input
            id="evento-endereco"
            type="text"
            value={endereco}
            onChange={(e) => setEndereco(e.target.value)}
            className={CAMPO_TEXTO}
          />
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <label className={RUBRICA} htmlFor="evento-cidade">Cidade</label>
            <input
              id="evento-cidade"
              type="text"
              value={cidade}
              onChange={(e) => setCidade(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
          <div>
            <label className={RUBRICA} htmlFor="evento-estado">UF</label>
            <input
              id="evento-estado"
              type="text"
              maxLength={2}
              value={estado}
              onChange={(e) => setEstado(e.target.value.toUpperCase())}
              placeholder="RS"
              className={`${CAMPO_TEXTO} uppercase`}
            />
          </div>
        </div>

        <div>
          <label className={RUBRICA} htmlFor="evento-organizador">Organizador</label>
          <input
            id="evento-organizador"
            type="text"
            value={organizador}
            onChange={(e) => setOrganizador(e.target.value)}
            placeholder="Ex.: Velho Promoções"
            className={CAMPO_TEXTO}
          />
        </div>

        <div>
          <label className={RUBRICA} htmlFor="evento-descricao-curta">Descrição curta</label>
          <textarea
            id="evento-descricao-curta"
            value={descricaoCurta}
            onChange={(e) => setDescricaoCurta(e.target.value)}
            maxLength={300}
            rows={2}
            placeholder="Usada no card da futura Landing Page"
            className={CAMPO_TEXTO}
          />
        </div>

        <div>
          <label className={RUBRICA} htmlFor="evento-descricao-completa">Descrição completa</label>
          <textarea
            id="evento-descricao-completa"
            value={descricaoCompleta}
            onChange={(e) => setDescricaoCompleta(e.target.value)}
            rows={4}
            className={CAMPO_TEXTO}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <CampoImagem
            id="evento-imagem-destaque"
            rotulo="Imagem de destaque"
            ajuda="Cartaz que aparece no site. JPG, PNG ou WebP, até 5 MB."
            arquivo={destaqueArquivo}
            urlAtual={imagemDestaqueUrl}
            erro={erros.destaque}
            desabilitado={ocupado}
            onEscolher={(arquivo) => escolher("destaque", arquivo, setDestaqueArquivo)}
            onRemover={() => {
              setDestaqueArquivo(null);
              setImagemDestaqueUrl("");
              setErros((atual) => ({ ...atual, destaque: null }));
            }}
          />
          <CampoImagem
            id="evento-banner"
            rotulo="Banner"
            ajuda="Usado no site só quando não há imagem de destaque."
            arquivo={bannerArquivo}
            urlAtual={bannerUrl}
            erro={erros.banner}
            desabilitado={ocupado}
            onEscolher={(arquivo) => escolher("banner", arquivo, setBannerArquivo)}
            onRemover={() => {
              setBannerArquivo(null);
              setBannerUrl("");
              setErros((atual) => ({ ...atual, banner: null }));
            }}
          />
        </div>

        <div>
          <label className={RUBRICA} htmlFor="evento-observacoes">Observações internas</label>
          <textarea
            id="evento-observacoes"
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            rows={2}
            placeholder="Nunca aparece na Landing Page"
            className={CAMPO_TEXTO}
          />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <Botao variante="couro" tamanho="lg" onClick={onCancelar}>
          Cancelar
        </Botao>
        <Botao
          variante="latao"
          tamanho="lg"
          disabled={!podeConfirmar}
          carregando={ocupado}
          rotuloCarregando={enviandoImagem ? "Enviando imagem..." : "Salvando..."}
          onClick={confirmar}
        >
          Salvar
        </Botao>
      </div>
    </Modal>
  );
}

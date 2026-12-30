import { useEffect, useState } from "react";
import { CameraIcon } from "../icons";
import Botao from "./Botao";

/**
 * Escolha de imagem com prévia, no mesmo padrão da foto do cadastro. Não
 * envia nada: quem usa decide a hora do upload (ver lib/upload.ts).
 */
export default function CampoImagem({
  id,
  rotulo,
  ajuda,
  arquivo,
  urlAtual,
  erro,
  desabilitado = false,
  onEscolher,
  onRemover,
}: {
  id: string;
  rotulo: string;
  ajuda: string;
  /** Escolhido agora e ainda não enviado. */
  arquivo: File | null;
  /** Imagem já salva; vazio quando não há. */
  urlAtual: string;
  erro?: string | null;
  desabilitado?: boolean;
  onEscolher: (arquivo: File) => void;
  onRemover: () => void;
}) {
  const [previa, setPrevia] = useState<{ arquivo: File; url: string } | null>(null);

  // Blob URL criado uma vez por arquivo e sempre revogado — nunca no render
  useEffect(() => {
    if (!arquivo) {
      setPrevia(null);
      return;
    }
    const url = URL.createObjectURL(arquivo);
    setPrevia({ arquivo, url });
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);

  // A prévia só vale para o arquivo atual: a anterior já foi revogada
  const urlPrevia = previa && previa.arquivo === arquivo ? previa.url : null;
  const imagem = arquivo ? urlPrevia : urlAtual || null;
  const temImagem = Boolean(arquivo || urlAtual);
  const descricao = `${id}-ajuda`;

  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[13px] font-medium text-leather-200">{rotulo}</p>
      <label
        htmlFor={id}
        className={`relative flex items-center gap-4 rounded-lg border-2 border-dashed px-4 py-3 transition-colors duration-200 focus-within:border-gold-400 focus-within:ring-4 focus-within:ring-gold-400/20 ${
          erro ? "border-rust-500" : "border-leather-700 hover:border-gold-500"
        } ${desabilitado ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
      >
        {imagem ? (
          <img
            src={imagem}
            alt={`Prévia: ${rotulo}`}
            className="h-20 w-20 shrink-0 rounded-md bg-arena-950 object-contain ring-2 ring-gold-500/50"
          />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-wood-800 text-steel-400">
            <CameraIcon className="h-7 w-7" />
          </span>
        )}
        <span className="min-w-0 break-words text-sm text-leather-300">
          {arquivo ? arquivo.name : temImagem ? "Trocar imagem" : "Tirar foto ou escolher arquivo"}
        </span>
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label={rotulo}
          aria-describedby={descricao}
          disabled={desabilitado}
          className="sr-only"
          onChange={(evento) => {
            const escolhido = evento.target.files?.[0];
            // Limpa o input: escolher o mesmo arquivo de novo volta a disparar
            evento.target.value = "";
            if (escolhido) onEscolher(escolhido);
          }}
        />
      </label>
      <div className="mt-1 flex items-start justify-between gap-3">
        <p id={descricao} className="py-1 text-xs leading-relaxed text-leather-300">
          {ajuda}
        </p>
        {temImagem && (
          <Botao
            variante="fantasma"
            tamanho="sm"
            className="shrink-0 !px-1"
            aria-label={`Remover: ${rotulo}`}
            disabled={desabilitado}
            onClick={onRemover}
          >
            Remover
          </Botao>
        )}
      </div>
      {erro && (
        <p role="alert" className="text-sm text-rust-300">
          {erro}
        </p>
      )}
    </div>
  );
}

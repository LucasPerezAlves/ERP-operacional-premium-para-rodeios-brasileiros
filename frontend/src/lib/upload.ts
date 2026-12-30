import { getSupabase } from "./supabase";

const BUCKET = "fotos-funcionarios";
const BUCKET_EVENTOS = "eventos-imagens";

/** Mesmos limites configurados no bucket eventos-imagens. */
const EXTENSAO_POR_TIPO: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024;

/**
 * Envia a foto do cadastro ANTES do signUp (usuário ainda anônimo — o bucket
 * aceita upload público só para esta pasta, ver 005_area_foto_abertura_admin.sql).
 * Nome de arquivo aleatório: evita colisão/sobrescrita por adivinhação, já
 * que não existe ainda um id de usuário para nomear o arquivo.
 */
export async function enviarFotoCadastro(arquivo: File): Promise<string> {
  const extensao = arquivo.name.split(".").pop()?.toLowerCase() || "jpg";
  const nomeArquivo = `pendente/${crypto.randomUUID()}.${extensao}`;

  const { error } = await getSupabase()
    .storage.from(BUCKET)
    .upload(nomeArquivo, arquivo, {
      contentType: arquivo.type || "image/jpeg",
      cacheControl: "3600",
      upsert: false,
    });

  if (error) {
    throw new Error("Falha ao enviar a foto. Tente uma imagem menor ou tente de novo.");
  }

  const { data } = getSupabase().storage.from(BUCKET).getPublicUrl(nomeArquivo);
  return data.publicUrl;
}

/** Mensagem de erro para a pessoa, ou null se a imagem pode ser enviada. */
export function validarImagemEvento(arquivo: File): string | null {
  if (!EXTENSAO_POR_TIPO[arquivo.type]) return "Use uma imagem JPG, PNG ou WebP.";
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) return "A imagem passa de 5 MB. Escolha uma menor.";
  return null;
}

/** Envia banner ou imagem de destaque do evento (só com sessão ativa). */
export async function enviarImagemEvento(arquivo: File): Promise<string> {
  const nomeArquivo = `${crypto.randomUUID()}.${EXTENSAO_POR_TIPO[arquivo.type]}`;
  const bucket = getSupabase().storage.from(BUCKET_EVENTOS);

  const { error } = await bucket.upload(nomeArquivo, arquivo, {
    contentType: arquivo.type,
    cacheControl: "3600",
    upsert: false,
  });

  if (error) {
    throw new Error("Falha ao enviar a imagem. Verifique a conexão e tente de novo.");
  }

  return bucket.getPublicUrl(nomeArquivo).data.publicUrl;
}

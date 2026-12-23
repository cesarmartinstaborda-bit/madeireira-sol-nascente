/**
 * A logo vai em base64 para `settings/global` (limite de 1 MiB por documento no Firestore) e para
 * o localStorage, repetida no banco e em cada um dos 5 backups automáticos. Por isso o limite é
 * bem menor que o do documento: o espaço local acabaria antes.
 */
export const MAX_LOGO_BYTES = 250 * 1024;
const VALID_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

/** Mensagem de erro, ou `null` quando o arquivo pode ser usado como logo. */
export function checkLogoFile(file: { size: number; type: string }): string | null {
  if (!VALID_TYPES.includes(file.type)) return 'Formato inválido. Selecione um arquivo PNG, JPG ou WEBP.';
  if (file.size > MAX_LOGO_BYTES) return 'O arquivo de imagem deve ter no máximo 250 KB.';
  return null;
}

import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export type PickedFile = { name: string; text: string };
export type FileKind = 'csv' | 'json';

const PICK_TYPES: Record<FileKind, string[]> = {
  // Alguns gerenciadores de arquivo informam CSV como texto ou genérico.
  csv: [
    'text/csv',
    'text/comma-separated-values',
    'text/tab-separated-values',
    'text/plain',
    '*/*',
  ],
  json: ['application/json', 'text/plain', '*/*'],
};

/** Abre o seletor de arquivos e lê o escolhido como texto. null = cancelado. */
export async function pickTextFile(kind: FileKind): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: PICK_TYPES[kind],
    copyToCacheDirectory: true,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  return { name: asset.name, text: await new File(asset.uri).text() };
}

/**
 * Grava o texto num arquivo temporário e abre o compartilhar do sistema,
 * para salvar no Drive, nos Arquivos ou mandar para si mesmo.
 */
export async function saveTextFile(name: string, text: string, mimeType: string): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('O compartilhamento não está disponível neste aparelho.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: 'Salvar backup',
    UTI: mimeType === 'application/json' ? 'public.json' : 'public.comma-separated-values-text',
  });
}

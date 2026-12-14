import * as DocumentPicker from 'expo-document-picker';

export type PickedFile = { name: string; text: string };
export type FileKind = 'csv' | 'json';

const ACCEPT: Record<FileKind, string[]> = {
  csv: ['.csv', '.tsv', '.txt', 'text/csv', 'text/plain'],
  json: ['.json', 'application/json'],
};

export async function pickTextFile(kind: FileKind): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ACCEPT[kind] });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  const text = asset.file ? await asset.file.text() : await (await fetch(asset.uri)).text();
  return { name: asset.name, text };
}

/** No navegador, o arquivo vai direto para os downloads. */
export async function saveTextFile(name: string, text: string, mimeType: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

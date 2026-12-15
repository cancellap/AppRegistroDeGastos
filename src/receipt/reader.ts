import { requireOptionalNativeModule } from 'expo';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import {
  looksRotated,
  parseReceipt,
  readingScore,
  type ReceiptLine,
  type ReceiptReading,
} from '@/domain/receipt';

type MlKitText = {
  text: string;
  blocks: {
    lines: {
      text: string;
      frame: { left: number; top: number; right: number; bottom: number };
    }[];
  }[];
};

const NATIVE_MODULE = 'RNMLKitTextRecognition';

/**
 * O leitor (ML Kit) é nativo: existe no APK, não no Expo Go nem na web.
 * Sem ele, o botão de ler notinha nem aparece.
 */
export function isReceiptReaderAvailable(): boolean {
  return Platform.OS !== 'web' && requireOptionalNativeModule(NATIVE_MODULE) !== null;
}

async function recognize(uri: string): Promise<ReceiptLine[]> {
  // Importado só aqui: o pacote exige o módulo nativo já ao ser carregado.
  const { recognizeText } = (await import('@infinitered/react-native-mlkit-text-recognition')) as {
    recognizeText: (path: string) => Promise<MlKitText>;
  };
  const result = await recognizeText(uri);
  return result.blocks.flatMap((block) =>
    block.lines.map((line) => ({ text: line.text, ...line.frame })),
  );
}

async function rotated(uri: string, degrees: number): Promise<string> {
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const image = await ImageManipulator.manipulate(uri).rotate(degrees).renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  return saved.uri;
}

/** Apaga uma foto do cache; se já não existe, tudo bem. */
export function deletePhoto(uri: string | null | undefined): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Arquivo de cache: o sistema limpa depois.
  }
}

/** Linhas com posição, uma por linha de texto, para colar num teste. */
function describeLines(label: string, lines: ReceiptLine[]): string {
  const body = lines
    .map(
      (line) =>
        `${Math.round(line.left)},${Math.round(line.top)},${Math.round(line.right)},${Math.round(line.bottom)}\t${line.text}`,
    )
    .join('\n');
  return `# ${label}\n${body}`;
}

export type ReceiptScan = { reading: ReceiptReading; debugText: string };

/**
 * Lê a foto. Se não achar o total, ou se o texto estiver "em pé" (foto deitada),
 * gira 90° e 270° e fica com a leitura que achou mais coisa.
 */
export async function scanReceiptPhoto(uri: string, today: string): Promise<ReceiptScan> {
  const lines = await recognize(uri);
  let best = parseReceipt(lines, today);
  const debug = [describeLines('original', lines)];
  const good = best.amountConfidence === 'high' || best.zeroTotal;
  if (good && !looksRotated(lines)) return { reading: best, debugText: debug.join('\n\n') };

  for (const degrees of [90, 270]) {
    let copy: string | null = null;
    try {
      copy = await rotated(uri, degrees);
      const turnedLines = await recognize(copy);
      const reading = parseReceipt(turnedLines, today);
      debug.push(describeLines(`girada ${degrees}°`, turnedLines));
      if (readingScore(reading) > readingScore(best)) best = reading;
      if (reading.amountConfidence === 'high' || reading.zeroTotal) break;
    } finally {
      deletePhoto(copy);
    }
  }
  return { reading: best, debugText: debug.join('\n\n') };
}

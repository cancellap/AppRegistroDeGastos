import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import type { ReceiptReading } from '@/domain/receipt';
import { useTheme } from '@/hooks/use-theme';

/** Avisos do que a leitura achou (ou não), para o pedro saber o que conferir. */
export function receiptNotes(reading: ReceiptReading): string[] {
  const notes: string[] = [];
  if (reading.amountCents === null) notes.push('Não achei o total. Digite o valor.');
  else if (reading.amountConfidence === 'low') notes.push('Confira o valor: não achei o “total”.');
  if (reading.date === null) notes.push('Não achei a data: ficou a data escolhida.');
  if (reading.installments)
    notes.push(`Compra em ${reading.installments}x: o parcelamento já está ligado.`);
  return notes;
}

/**
 * Faixa do "Novo gasto" depois de ler a notinha (Card 14): miniatura da foto
 * (tocar amplia, para comparar) e o que conferir. Fechar mantém os valores.
 */
export function ReceiptBanner({
  reading,
  photoUri,
  onDismiss,
}: {
  reading: ReceiptReading;
  photoUri: string;
  onDismiss: () => void;
}) {
  const colors = useTheme();
  const [zoomed, setZoomed] = useState(false);
  const notes = receiptNotes(reading);

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: colors.backgroundElement, borderColor: colors.accent },
      ]}
    >
      <Pressable
        onPress={() => setZoomed(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel="Ver a foto da notinha"
      >
        <Image source={{ uri: photoUri }} style={styles.thumb} contentFit="cover" />
      </Pressable>
      <View style={styles.text}>
        <ThemedText type="smallBold">Lido da notinha. Confira antes de salvar.</ThemedText>
        {notes.map((note) => (
          <ThemedText key={note} type="small" themeColor="textSecondary">
            {note}
          </ThemedText>
        ))}
      </View>
      <IconButton
        icon={{ ios: 'xmark', android: 'close', web: 'close' }}
        accessibilityLabel="Fechar o aviso da notinha"
        onPress={onDismiss}
      />
      <Modal
        visible={zoomed}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomed(false)}
      >
        <Pressable
          style={styles.zoom}
          onPress={() => setZoomed(false)}
          accessibilityRole="button"
          accessibilityLabel="Fechar a foto"
        >
          <Image source={{ uri: photoUri }} style={styles.full} contentFit="contain" />
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.two,
    borderRadius: Radius.medium,
    borderWidth: 2,
  },
  thumb: { width: 48, height: 64, borderRadius: Radius.small / 2 },
  text: { flex: 1, gap: Spacing.half },
  zoom: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', padding: Spacing.three },
  full: { flex: 1 },
});

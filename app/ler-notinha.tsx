import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState, type ElementRef } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, IconButton } from '@/components/ui/button';
import { Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { localDateString } from '@/domain/date';
import { reportError } from '@/feedback/error-log';
import { showToast } from '@/feedback/toast';
import { useTheme } from '@/hooks/use-theme';
import { deletePhoto, scanReceiptPhoto } from '@/receipt/reader';
import { useReceiptStore } from '@/receipt/store';

/**
 * Ler notinha (Card 14): foto da câmera ou da galeria → leitura do texto no
 * celular → volta para o "Novo gasto" preenchido. Nada é salvo aqui.
 */
export default function ReadReceiptScreen() {
  const router = useRouter();
  const colors = useTheme();
  const camera = useRef<ElementRef<typeof CameraView>>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [reading, setReading] = useState(false);

  async function handlePhoto(uri: string) {
    setReading(true);
    try {
      const { reading: result, debugText } = await scanReceiptPhoto(uri, localDateString());
      useReceiptStore.getState().setLastText(debugText);
      if (result.zeroTotal) {
        deletePhoto(uri);
        showToast({
          type: 'info',
          message: 'Essa notinha está com total R$ 0,00',
          detail: 'Nada para lançar.',
        });
        router.back();
        return;
      }
      if (result.amountCents === null && result.date === null) {
        deletePhoto(uri);
        showToast({
          type: 'error',
          message: 'Não consegui ler a notinha',
          detail: 'Tente com mais luz e com a notinha inteira na foto.',
        });
        return;
      }
      useReceiptStore.getState().setPending({ reading: result, photoUri: uri });
      router.back();
    } catch (cause) {
      deletePhoto(uri);
      reportError('Ler notinha', cause);
      showToast({ type: 'error', message: 'Não consegui ler a notinha. Tente de novo.' });
    } finally {
      setReading(false);
    }
  }

  async function takePhoto() {
    if (reading) return;
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 0.9, shutterSound: false });
      if (photo?.uri) await handlePhoto(photo.uri);
    } catch (cause) {
      reportError('Ler notinha: tirar foto', cause);
      showToast({ type: 'error', message: 'Não consegui tirar a foto. Tente de novo.' });
    }
  }

  async function pickFromGallery() {
    if (reading) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (!result.canceled && result.assets[0]) await handlePhoto(result.assets[0].uri);
    } catch (cause) {
      reportError('Ler notinha: galeria', cause);
      showToast({ type: 'error', message: 'Não consegui abrir a galeria.' });
    }
  }

  const header = (
    <View style={styles.header}>
      <BackButton label="Fechar" />
      <ThemedText type="subtitle">Ler notinha</ThemedText>
      <View style={styles.headerSpacer} />
    </View>
  );

  if (!permission) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          {header}
          <ActivityIndicator accessibilityLabel="Carregando" color={colors.text} />
        </SafeAreaView>
      </ThemedView>
    );
  }

  if (!permission.granted) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          {header}
          <View style={styles.permission}>
            <ThemedText style={styles.centered}>
              Para ler a notinha, o app precisa usar a câmera. A foto fica só no celular e é apagada
              depois de salvar o gasto.
            </ThemedText>
            {permission.canAskAgain ? (
              <Button
                label="Permitir a câmera"
                variant="accent"
                large
                onPress={() => void requestPermission()}
              />
            ) : (
              <Button
                label="Abrir as configurações"
                variant="accent"
                large
                onPress={() => void Linking.openSettings()}
              />
            )}
            <Button
              label="Escolher da galeria"
              icon={{ ios: 'photo', android: 'photo_library', web: 'photo_library' }}
              large
              onPress={() => void pickFromGallery()}
            />
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {header}
        <View style={styles.cameraBox}>
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            animateShutter
          />
          {/* Moldura vertical, do formato de uma notinha. */}
          <View pointerEvents="none" style={styles.frameArea}>
            <View style={[styles.frame, { borderColor: colors.accent }]} />
          </View>
          {reading ? (
            <View style={styles.readingOverlay}>
              <ActivityIndicator color="#FFFFFF" size="large" />
              <ThemedText style={styles.readingText}>Lendo a notinha…</ThemedText>
            </View>
          ) : null}
        </View>
        <ThemedText type="small" themeColor="textSecondary" style={styles.centered}>
          Enquadre a notinha inteira, com o total aparecendo.
        </ThemedText>
        <View style={styles.controls}>
          <IconButton
            icon={{ ios: 'photo', android: 'photo_library', web: 'photo_library' }}
            accessibilityLabel="Escolher da galeria"
            onPress={() => void pickFromGallery()}
            disabled={reading}
          />
          <Button
            label="Tirar foto"
            variant="accent"
            icon={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }}
            loading={reading}
            onPress={() => void takePhoto()}
            style={styles.shutter}
          />
          <IconButton
            icon={
              torch
                ? { ios: 'flashlight.on.fill', android: 'flashlight_on', web: 'flashlight_on' }
                : { ios: 'flashlight.off.fill', android: 'flashlight_off', web: 'flashlight_off' }
            }
            accessibilityLabel={torch ? 'Desligar o flash' : 'Ligar o flash'}
            accessibilityState={{ checked: torch }}
            onPress={() => setTorch((current) => !current)}
            disabled={reading}
          />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, paddingHorizontal: ScreenPadding, gap: Spacing.three },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.two,
  },
  headerSpacer: { width: 44 },
  cameraBox: {
    flex: 1,
    borderRadius: Radius.large,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  frameArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    width: '62%',
    height: '86%',
    borderWidth: 3,
    borderRadius: Radius.medium,
  },
  readingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  readingText: { color: '#FFFFFF' },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingBottom: Spacing.three,
  },
  shutter: { flex: 1 },
  permission: { flex: 1, justifyContent: 'center', gap: Spacing.three },
  centered: { textAlign: 'center' },
});

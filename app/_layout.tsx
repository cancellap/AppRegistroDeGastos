import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
} from "expo-router";
import {
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from "@expo-google-fonts/bricolage-grotesque";
import {
  Onest_400Regular,
  Onest_500Medium,
  Onest_600SemiBold,
  Onest_700Bold,
} from "@expo-google-fonts/onest";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { SQLiteProvider, type SQLiteDatabase } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { useColorScheme } from "react-native";

import { checkDatabaseSchema, initializeDatabase } from "@/../src/db";
import { reportError } from "@/../src/feedback/error-log";
import { showToast } from "@/../src/feedback/toast";
import {
  configureNotifications,
  useReminderTap,
} from "@/../src/notifications/reminder";
import { useMonthlySummaryTap } from "@/../src/notifications/monthly-summary";
import { useQuickActionTap } from "@/../src/quick-launch";
import { getFlag, SETTINGS } from "@/../src/db/settings";
import { biometricsSupported } from "@/../src/security/biometrics";
import { useAppLockStore } from "@/../src/stores/app-lock";
import { AppLockGate } from "@/components/app-lock-gate";
import { OpeningSplash } from "@/components/opening-splash";
import { AppSync } from "@/components/app-sync";
import { ToastHost } from "@/components/ui/toast-host";
import { Colors } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

// Um link direto (widget, atalho) para uma tela interna mantém a aba Mês por
// baixo, para o Voltar levar ao app em vez de fechá-lo.
export const unstable_settings = { initialRouteName: "(tabs)" };

SplashScreen.preventAutoHideAsync();
configureNotifications();

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const reduceMotion = useReducedMotion();
  const [databaseReady, setDatabaseReady] = useState(false);
  const [databaseProblem, setDatabaseProblem] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    Onest_400Regular,
    Onest_500Medium,
    Onest_600SemiBold,
    Onest_700Bold,
  });
  // Estável: o SQLiteProvider reabre o banco se esta função mudar.
  const onDatabaseInit = useCallback(async (db: SQLiteDatabase) => {
    try {
      await initializeDatabase(db);
      // Pega na abertura um banco fora do formato esperado (ex.: tabela de
      // um protótipo antigo), em vez de deixar o erro para a hora de salvar.
      const problems = await checkDatabaseSchema(db);
      for (const problem of problems) reportError("Banco de dados", problem);
      if (problems.length > 0) setDatabaseProblem(true);
      // Bloqueio com digital (Card 13): ligado, o app já abre bloqueado.
      try {
        const lockOn = await getFlag(db, SETTINGS.appLockEnabled);
        useAppLockStore.getState().start(lockOn && biometricsSupported);
      } catch (error) {
        reportError("Bloqueio: ler preferência", error);
      }
    } catch (error) {
      // Sem isto o app fechava; assim ele abre e o motivo fica em Dados.
      reportError("Banco de dados: atualizar", error);
      setDatabaseProblem(true);
    } finally {
      // Mesmo com erro a abertura precisa sair, para o erro aparecer.
      setDatabaseReady(true);
    }
  }, []);
  const router = useRouter();
  const appReady = databaseReady && (fontsLoaded || Boolean(fontError));
  useReminderTap(
    useCallback(() => {
      if (!appReady) return false;
      router.push("/lancamento");
      return true;
    }, [appReady, router]),
  );
  // Resumo do mês (Card 12): abre a aba Mês no mês resumido.
  useMonthlySummaryTap(
    useCallback(
      (month: string) => {
        if (!appReady) return false;
        router.navigate({ pathname: "/", params: { mes: month } });
        return true;
      },
      [appReady, router],
    ),
  );
  // Atalhos do ícone (Card 11): abrem o "Novo gasto", já com a categoria.
  useQuickActionTap(
    useCallback(
      (href: string) => {
        if (!appReady) return false;
        router.push(href as never);
        return true;
      },
      [appReady, router],
    ),
  );
  useEffect(() => {
    if (!appReady || !databaseProblem) return;
    showToast({
      type: "error",
      message: "Encontramos um problema no banco de dados",
      detail: "Alguns dados podem não salvar. Veja o motivo em Planilha e backup.",
      action: { label: "Ver", onPress: () => router.push("/dados") },
      duration: 8000,
    });
  }, [appReady, databaseProblem, router]);
  const dark = colorScheme === "dark";
  const palette = Colors[dark ? "dark" : "light"];
  const base = dark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: palette.data,
      background: palette.background,
      card: palette.backgroundElement,
      text: palette.text,
      border: palette.border,
    },
  };

  // A janela por trás das telas (branca ou preta por padrão) aparecia
  // durante as transições como uma piscada; pinta ela com o fundo do app.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(palette.background).catch(
      () => undefined,
    );
  }, [palette.background]);

  // Mantém a splash até as fontes carregarem (ou falharem, com fonte do sistema).
  if (!fontsLoaded && !fontError) return null;

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={dark ? "light" : "dark"} />
      <SQLiteProvider
        databaseName="gastos.db"
        onInit={onDatabaseInit}
      >
        {databaseReady ? <AppSync /> : null}
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
            // "fade" esmaecia as duas telas ao mesmo tempo e deixa o fundo
            // aparecer no meio (a piscada). O deslize padrão mantém as duas
            // telas opacas o tempo todo.
            animation: reduceMotion === false ? "default" : "none",
          }}
        />
      </SQLiteProvider>
      {/* Avisos do app (showToast), por cima de todas as telas. */}
      <ToastHost />
      {/* Fora do provedor: aparece já e encobre a abertura e a migração do banco. */}
      <OpeningSplash
        ready={databaseReady}
        reduceMotion={reduceMotion !== false}
      />
      {/* Por cima de tudo, até da abertura: nada aparece antes da digital. */}
      <AppLockGate />
    </ThemeProvider>
  );
}

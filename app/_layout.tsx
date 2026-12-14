import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useSegments,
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
import { SQLiteProvider } from "expo-sqlite";
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, useColorScheme } from "react-native";

import { initializeDatabase } from "@/../src/db";
import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { Colors } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const reduceMotion = useReducedMotion();
  const segments = useSegments();
  const routeKey = segments.join("/");
  const previousRoute = useRef(routeKey);
  const [routeOpacity] = useState(() => new Animated.Value(1));
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    Onest_400Regular,
    Onest_500Medium,
    Onest_600SemiBold,
    Onest_700Bold,
  });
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

  useEffect(() => {
    if (routeKey === previousRoute.current) return;
    previousRoute.current = routeKey;
    if (Platform.OS !== "web" || reduceMotion !== false) return;

    routeOpacity.setValue(0);
    Animated.timing(routeOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [reduceMotion, routeKey, routeOpacity]);

  // Mantém a splash até as fontes carregarem (ou falharem, com fonte do sistema).
  if (!fontsLoaded && !fontError) return null;

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={dark ? "light" : "dark"} />
      <SQLiteProvider databaseName="gastos.db" onInit={initializeDatabase}>
        <AnimatedSplashOverlay reduceMotion={reduceMotion !== false} />
        <Animated.View
          style={{
            flex: 1,
            opacity: Platform.OS === "web" ? routeOpacity : 1,
          }}
        >
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: palette.background },
              animation: reduceMotion === false ? "fade" : "none",
              animationDuration: 200,
            }}
          />
        </Animated.View>
      </SQLiteProvider>
    </ThemeProvider>
  );
}

import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useSegments,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { SQLiteProvider } from "expo-sqlite";
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, useColorScheme } from "react-native";

import { initializeDatabase } from "@/../src/db";
import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const reduceMotion = useReducedMotion();
  const segments = useSegments();
  const routeKey = segments.join("/");
  const previousRoute = useRef(routeKey);
  const [routeOpacity] = useState(() => new Animated.Value(1));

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

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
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
              animation: reduceMotion === false ? "fade" : "none",
              animationDuration: 200,
            }}
          />
        </Animated.View>
      </SQLiteProvider>
    </ThemeProvider>
  );
}

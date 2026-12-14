import { StyleSheet } from 'react-native';

import { FontFamily, Radius, Spacing } from '@/constants/theme';

/** Estilo base dos campos de texto: superfície sem borda, 52px de altura. */
export const fieldStyles = StyleSheet.create({
  input: {
    minHeight: 52,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    fontFamily: FontFamily.body,
    fontSize: 16,
  },
  label: { marginTop: Spacing.two },
});

import { Pressable, StyleSheet, Text, View } from 'react-native';

export const colors = {
  canvas: '#f3f5f9',
  surface: '#ffffff',
  ink: '#182239',
  muted: '#526179',
  line: '#d7dfeb',
  field: '#8492a8',
  primary: '#264dcc',
  pressed: '#1d3eae',
  graphite: '#151c2c',
  toolbarLine: '#29334a',
  toolbarText: '#f6f8ff',
  toolbarMuted: '#aebbd4',
  error: '#a12b37',
  errorSurface: '#fbecef',
};

type ActionProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  toolbar?: boolean;
};

export function Action({ label, onPress, disabled = false, toolbar = false }: ActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        toolbar && styles.toolbarAction,
        pressed && (toolbar ? styles.toolbarPressed : styles.pressed),
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

export function BrandHeader() {
  return (
    <View style={styles.brand}>
      <View style={styles.monitor} accessible={false}>
        <View style={styles.monitorStand} />
      </View>
      <Text style={styles.brandName}>Remote Me</Text>
    </View>
  );
}

export const panel = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 16 },
  surface: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 24,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    backgroundColor: colors.surface,
  },
  heading: { color: colors.ink, fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  text: { color: colors.muted, fontSize: 15 },
});

const styles = StyleSheet.create({
  action: {
    minHeight: 48, borderRadius: 9, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 12,
  },
  actionLabel: { color: colors.toolbarText, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  toolbarAction: { minHeight: 44, backgroundColor: 'transparent', flexShrink: 1 },
  toolbarPressed: { backgroundColor: colors.toolbarLine },
  pressed: { backgroundColor: colors.pressed },
  disabled: { opacity: 0.62 },
  brand: {
    minHeight: 48, paddingVertical: 8, paddingHorizontal: 20,
    backgroundColor: colors.graphite, flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  brandName: { color: colors.toolbarText, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  monitor: {
    alignItems: 'center', width: 18, height: 13, marginBottom: 3,
    borderWidth: 2, borderRadius: 3, borderColor: '#aebeff',
  },
  monitorStand: {
    position: 'absolute', bottom: -6, width: 8, height: 2, borderRadius: 1, backgroundColor: '#aebeff',
  },
});

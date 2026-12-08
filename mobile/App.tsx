import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState, useEffect, useRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GatewayScreen } from './GatewayScreen';
import { normalizeGateway } from './gateway';
import { Action, BrandHeader, colors, panel } from './Interface';

const addressKey = 'gateway-origin';

export default function App() {
  const [restoring, setRestoring] = useState(true);
  const [origin, setOrigin] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const saveInProgress = useRef(false);

  useEffect(() => {
    async function restore() {
      try {
        const saved = await AsyncStorage.getItem(addressKey);
        const gateway = saved && normalizeGateway(saved);
        if (gateway) {
          setAddress(gateway);
          setOrigin(gateway);
        } else if (saved) {
          setError('Введите действующий HTTPS-адрес шлюза.');
        }
      } catch {
        setError('Не удалось прочитать сохранённый адрес.');
      } finally {
        setRestoring(false);
      }
    }

    void restore();
  }, []);

  async function connect() {
    if (saveInProgress.current) return;
    const gateway = normalizeGateway(address);
    if (!gateway) {
      setError('Введите действующий HTTPS-адрес шлюза без пути.');
      return;
    }

    saveInProgress.current = true;
    setSaving(true);
    setError('');
    try {
      await AsyncStorage.setItem(addressKey, gateway);
      setAddress(gateway);
      setOrigin(gateway);
    } catch {
      setError('Не удалось сохранить адрес. Попробуйте ещё раз.');
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={styles.screen}>
        {restoring ? (
          <>
            <BrandHeader />
            <View style={[styles.content, styles.loading]} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.primary} />
              <Text style={panel.text}>Загружаем настройки…</Text>
            </View>
          </>
        ) : origin ? (
          <GatewayScreen key={origin} origin={origin} onChangeAddress={() => {
            setEditing(true);
            setFocused(false);
            setOrigin(null);
          }} />
        ) : (
          <>
            <BrandHeader />
            <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <ScrollView contentContainerStyle={panel.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
                <View style={panel.surface}>
                  <Text accessibilityRole="header" style={panel.heading}>
                    {editing ? 'Изменение адреса' : 'Подключение к шлюзу'}
                  </Text>
                  <Text style={[panel.text, styles.description]}>
                    Подключитесь к сети Tailscale и укажите адрес шлюза, чтобы открыть удалённый рабочий стол.
                  </Text>
                  <Text style={styles.label}>HTTPS-адрес шлюза</Text>
                  <TextInput
                    accessibilityLabel="HTTPS-адрес шлюза"
                    accessibilityHint="Используйте основной адрес шлюза без пути."
                    style={[styles.input, focused && styles.focused, error !== '' && styles.invalid]}
                    value={address}
                    onChangeText={(value) => {
                      setAddress(value);
                      setError('');
                    }}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    placeholder="https://pc.example.net"
                    placeholderTextColor={colors.muted}
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="off"
                    returnKeyType="go"
                    editable={!saving}
                    onSubmitEditing={() => void connect()}
                  />
                  <Text style={styles.hint}>Используйте основной адрес шлюза без пути.</Text>
                  {error !== '' && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
                  <View style={styles.actions}>
                    <Action label={saving ? 'Сохраняем…' : 'Подключиться'} disabled={saving} onPress={() => void connect()} />
                  </View>
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.graphite },
  content: { flex: 1, backgroundColor: colors.canvas },
  loading: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  description: { marginTop: 8, marginBottom: 24 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600', marginBottom: 6 },
  input: {
    minHeight: 48, borderWidth: 1, borderColor: colors.field, borderRadius: 9,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.ink,
  },
  focused: { borderWidth: 2, paddingHorizontal: 11, paddingVertical: 9, borderColor: colors.primary },
  invalid: { borderColor: colors.error },
  hint: { marginTop: 8, color: colors.muted, fontSize: 13 },
  error: { marginTop: 8, color: colors.error, fontSize: 14 },
  actions: { marginTop: 20 },
});

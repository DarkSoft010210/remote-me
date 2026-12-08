import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState, useEffect, useRef } from 'react';
import { ActivityIndicator, Button, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GatewayScreen } from './GatewayScreen';
import { normalizeGateway } from './gateway';

const addressKey = 'gateway-origin';

export default function App() {
  const [restoring, setRestoring] = useState(true);
  const [origin, setOrigin] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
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
      setError('Введите HTTPS-адрес шлюза без пути, например https://remote.example.ts.net');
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
      <SafeAreaView style={styles.screen}>
        {restoring ? (
          <ActivityIndicator style={styles.loading} accessibilityLabel="Загрузка настроек" />
        ) : origin ? (
          <GatewayScreen key={origin} origin={origin} onChangeAddress={() => setOrigin(null)} />
        ) : (
          <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.setup} keyboardShouldPersistTaps="handled">
              <Text style={styles.heading}>Remote Me</Text>
              <Text style={styles.text}>Подключите телефон к Tailscale и введите HTTPS-адрес вашего шлюза.</Text>
              <Text style={styles.text}>Адрес шлюза</Text>
              <TextInput
                accessibilityLabel="HTTPS-адрес шлюза"
                style={styles.input}
                value={address}
                onChangeText={setAddress}
                placeholder="https://remote.example.ts.net"
                placeholderTextColor="#59616b"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                returnKeyType="go"
                editable={!saving}
                onSubmitEditing={() => void connect()}
              />
              {error !== '' && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              <Button title={saving ? 'Сохранение…' : 'Подключиться'} disabled={saving} onPress={() => void connect()} />
            </ScrollView>
          </KeyboardAvoidingView>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  fill: { flex: 1 },
  loading: { flex: 1 },
  setup: { padding: 24, gap: 12, width: '100%', maxWidth: 540, alignSelf: 'center' },
  heading: { fontSize: 24, fontWeight: '600', color: '#13171a' },
  text: { color: '#13171a' },
  input: { borderWidth: 1, borderColor: '#69727c', color: '#13171a', borderRadius: 4, padding: 12 },
  error: { color: '#a32020' },
});

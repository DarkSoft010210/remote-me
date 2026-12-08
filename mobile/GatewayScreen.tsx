import { requireNativeModule } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Button, Platform, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { allowsGatewayNavigation } from './gateway';

const connectionError = 'Не удалось открыть шлюз. Проверьте адрес, подключение к Tailscale и сертификат HTTPS.';
const blockedError = 'Приложение открывает страницы только по адресу этого шлюза.';

type Props = { origin: string; onChangeAddress: () => void };
type OriginPolicy = { restrictToOrigin(origin: string): Promise<void> };
let pendingPolicy: Promise<void> = Promise.resolve();

export function GatewayScreen({ origin, onChangeAddress }: Props) {
  const webView = useRef<WebView>(null);
  const canGoBack = useRef(false);
  const [canNavigateBack, setCanNavigateBack] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let current = true;
    async function prepare() {
      try {
        if (Platform.OS === 'android') {
          const policy = requireNativeModule<OriginPolicy>('RemoteMeOriginPolicy');
          const restriction = pendingPolicy.then(() => policy.restrictToOrigin(origin));
          pendingPolicy = restriction.catch(() => {});
          await restriction;
        }
        if (current) setReady(true);
      } catch {
        if (current) {
          setError('Не удалось ограничить доступ к шлюзу. Обновите Android System WebView и повторите попытку.');
        }
      }
    }

    void prepare();
    return () => { current = false; };
  }, [origin, attempt]);

  useEffect(() => {
    if (!loading || error) return;
    const timer = setTimeout(() => setError(connectionError), 30_000);
    return () => clearTimeout(timer);
  }, [loading, ready, error, attempt]);

  const goBack = useCallback(() => {
    if (!error && canGoBack.current && webView.current) {
      webView.current.goBack();
    } else {
      onChangeAddress();
    }
  }, [error, onChangeAddress]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [goBack]);

  function retry() {
    canGoBack.current = false;
    setCanNavigateBack(false);
    setReady(false);
    setLoading(true);
    setNotice('');
    setError('');
    setAttempt((previous) => previous + 1);
  }

  function verifyPage(url: string) {
    if (allowsGatewayNavigation(origin, url)) return true;
    webView.current?.stopLoading();
    setError(blockedError);
    return false;
  }

  return (
    <View style={styles.fill}>
      <View style={styles.toolbar}>
        <Button title="Назад" onPress={goBack} disabled={!canNavigateBack || !!error} />
        <Button title="Изменить адрес" onPress={onChangeAddress} />
      </View>
      {error ? (
        <View style={styles.status}>
          <Text accessibilityRole="alert" style={styles.text}>{error}</Text>
          <Button title="Повторить" onPress={retry} />
        </View>
      ) : (
        <>
          {notice !== '' && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
          <View style={styles.fill}>
            {ready && (
              <WebView
                ref={webView}
                source={{ uri: origin + '/' }}
                // Route every scheme to our policy instead of the library's Linking fallback.
                originWhitelist={['*']}
                onShouldStartLoadWithRequest={(request) => {
                  if (allowsGatewayNavigation(origin, request.url)) return true;
                  if (request.isTopFrame !== false) {
                    if (loading) setError(blockedError);
                    else setNotice(blockedError);
                  }
                  return false;
                }}
                setSupportMultipleWindows
                onOpenWindow={() => setNotice('Открытие нового окна заблокировано.')}
                javaScriptEnabled
                domStorageEnabled
                cacheEnabled={false}
                thirdPartyCookiesEnabled={false}
                sharedCookiesEnabled={false}
                mixedContentMode="never"
                allowFileAccess={false}
                allowFileAccessFromFileURLs={false}
                allowUniversalAccessFromFileURLs={false}
                mediaCapturePermissionGrantType="deny"
                webviewDebuggingEnabled={false}
                onNavigationStateChange={({ url, canGoBack: hasHistory }) => {
                  if (url && !verifyPage(url)) return;
                  canGoBack.current = hasHistory;
                  setCanNavigateBack(hasHistory);
                }}
                onLoadStart={({ nativeEvent }) => {
                  if (verifyPage(nativeEvent.url)) {
                    setNotice('');
                    setLoading(true);
                  }
                }}
                onLoad={({ nativeEvent }) => {
                  if (verifyPage(nativeEvent.url)) setLoading(false);
                }}
                onError={() => setError(connectionError)}
                onHttpError={({ nativeEvent }) => {
                  if (nativeEvent.statusCode >= 500 || nativeEvent.statusCode === 404) {
                    setError('Шлюз вернул ошибку HTTP ' + nativeEvent.statusCode + '.');
                  }
                }}
                onRenderProcessGone={() => setError('Работа окна шлюза прервана.')}
                onContentProcessDidTerminate={() => setError('Работа окна шлюза прервана.')}
              />
            )}
            {loading && (
              <View style={[StyleSheet.absoluteFill, styles.status, styles.overlay]} accessibilityLiveRegion="polite">
                <ActivityIndicator />
                <Text style={styles.text}>Подключение к шлюзу…</Text>
              </View>
            )}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  status: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 12 },
  overlay: { backgroundColor: '#ffffff' },
  text: { color: '#13171a', textAlign: 'center' },
  notice: { padding: 8, color: '#a32020' },
});

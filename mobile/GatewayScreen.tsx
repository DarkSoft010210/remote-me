import { requireNativeModule } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { allowsGatewayNavigation } from './gateway';
import { Action, colors, panel } from './Interface';

const connectionError = 'Проверьте адрес шлюза, подключение к Tailscale и сертификат HTTPS.';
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
        <Action toolbar label="Назад" onPress={goBack} disabled={!canNavigateBack || Boolean(error)} />
        <Text style={styles.origin} numberOfLines={1} ellipsizeMode="middle">{origin}</Text>
        <Action toolbar label="Изменить адрес" onPress={onChangeAddress} />
      </View>
      {error ? (
        <ScrollView contentContainerStyle={panel.scroll} style={styles.overlay}>
          <View style={[panel.surface, styles.errorPanel]}>
            <View style={styles.errorMark} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text style={styles.errorMarkText}>!</Text>
            </View>
            <Text accessibilityRole="header" style={[panel.heading, styles.center]}>Шлюз недоступен</Text>
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[panel.text, styles.center]}>{error}</Text>
            <Action label="Повторить" onPress={retry} />
          </View>
        </ScrollView>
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
                <ActivityIndicator color={colors.primary} />
                <Text style={[panel.text, styles.center]}>Открываем шлюз…</Text>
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
  toolbar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.toolbarLine,
  },
  origin: { flex: 1, color: colors.toolbarMuted, fontSize: 13, textAlign: 'center' },
  status: { alignItems: 'center', justifyContent: 'center', padding: 16, gap: 12 },
  overlay: { backgroundColor: colors.canvas },
  errorPanel: { gap: 12 },
  errorMark: {
    alignSelf: 'center', width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.errorSurface,
  },
  errorMarkText: { color: colors.error, fontSize: 21, fontWeight: '700' },
  center: { textAlign: 'center' },
  notice: { padding: 8, color: colors.error, backgroundColor: colors.errorSurface, fontSize: 14 },
});

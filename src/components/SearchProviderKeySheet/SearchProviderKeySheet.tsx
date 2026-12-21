import React, {useState, useContext, useEffect} from 'react';
import {View} from 'react-native';
import {
  Text,
  Button,
  Snackbar,
  TextInput as PaperTextInput,
} from 'react-native-paper';
import {observer} from 'mobx-react';

import {Sheet, TextInput} from '..';
import {useTheme} from '../../hooks';
import {searchProviderStore} from '../../store';
import {L10nContext} from '../../utils';
import {t} from '../../locales';
import {EyeIcon, EyeOffIcon} from '../../assets/icons';
import type {SearchProviderId} from '../../services/search/types';

import {createStyles} from './styles';
import {normalizeSearxngURL} from '../../services/search/providers/searxng';

interface SearchProviderKeySheetProps {
  isVisible: boolean;
  providerId: SearchProviderId;
  providerLabel: string;
  onDismiss: () => void;
}

export const SearchProviderKeySheet: React.FC<SearchProviderKeySheetProps> =
  observer(({isVisible, providerId, providerLabel, onDismiss}) => {
    const theme = useTheme();
    const l10n = useContext(L10nContext);
    const styles = createStyles(theme);
    const strings = l10n.settings.internetSearch;
    const isSearxng = providerId === 'searxng';
    const fieldLabel = isSearxng
      ? 'SearXNG server URL'
      : t(strings.keyLabel, {provider: providerLabel});

    const [key, setKey] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [showError, setShowError] = useState(false);
    const [secureTextEntry, setSecureTextEntry] = useState(true);

    useEffect(() => {
      if (isVisible) {
        setKey(searchProviderStore.getKey(providerId));
      }
    }, [isVisible, providerId]);

    const handleSave = async () => {
      if (!key.trim()) {
        return;
      }
      let value = key.trim();
      if (isSearxng) {
        try {
          value = normalizeSearxngURL(value);
        } catch {
          setShowError(true);
          return;
        }
      }
      setIsSubmitting(true);
      try {
        const ok = await searchProviderStore.setKey(providerId, value);
        if (ok) {
          onDismiss();
        } else {
          setShowError(true);
        }
      } finally {
        setIsSubmitting(false);
      }
    };

    const handleClear = async () => {
      setIsResetting(true);
      try {
        const ok = await searchProviderStore.clearKey(providerId);
        if (ok) {
          setKey('');
          onDismiss();
        } else {
          setShowError(true);
        }
      } finally {
        setIsResetting(false);
      }
    };

    const toggleSecureEntry = () => setSecureTextEntry(prev => !prev);

    return (
      <>
        <Sheet
          isVisible={isVisible}
          onClose={onDismiss}
          title={fieldLabel}
          snapPoints={['50%']}>
          <Sheet.ScrollView contentContainerStyle={styles.container}>
            <Text style={styles.description}>
              {isSearxng
                ? 'Enter your SearXNG base URL. JSON output must be enabled. No API key is needed; queries go to your instance and its search engines. Full-page reading is disabled to avoid the external reader.'
                : strings.description}
            </Text>
            <TextInput
              testID="search-provider-key-input"
              label={fieldLabel}
              value={key}
              onChangeText={setKey}
              placeholder={
                isSearxng
                  ? 'http://192.168.1.100:8080'
                  : t(strings.keyInputPlaceholder, {provider: providerLabel})
              }
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              secureTextEntry={!isSearxng && secureTextEntry}
              right={
                isSearxng ? undefined : <PaperTextInput.Icon
                  testID="search-provider-key-input-icon"
                  accessibilityLabel={
                    secureTextEntry
                      ? strings.showKeyAccessibilityLabel
                      : strings.hideKeyAccessibilityLabel
                  }
                  icon={({color}) =>
                    secureTextEntry ? (
                      <EyeIcon width={24} height={24} stroke={color} />
                    ) : (
                      <EyeOffIcon width={24} height={24} stroke={color} />
                    )
                  }
                  onPress={toggleSecureEntry}
                />
              }
            />
          </Sheet.ScrollView>
          <Sheet.Actions>
            <View style={styles.buttonsContainer}>
              {searchProviderStore.hasKey(providerId) && (
                <Button
                  testID="search-provider-key-clear-button"
                  mode="text"
                  onPress={handleClear}
                  loading={isResetting}
                  disabled={isSubmitting || isResetting}
                  style={styles.resetButton}>
                  {isSearxng ? 'Clear URL' : strings.clearKeyButton}
                </Button>
              )}
              <Button
                testID="search-provider-key-save-button"
                mode="contained"
                onPress={handleSave}
                loading={isSubmitting}
                disabled={isSubmitting || isResetting || !key.trim()}
                style={styles.saveButton}>
                {isSearxng ? 'Save URL' : strings.setKeyButton}
              </Button>
            </View>
          </Sheet.Actions>
          {/* Inside the sheet's modal layer — the gorhom portal paints above
              siblings and paper Portals, which would hide this feedback. */}
          <Snackbar
            visible={showError}
            onDismiss={() => setShowError(false)}
            duration={3000}
            style={styles.errorSnackbar}
            action={{
              label: l10n.common.dismiss,
              onPress: () => setShowError(false),
            }}>
            {isSearxng ? 'Invalid URL or unable to save. Use an HTTP(S) base URL.' : strings.keyUpdateError}
          </Snackbar>
        </Sheet>
      </>
    );
  });

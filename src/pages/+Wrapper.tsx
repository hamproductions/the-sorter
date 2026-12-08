import React, { useEffect } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import ErrorBoundary from '~/components/utils/ErrorBoundary';
import { ColorModeProvider } from '~/context/ColorModeContext';
import { ToasterProvider } from '~/context/ToasterContext';

import { applyPreferredLanguage } from '../i18n';

import '../index.css';
import { SentryProvider } from '~/components/utils/SentryContext';
import { SaveLoadProvider } from '~/context/SaveLoadContext';

export function Wrapper({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    void applyPreferredLanguage();
  }, []);

  return (
    <HelmetProvider>
      <SentryProvider>
        <ErrorBoundary>
          <ColorModeProvider>
            <ToasterProvider>
              <SaveLoadProvider>{children}</SaveLoadProvider>
            </ToasterProvider>
          </ColorModeProvider>
        </ErrorBoundary>
      </SentryProvider>
    </HelmetProvider>
  );
}

import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { FaArrowsRotate } from 'react-icons/fa6';
import { Button } from '~/components/ui/button';
import { describeSync } from '~/lib/personal-sync/pages';
import { account, ACCOUNT_URL } from './account';

export function AccountButton() {
  const { t, i18n } = useTranslation();
  const status = useSyncExternalStore(account.sync.subscribe, account.sync.getStatus);
  if (!account.isConnected()) {
    return (
      <Button size="sm" variant="outline" onClick={() => void account.connect()}>
        <FaArrowsRotate />
        {t('dialog.sync_account')}
      </Button>
    );
  }
  return (
    <Button asChild size="sm" variant="outline">
      <a href={ACCOUNT_URL}>
        <FaArrowsRotate />
        {describeSync(status, undefined, i18n.language)}
      </a>
    </Button>
  );
}

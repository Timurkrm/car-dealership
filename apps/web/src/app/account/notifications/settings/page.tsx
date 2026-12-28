import { AccountShell } from '../../../../features/account/account-shell';
import { NotificationSettingsScreen } from '../../../../features/account/notification-settings-screen';
export const metadata = { title: 'Настройки уведомлений' };
export default function Page() {
  return (
    <AccountShell
      title="Настройки уведомлений"
      description="Выберите письма о событиях. Уведомления внутри аккаунта остаются доступными."
    >
      <NotificationSettingsScreen />
    </AccountShell>
  );
}

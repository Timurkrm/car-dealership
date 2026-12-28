import { AccountShell } from '../../../features/account/account-shell';
import { NotificationsScreen } from '../../../features/engagement/notifications-screen';
export const metadata = { title: 'Уведомления' };
export default function Page() {
  return (
    <AccountShell
      title="Уведомления"
      description="Важные события по объявлениям и вашему аккаунту."
    >
      <NotificationsScreen />
    </AccountShell>
  );
}

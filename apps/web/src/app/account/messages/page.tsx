import { AccountShell } from '../../../features/account/account-shell';
import { MessagesScreen } from '../../../features/messaging/messages-screen';
export const metadata = { title: 'Сообщения — Automotive Marketplace' };
export default function Page() {
  return (
    <AccountShell
      title="Сообщения"
      description="Ваши переписки по автомобилям и запчастям."
    >
      <MessagesScreen />
    </AccountShell>
  );
}

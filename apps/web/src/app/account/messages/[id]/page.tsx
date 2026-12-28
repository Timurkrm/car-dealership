import { AccountShell } from '../../../../features/account/account-shell';
import { ConversationScreen } from '../../../../features/messaging/conversation-screen';
export const metadata = { title: 'Диалог — Automotive Marketplace' };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <AccountShell
      title="Переписка"
      description="История сообщений по объявлению."
    >
      <ConversationScreen key={id} id={id} />
    </AccountShell>
  );
}

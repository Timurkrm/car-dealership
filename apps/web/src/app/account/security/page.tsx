import { AccountShell } from '../../../features/account/account-shell';
import { SecurityScreen } from '../../../features/account/security-screen';
export const metadata = { title: 'Безопасность аккаунта' };
export default function Page() {
  return (
    <AccountShell
      title="Безопасность"
      description="Управляйте доступом к аккаунту и активными сеансами."
    >
      <SecurityScreen />
    </AccountShell>
  );
}

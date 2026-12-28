import { AccountShell } from '../../../features/account/account-shell';
import { ProfileScreen } from '../../../features/account/profile-screen';
export const metadata = { title: 'Профиль' };
export default function Page() {
  return (
    <AccountShell
      title="Профиль"
      description="Ваши данные в Automotive Marketplace."
    >
      <ProfileScreen />
    </AccountShell>
  );
}

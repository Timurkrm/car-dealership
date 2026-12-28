import { AccountShell } from '../../../features/account/account-shell';
import { FavoritesScreen } from '../../../features/engagement/favorites-screen';
export const metadata = { title: 'Избранное' };
export default function Page() {
  return (
    <AccountShell
      title="Избранное"
      description="Автомобили и запчасти, которые вы сохранили."
    >
      <FavoritesScreen />
    </AccountShell>
  );
}

import { AccountShell } from '../../../features/account/account-shell';
import { SavedSearchesScreen } from '../../../features/engagement/saved-searches-screen';
export const metadata = { title: 'Сохранённые поиски' };
export default function Page() {
  return (
    <AccountShell
      title="Сохранённые поиски"
      description="Управляйте сохранёнными фильтрами Cars и Parts."
    >
      <SavedSearchesScreen />
    </AccountShell>
  );
}

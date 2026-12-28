import { SellerListScreen } from '../../../features/listings/listing-list-screen';
import { AccountShell } from '../../../features/account/account-shell';
export default function Page() {
  return (
    <AccountShell
      title="Мои объявления"
      description="Черновики, опубликованные и завершённые предложения."
    >
      <SellerListScreen />
    </AccountShell>
  );
}

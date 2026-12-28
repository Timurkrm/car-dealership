'use client';
import { useAuth } from '../../features/auth/auth-provider';
import { isModerator } from '../../features/administration/workspace-types';
import { AccountShell } from '../../features/account/account-shell';
import { AccountLogout } from '../../features/account/account-logout';
import { Card } from '../../components/ui/card';
const entrypoints = [
  {
    href: '/account/listings',
    title: 'Мои объявления',
    description: 'Черновики, активные объявления и их статусы.',
  },
  {
    href: '/account/messages',
    title: 'Сообщения',
    description: 'Переписки с покупателями и продавцами.',
  },
  {
    href: '/account/notifications',
    title: 'Уведомления',
    description: 'События по объявлениям и аккаунту.',
  },
  {
    href: '/account/favorites',
    title: 'Избранное',
    description: 'Сохранённые автомобили и запчасти.',
  },
  {
    href: '/account/saved-searches',
    title: 'Сохранённые поиски',
    description: 'Ваши фильтры и новые совпадения.',
  },
  {
    href: '/account/profile',
    title: 'Профиль',
    description: 'Отображаемое имя и адрес email.',
  },
  {
    href: '/account/security',
    title: 'Безопасность',
    description: 'Пароль, адрес email и активные сеансы.',
  },
] as const;
export default function AccountPage() {
  const { user } = useAuth();
  const moderator = isModerator(user?.roles ?? []);
  return (
    <AccountShell
      title="Личный кабинет"
      description={
        moderator
          ? 'Модерация, переписки и настройки аккаунта.'
          : 'Ваши объявления, переписки и настройки в одном месте.'
      }
    >
      <div className="account-overview">
        {moderator && (
          <Card variant="interactive" href="/moderation">
            <h2>Кабинет модератора</h2>
            <p>Проверка объявлений и рассмотрение жалоб.</p>
          </Card>
        )}
        {entrypoints
          .filter((item) => !moderator || item.href !== '/account/listings')
          .map((item) => (
            <Card key={item.href} variant="interactive" href={item.href}>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
            </Card>
          ))}
      </div>
      <AccountLogout />
    </AccountShell>
  );
}

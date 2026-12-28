'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useAuth } from '../auth/auth-provider';
import { isModerator } from '../administration/workspace-types';
import { WorkspaceNavigation } from '../administration/workspace-navigation';
import { useUnreadCounts } from '../engagement/use-unread-counts';
import { boundedUnread } from '../shell/navigation-model';

const items = [
  { href: '/account', label: 'Обзор' },
  { href: '/account/listings', label: 'Мои объявления' },
  { href: '/account/favorites', label: 'Избранное' },
  { href: '/account/messages', label: 'Сообщения', count: 'messages' },
  {
    href: '/account/notifications',
    label: 'Уведомления',
    count: 'notifications',
  },
  { href: '/account/saved-searches', label: 'Сохранённые поиски' },
  { href: '/account/profile', label: 'Профиль' },
  { href: '/account/security', label: 'Безопасность' },
  { href: '/account/notifications/settings', label: 'Письма о событиях' },
] as const;

export function AccountNavigation() {
  const { user } = useAuth();
  const moderator = isModerator(user?.roles ?? []);
  const path = usePathname();
  const unread = useUnreadCounts();
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!window.matchMedia('(max-width: 63.99rem)').matches) return;
    navigation.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path]);
  return (
    <nav
      ref={navigation}
      className="account-navigation"
      aria-label="Разделы аккаунта"
    >
      {moderator && <WorkspaceNavigation />}
      {items.map((item) => {
        if (moderator && item.href === '/account/listings') return null;
        const active =
          path === item.href ||
          (item.href !== '/account' &&
            item.href !== '/account/notifications' &&
            path.startsWith(`${item.href}/`));
        const count = 'count' in item ? unread[item.count] : null;
        return (
          <Link
            key={item.href}
            prefetch={false}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            aria-label={
              count !== null && count > 0
                ? `${item.label}, непрочитанных: ${count}`
                : undefined
            }
          >
            <span>{item.label}</span>
            {count !== null && count > 0 && (
              <span className="account-nav-count" aria-hidden="true">
                {boundedUnread(count)}
              </span>
            )}
          </Link>
        );
      })}
      {!moderator && <WorkspaceNavigation />}
    </nav>
  );
}

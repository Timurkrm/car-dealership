import type { NotificationItem } from './engagement-client';

const listingPath = (item: NotificationItem) => {
  if (item.target?.kind !== 'LISTING') return null;
  if (item.type === 'MODERATION_RESULT')
    return `/account/listings/${item.target.id}`;
  if (
    item.type === 'FAVORITE_LISTING_STATUS_CHANGED' &&
    item.content.status === 'UNAVAILABLE'
  )
    return null;
  if (item.content.listingType === 'PART') return `/parts/${item.target.id}`;
  if (item.content.listingType === 'VEHICLE')
    return `/listings/${item.target.id}`;
  return null;
};

export function notificationPresentation(item: NotificationItem): {
  title: string;
  description: string;
  href: string | null;
  action: string;
} {
  if (item.type === 'NEW_MESSAGE')
    return {
      title: 'Новое сообщение',
      description:
        typeof item.content.senderPublicName === 'string'
          ? `Сообщение от ${item.content.senderPublicName}.`
          : 'Вам пришло новое сообщение.',
      href:
        item.target?.kind === 'CONVERSATION'
          ? `/account/messages/${item.target.id}`
          : null,
      action: 'Открыть диалог',
    };
  if (item.type === 'MODERATION_RESULT')
    return {
      title: 'Результат модерации',
      description:
        typeof item.content.message === 'string' && item.content.message
          ? item.content.message
          : item.content.status === 'PUBLISHED'
            ? 'Объявление опубликовано.'
            : item.content.status === 'REJECTED'
              ? 'Объявление отклонено. Проверьте данные и отправьте повторно.'
              : 'Статус объявления изменён.',
      href: listingPath(item),
      action: 'Открыть объявление',
    };
  if (item.type === 'ACCOUNT_STATUS_CHANGED')
    return {
      title: 'Статус аккаунта',
      description:
        item.content.accountStatus === 'ACTIVE'
          ? 'Доступ к аккаунту активен.'
          : 'Статус вашего аккаунта изменён.',
      href: null,
      action: '',
    };
  if (item.type === 'SAVED_SEARCH_MATCH')
    return {
      title: 'Новое по сохранённому поиску',
      description: 'Появилось подходящее объявление.',
      href: listingPath(item),
      action: 'Открыть объявление',
    };
  if (item.type === 'FAVORITE_LISTING_STATUS_CHANGED')
    return {
      title: 'Избранное объявление',
      description:
        item.content.status === 'SOLD'
          ? 'Избранное объявление продано.'
          : 'Избранное объявление больше недоступно.',
      href: listingPath(item),
      action: 'Открыть объявление',
    };
  return {
    title: 'Уведомление',
    description: 'Произошло событие в вашем аккаунте.',
    href: null,
    action: '',
  };
}

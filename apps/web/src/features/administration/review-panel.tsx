'use client';
import { useEffect, useState } from 'react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import type {
  LocalReview,
  ReviewRisk,
  ReviewState,
  ModerationListingDetail,
} from './workspace-types';
import type { WorkspaceApi } from './workspace-api';

const labels = {
  HIGH: 'Высокий риск',
  MEDIUM: 'Есть замечания',
  LOW: 'Низкий риск',
  UNKNOWN: 'Проверено частично',
};
const flags = {
  advance:
    'Возможно, продавец требует предоплату до осмотра. Проверьте условия бронирования.',
  paymentLink:
    'Возможен запрос оплаты по сторонней ссылке. Проверьте условия расчёта.',
  contradiction:
    'Год выпуска или пробег могут отличаться от указанных в характеристиках.',
  spam: 'Возможно, описание содержит постороннюю рекламу или запрещённое предложение.',
};
const verdicts = {
  MATCH: 'Похоже на заявленный товар',
  MISMATCH: 'Возможное несоответствие товару',
  IRRELEVANT: 'Похоже на постороннее изображение',
  UNCLEAR: 'Товар трудно распознать',
  UNAVAILABLE: 'Не удалось проверить',
};
export function ReviewBadge({
  state,
  risk,
}: {
  state: ReviewState;
  risk: ReviewRisk | null;
}) {
  const text =
    state === 'FAILED'
      ? 'Анализ недоступен'
      : state === 'RUNNING'
        ? 'Идёт проверка'
        : state === 'QUEUED'
          ? 'Ожидает проверки'
          : risk
            ? labels[risk]
            : 'Нет оценки';
  return (
    <Badge
      tone={
        risk === 'HIGH'
          ? 'danger'
          : risk === 'MEDIUM'
            ? 'warning'
            : risk === 'LOW'
              ? 'success'
              : 'neutral'
      }
    >
      ИИ · {text}
    </Badge>
  );
}
export function ReviewPanel({
  api,
  listing,
  initial,
  etag,
}: {
  api: WorkspaceApi;
  listing: ModerationListingDetail;
  initial: LocalReview;
  etag: string;
}) {
  const [review, setReview] = useState(initial);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const pending = review.state === 'RUNNING' || review.state === 'QUEUED';
  const id = listing.id;
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await api.listing(id, controller.signal);
        if (controller.signal.aborted) return;
        if (response.etag !== etag || !response.value.aiReview) {
          setError('Объявление изменилось. Обновите страницу.');
          return;
        }
        setError('');
        setReview(response.value.aiReview);
      } catch {
        if (!controller.signal.aborted)
          setError('Не удалось обновить анализ. Повторяем запрос.');
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void poll(), 5000);
    };
    timer = setTimeout(() => void poll(), 3000);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, id, etag, pending]);
  async function retry() {
    setSending(true);
    setError('');
    try {
      const next = await api.retryReview(listing.id, etag);
      setReview({ state: next.state, updatedAt: null, result: null });
    } catch {
      setError(
        'Не удалось запустить проверку. Обновите объявление и попробуйте ещё раз.',
      );
    } finally {
      setSending(false);
    }
  }
  const result = review.result;
  return (
    <section className="ai-review" aria-label="Анализ ИИ">
      <div className="ai-bar">
        <h2>Проверка с ИИ</h2>
        <span role="status">
          <ReviewBadge state={review.state} risk={result?.risk ?? null} />
        </span>
      </div>
      {pending && (
        <p>
          Локальная модель проверит текст и до трёх фотографий. Результат
          появится здесь автоматически.
        </p>
      )}
      {review.state === 'FAILED' && (
        <p>
          Не удалось получить оценку. Проверьте объявление вручную или повторите
          анализ после запуска модели.
        </p>
      )}
      {result && (
        <>
          <div className="ai-columns">
            <div>
              <h3>Текст объявления</h3>
              {result.explicitDeposit && (
                <p>
                  <strong>Правило проверки</strong> · В тексте есть прямая
                  просьба о внесении предоплаты. Проверьте условия сделки.
                </p>
              )}
              {result.flags === null ? (
                <p>Модель не смогла проверить текст.</p>
              ) : result.flags.length ? (
                <ul>
                  {result.flags.map((flag) => (
                    <li key={flag}>{flags[flag]}</li>
                  ))}
                </ul>
              ) : result.explicitDeposit ? null : (
                <p>В проверенном тексте модель не нашла признаков нарушения.</p>
              )}
              {result.truncated && (
                <p>Проверены первые 2 000 символов описания.</p>
              )}
            </div>
            <div>
              <h3>
                Фотографии ·{' '}
                {
                  result.photos.filter((p) => p.verdict !== 'UNAVAILABLE')
                    .length
                }{' '}
                из {listing.media.filter((i) => i.status === 'READY').length}
              </h3>
              {result.photos.map((photo) => {
                const index = listing.media.findIndex((m) => m.id === photo.id);
                return (
                  <p key={photo.id}>
                    <a href={'#photo-' + photo.id}>
                      {listing.media[index]?.isPrimary
                        ? 'Основное фото'
                        : 'Фото ' + (index + 1)}
                    </a>{' '}
                    · {verdicts[photo.verdict]}
                  </p>
                );
              })}
              {(result.more || !result.photos.length) && (
                <p>Остальные снимки проверьте вручную.</p>
              )}
            </div>
          </div>
          <p className="ai-note">
            {result.model} ·{' '}
            {review.updatedAt &&
              new Date(review.updatedAt).toLocaleString('ru-RU')}
          </p>
        </>
      )}
      <div className="ai-bar">
        <span>ИИ может ошибаться. Решение принимаете вы.</span>
        {!pending && (
          <Button
            variant="outline"
            loading={sending}
            onClick={() => void retry()}
          >
            Повторить анализ
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

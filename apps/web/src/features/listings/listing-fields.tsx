'use client';
import { useState } from 'react';
import { Checkbox, Input, Select, Textarea } from '../../components/ui/field';
import { CURRENCIES } from './listing-types';
import type { MarketplaceOwner } from './listing-types';
import { decimalFromMinor } from './listing-form-model';

/** Shared offer fields; subtype fields remain in their owning forms. */
export function ListingFields({
  initial,
  disabled,
  vehicle = false,
}: {
  initial?: MarketplaceOwner;
  disabled: boolean;
  vehicle?: boolean;
}) {
  const [hasLocation, setHasLocation] = useState(Boolean(initial?.location));
  const [hasPublicPoint, setHasPublicPoint] = useState(
    Boolean(initial?.location?.publicPoint),
  );
  const [currency, setCurrency] = useState(initial?.price.currency ?? 'RUB');
  const [city, setCity] = useState(initial?.location?.city ?? '');
  const [region, setRegion] = useState(initial?.location?.region ?? '');
  const [countryCode, setCountryCode] = useState(
    initial?.location?.countryCode ?? 'RU',
  );
  const [exactLatitude, setExactLatitude] = useState(
    String(initial?.location?.exactPoint.latitude ?? ''),
  );
  const [exactLongitude, setExactLongitude] = useState(
    String(initial?.location?.exactPoint.longitude ?? ''),
  );
  const [publicLatitude, setPublicLatitude] = useState(
    String(initial?.location?.publicPoint?.latitude ?? ''),
  );
  const [publicLongitude, setPublicLongitude] = useState(
    String(initial?.location?.publicPoint?.longitude ?? ''),
  );
  return (
    <>
      <fieldset disabled={disabled}>
        <legend>Описание объявления</legend>
        <Input
          name="title"
          label="Заголовок"
          required
          minLength={1}
          maxLength={200}
          defaultValue={initial?.title}
          hint="Коротко и понятно опишите предложение."
        />
        <Textarea
          name="description"
          label="Описание"
          maxLength={20000}
          rows={7}
          defaultValue={initial?.description ?? ''}
          hint="Для отправки на модерацию описание обязательно. Укажите состояние и важные особенности."
        />
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>Цена</legend>
        <div className="form-grid">
          <Input
            name="price"
            label="Цена за объявление"
            inputMode="decimal"
            required
            maxLength={22}
            defaultValue={
              initial
                ? decimalFromMinor(
                    initial.price.amountMinor,
                    initial.price.currency,
                  )
                : ''
            }
            hint={
              currency === 'JPY'
                ? 'Введите целое число иен.'
                : 'До двух знаков после запятой. Например, 125000,50.'
            }
          />
          <Select
            name="currency"
            label="Валюта"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </div>
        <p>
          Валюта не пересчитывает сумму. Перед сохранением проверьте введённую
          цену.
        </p>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>Местоположение</legend>
        <p>
          {vehicle
            ? 'Для отправки автомобиля на модерацию местоположение обязательно.'
            : 'Для запчасти местоположение необязательно.'}
        </p>
        <Checkbox
          name="hasLocation"
          label="Указать местоположение"
          checked={hasLocation}
          onChange={(event) => {
            setHasLocation(event.target.checked);
            if (!event.target.checked) setHasPublicPoint(false);
          }}
        />
        {hasLocation && (
          <>
            <div className="form-grid">
              <Input
                name="city"
                label="Город"
                required
                maxLength={120}
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
              <Input
                name="region"
                label="Регион (необязательно)"
                maxLength={120}
                value={region}
                onChange={(event) => setRegion(event.target.value)}
              />
              <Input
                name="countryCode"
                label="Код страны"
                required
                minLength={2}
                maxLength={2}
                value={countryCode}
                onChange={(event) => setCountryCode(event.target.value)}
                hint="Две буквы, например RU."
              />
            </div>
            <div className="seller-location-note">
              <strong>Точное местоположение видно только вам.</strong>{' '}
              Координаты используются для поиска рядом. Не указывайте адрес
              дома. Если публичную точку не задать, отметки на карте не будет.
            </div>
            <div className="form-grid">
              <Input
                name="latitude"
                label="Точная широта"
                type="number"
                required
                min={-90}
                max={90}
                step="any"
                value={exactLatitude}
                onChange={(event) => setExactLatitude(event.target.value)}
              />
              <Input
                name="longitude"
                label="Точная долгота"
                type="number"
                required
                min={-180}
                max={180}
                step="any"
                value={exactLongitude}
                onChange={(event) => setExactLongitude(event.target.value)}
              />
            </div>
            <Checkbox
              name="hasPublicPoint"
              label="Показывать отдельную публичную точку на карте"
              checked={hasPublicPoint}
              onChange={(event) => setHasPublicPoint(event.target.checked)}
            />
            {hasPublicPoint && (
              <div className="form-grid">
                <Input
                  name="publicLatitude"
                  label="Публичная широта"
                  type="number"
                  required
                  min={-90}
                  max={90}
                  step="any"
                  value={publicLatitude}
                  onChange={(event) => setPublicLatitude(event.target.value)}
                />
                <Input
                  name="publicLongitude"
                  label="Публичная долгота"
                  type="number"
                  required
                  min={-180}
                  max={180}
                  step="any"
                  value={publicLongitude}
                  onChange={(event) => setPublicLongitude(event.target.value)}
                />
              </div>
            )}
            <div className="seller-public-preview" role="note">
              <strong>Что увидит покупатель</strong>
              <p>
                {[city.trim(), region.trim(), countryCode.trim().toUpperCase()]
                  .filter(Boolean)
                  .join(', ') || 'Город пока не указан'}
              </p>
              <p>
                {hasPublicPoint
                  ? publicLatitude && publicLongitude
                    ? `Отдельная публичная точка: ${publicLatitude}, ${publicLongitude}`
                    : 'Укажите публичные координаты для отметки на карте.'
                  : 'Отметка на карте не показывается. Точные координаты не подставляются вместо публичной точки.'}
              </p>
            </div>
          </>
        )}
      </fieldset>
    </>
  );
}

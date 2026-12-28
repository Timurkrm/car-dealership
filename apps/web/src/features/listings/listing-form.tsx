'use client';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Input, Select } from '../../components/ui/field';
import type { ListingApi } from './listing-api';
import type { OwnerListing } from './listing-types';
import { SPEC_OPTIONS } from './listing-types';
import { formPayload, initialSelection } from './listing-form-model';
import { ListingFields } from './listing-fields';
import { CatalogSelects } from './catalog-selects';
import { VEHICLE_OPTION_LABELS as OPTION_LABELS } from './vehicle-labels';

const FIELD_LABELS: Record<string, string> = {
  bodyType: 'Кузов',
  fuelType: 'Топливо',
  transmission: 'Коробка передач',
  driveType: 'Привод',
  condition: 'Состояние',
  color: 'Цвет',
};
export function ListingForm({
  api,
  initial,
  disabled,
  onSave,
  onError,
  onDirtyChange,
}: {
  api: ListingApi;
  initial?: OwnerListing;
  disabled: boolean;
  onSave: (body: ReturnType<typeof formPayload>) => Promise<void>;
  onError: (error: unknown) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [selection, setSelection] = useState(() => initialSelection(initial));
  const [validation, setValidation] = useState('');
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    submitting.current = true;
    setValidation('');
    try {
      await onSave(formPayload(new FormData(event.currentTarget), selection));
    } catch (error) {
      onError(error);
    } finally {
      submitting.current = false;
    }
  }
  return (
    <form
      className="listing-form seller-form"
      onSubmit={submit}
      onChangeCapture={() => onDirtyChange?.(true)}
      onInvalidCapture={(event) =>
        setValidation(
          `Проверьте поле «${(event.target as HTMLInputElement).labels?.[0]?.textContent ?? 'обязательное поле'}».`,
        )
      }
      aria-busy={disabled}
    >
      {validation && (
        <p role="alert" className="seller-feedback">
          {validation}
        </p>
      )}
      <fieldset disabled={disabled}>
        <legend>Автомобиль</legend>
        <p>
          Выберите марку и модель. При смене марки зависимые поля сбрасываются.
        </p>
        <div className="form-grid">
          <CatalogSelects
            api={api}
            selection={selection}
            onChange={setSelection}
          />
        </div>
        <div className="form-grid">
          <Input
            name="year"
            label="Год выпуска"
            type="number"
            min={1886}
            max={2100}
            step={1}
            required
            defaultValue={initial?.vehicle.year}
          />
          <Input
            name="mileageKm"
            label="Пробег, км"
            type="number"
            min={0}
            max={2147483647}
            step={1}
            required
            defaultValue={initial?.vehicle.mileageKm}
          />
          {Object.entries(SPEC_OPTIONS).map(([key, options]) => (
            <Select
              key={key}
              name={key}
              label={FIELD_LABELS[key]}
              required={key !== 'color'}
              defaultValue={
                initial
                  ? String(
                      initial.vehicle[key as keyof typeof initial.vehicle] ??
                        '',
                    )
                  : ''
              }
            >
              <option value="">
                {key === 'color' ? 'Не указан' : 'Выберите'}
              </option>
              {options.map((option) => (
                <option key={option} value={option}>
                  {OPTION_LABELS[option] ?? option}
                </option>
              ))}
            </Select>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>Дополнительные характеристики</legend>
        <div className="form-grid">
          <Input
            name="enginePowerHp"
            label="Мощность, л. с. (необязательно)"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            defaultValue={initial?.vehicle.enginePowerHp ?? ''}
          />
          <Input
            name="engineDisplacementCc"
            label="Объём двигателя, см³ (необязательно)"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            defaultValue={initial?.vehicle.engineDisplacementCc ?? ''}
          />
          <Input
            name="vin"
            label="VIN (необязательно)"
            minLength={17}
            maxLength={17}
            autoCapitalize="characters"
            defaultValue={initial?.vehicle.vin ?? ''}
            hint="VIN виден только владельцу объявления и не публикуется."
          />
        </div>
      </fieldset>
      <ListingFields initial={initial} disabled={disabled} vehicle />
      <div className="seller-form-actions">
        <Button
          type="submit"
          loading={disabled}
          disabled={disabled || !selection.modelId}
        >
          {initial ? 'Сохранить изменения' : 'Создать черновик'}
        </Button>
        <p>
          {initial
            ? 'Сохраните изменения перед отправкой на модерацию.'
            : 'После создания можно добавить фотографии и отправить объявление на проверку.'}
        </p>
      </div>
    </form>
  );
}

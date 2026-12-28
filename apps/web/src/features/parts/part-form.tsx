'use client';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Input, Select } from '../../components/ui/field';
import type { ListingApi } from '../listings/listing-api';
import { ListingFields } from '../listings/listing-fields';
import { ListingError } from '../listings/listing-feedback';
import { useListingResource } from '../listings/listing-resource';
import { PART_CONDITIONS } from '../listings/listing-types';
import type {
  OwnerPartListing,
  FitmentMode,
  FitmentSelection,
  PartCategory,
} from '../listings/listing-types';
import type { PartApi } from './part-api';
import { FitmentEditor } from './fitment-editor';
import { partFormPayload } from './part-form-model';
import { PART_CONDITION_LABELS } from './part-labels';

export function categoryOptions(
  categories: PartCategory[],
): { item: PartCategory; depth: number }[] {
  const byParent = new Map<string | null, PartCategory[]>();
  for (const item of categories)
    byParent.set(item.parentId, [...(byParent.get(item.parentId) ?? []), item]);
  const visited = new Set<string>();
  const result: { item: PartCategory; depth: number }[] = [];
  function visit(parent: string | null, depth: number) {
    for (const item of byParent.get(parent) ?? []) {
      if (visited.has(item.id)) continue;
      visited.add(item.id);
      result.push({ item, depth });
      visit(item.id, depth + 1);
    }
  }
  visit(null, 0);
  for (const item of categories)
    if (!visited.has(item.id)) result.push({ item, depth: 0 });
  return result;
}

export function PartForm({
  api,
  vehicleApi,
  initial,
  disabled,
  onSave,
  onError,
  onDirtyChange,
}: {
  api: PartApi;
  vehicleApi: ListingApi;
  initial?: OwnerPartListing;
  disabled: boolean;
  onSave: (body: ReturnType<typeof partFormPayload>) => Promise<void>;
  onError: (error: unknown) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const categories = useListingResource(
    useCallback((signal: AbortSignal) => api.categories(signal), [api]),
  );
  const brands = useListingResource(
    useCallback((signal: AbortSignal) => api.brands(signal), [api]),
  );
  const orderedCategories = useMemo(
    () => categoryOptions(categories.value ?? []),
    [categories.value],
  );
  const [fitment, setFitment] = useState<{
    mode: FitmentMode;
    vehicles: FitmentSelection[];
  }>(() => ({
    mode: initial?.part.fitmentMode ?? 'UNIVERSAL',
    vehicles:
      initial?.part.fitments.map((row) => ({
        modelId: row.model.id,
        generationId: row.generation?.id ?? null,
        yearFrom: row.yearFrom,
        yearTo: row.yearTo,
      })) ?? [],
  }));
  const [categoryId, setCategoryId] = useState(initial?.part.category.id ?? '');
  const [brandId, setBrandId] = useState(initial?.part.brand?.id ?? '');
  const [validation, setValidation] = useState('');
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || submitting.current) return;
    submitting.current = true;
    setValidation('');
    try {
      await onSave(partFormPayload(new FormData(event.currentTarget), fitment));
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
      onChangeCapture={(event) => {
        if (!(
          event.target instanceof HTMLInputElement &&
          event.target.name === 'fitmentModeChoice'
        ))
          onDirtyChange?.(true);
      }}
      onInvalidCapture={(event) =>
        setValidation(
          `Проверьте поле «${(event.target as HTMLInputElement).labels?.[0]?.textContent ?? 'обязательное поле'}».`,
        )
      }
      aria-busy={disabled}
    >
      <ListingError error={categories.error || brands.error} />
      {validation && (
        <p role="alert" className="seller-feedback">
          {validation}
        </p>
      )}
      <fieldset disabled={disabled}>
        <legend>Запчасть</legend>
        <div className="form-grid">
          <Select
            name="categoryId"
            label="Категория"
            required
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            disabled={categories.loading || Boolean(categories.error)}
          >
            <option value="">Выберите категорию</option>
            {initial &&
              !categories.value?.some(
                (row) => row.id === initial.part.category.id,
              ) && (
                <option value={initial.part.category.id}>
                  {initial.part.category.name} (недоступна)
                </option>
              )}
            {orderedCategories.map(({ item, depth }) => (
              <option value={item.id} key={item.id}>
                {'— '.repeat(depth)}
                {item.name}
              </option>
            ))}
          </Select>
          <Select
            name="brandId"
            label="Бренд (необязательно)"
            value={brandId}
            onChange={(event) => setBrandId(event.target.value)}
            disabled={brands.loading || Boolean(brands.error)}
          >
            <option value="">Без бренда</option>
            {initial?.part.brand &&
              !brands.value?.some(
                (row) => row.id === initial.part.brand?.id,
              ) && (
                <option value={initial.part.brand.id}>
                  {initial.part.brand.name} (недоступен)
                </option>
              )}
            {brands.value?.map((row) => (
              <option value={row.id} key={row.id}>
                {row.name}
              </option>
            ))}
          </Select>
          <Input
            name="name"
            label="Название запчасти"
            required
            minLength={1}
            maxLength={200}
            defaultValue={initial?.part.name}
          />
          <Select
            name="condition"
            label="Состояние"
            defaultValue={initial?.part.condition ?? 'USED'}
          >
            {PART_CONDITIONS.map((row) => (
              <option key={row} value={row}>
                {PART_CONDITION_LABELS[row]}
              </option>
            ))}
          </Select>
          <Input
            name="quantityAvailable"
            label="Количество"
            type="number"
            min={1}
            max={1000000}
            step={1}
            required
            defaultValue={initial?.part.quantityAvailable ?? 1}
            hint="Цена указывается за одну единицу."
          />
        </div>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>Номера детали</legend>
        <p>
          Укажите номера с упаковки или детали, если они известны. Совместимость
          заявляет продавец.
        </p>
        <div className="form-grid">
          <Input
            name="manufacturerPartNumber"
            label="Номер производителя (необязательно)"
            maxLength={100}
            defaultValue={initial?.part.manufacturerPartNumber ?? ''}
          />
          <Input
            name="oemNumber"
            label="OEM номер (необязательно)"
            maxLength={100}
            defaultValue={initial?.part.oemNumber ?? ''}
          />
        </div>
      </fieldset>
      <FitmentEditor
        api={vehicleApi}
        initialLabels={initial?.part.fitments.map((row) =>
          [
            row.make.name,
            row.model.name,
            row.generation?.name ?? 'все поколения',
          ].join(' '),
        )}
        value={fitment}
        onChange={(next) => {
          setFitment(next);
          onDirtyChange?.(true);
        }}
        onError={onError}
        disabled={disabled}
      />
      <ListingFields initial={initial} disabled={disabled} />
      <div className="seller-form-actions">
        <Button
          type="submit"
          loading={disabled}
          disabled={
            disabled ||
            categories.loading ||
            brands.loading ||
            Boolean(categories.error || brands.error)
          }
        >
          {initial ? 'Сохранить изменения' : 'Создать черновик'}
        </Button>
        <p>
          {initial
            ? 'Сохраните изменения перед отправкой на модерацию.'
            : 'После создания добавьте фотографии и отправьте объявление на проверку.'}
        </p>
      </div>
    </form>
  );
}

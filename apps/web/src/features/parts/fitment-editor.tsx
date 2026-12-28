'use client';
import { useRef, useState } from 'react';
import { ConfirmationDialog } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Radio } from '../../components/ui/field';
import type { ListingApi } from '../listings/listing-api';
import { CatalogSelects } from '../listings/catalog-selects';
import type { FitmentMode, FitmentSelection } from '../listings/listing-types';
import { addFitment, changeFitmentMode } from './part-form-model';
export function FitmentEditor({
  api,
  value,
  onChange,
  onError,
  initialLabels = [],
  disabled = false,
}: {
  api: ListingApi;
  value: { mode: FitmentMode; vehicles: FitmentSelection[] };
  onChange: (value: {
    mode: FitmentMode;
    vehicles: FitmentSelection[];
  }) => void;
  onError: (error: unknown) => void;
  initialLabels?: string[];
  disabled?: boolean;
}) {
  const [selection, setSelection] = useState({
    makeId: '',
    modelId: '',
    generationId: '',
  });
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');
  const [selectionLabel, setSelectionLabel] = useState('');
  const [labels, setLabels] = useState(initialLabels);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);
  const modeRef = useRef<HTMLInputElement>(null);
  function chooseMode(mode: FitmentMode) {
    if (mode === 'UNIVERSAL' && value.vehicles.length) {
      setConfirmDiscard(true);
      return;
    }
    onChange(changeFitmentMode(value, mode, true));
    if (mode === 'UNIVERSAL') setLabels([]);
  }
  return (
    <>
      <fieldset disabled={disabled}>
        <legend>Совместимость</legend>
        <fieldset className="seller-choice-group">
          <legend>Тип совместимости</legend>
          <Radio
            ref={modeRef}
            name="fitmentModeChoice"
            label="Универсальная"
            value="UNIVERSAL"
            checked={value.mode === 'UNIVERSAL'}
            onChange={() => chooseMode('UNIVERSAL')}
          />
          <Radio
            name="fitmentModeChoice"
            label="Для определённых автомобилей"
            value="VEHICLE_SPECIFIC"
            checked={value.mode === 'VEHICLE_SPECIFIC'}
            onChange={() => chooseMode('VEHICLE_SPECIFIC')}
          />
        </fieldset>
        {value.mode === 'VEHICLE_SPECIFIC' && (
          <>
            <div className="form-grid">
              <CatalogSelects
                api={api}
                selection={selection}
                onChange={setSelection}
                onLabelChange={setSelectionLabel}
                required={false}
              />
              <label>
                Год от (необязательно)
                <input
                  type="number"
                  min={1886}
                  max={2100}
                  value={yearFrom}
                  onChange={(event) => setYearFrom(event.target.value)}
                />
              </label>
              <label>
                Год до (необязательно)
                <input
                  type="number"
                  min={1886}
                  max={2100}
                  value={yearTo}
                  onChange={(event) => setYearTo(event.target.value)}
                />
              </label>
            </div>
            <Button
              type="button"
              disabled={!selection.modelId || value.vehicles.length >= 50}
              onClick={() => {
                try {
                  onChange({
                    mode: value.mode,
                    vehicles: addFitment(value.vehicles, {
                      modelId: selection.modelId,
                      generationId: selection.generationId || null,
                      yearFrom: yearFrom ? Number(yearFrom) : null,
                      yearTo: yearTo ? Number(yearTo) : null,
                    }),
                  });
                  onError(null);
                  setLabels((previous) => [...previous, selectionLabel]);
                } catch (error) {
                  onError(error);
                }
              }}
            >
              Добавить автомобиль
            </Button>
            <p>
              Без поколения: все поколения модели в указанные годы. Для
              модерации добавьте хотя бы один автомобиль. Не более 50 вариантов.
            </p>
            <ul className="seller-fitments">
              {value.vehicles.map((row, index) => (
                <li key={index}>
                  {labels[index] ?? 'Автомобиль'}; {row.yearFrom ?? 'любой год'}{' '}
                  — {row.yearTo ?? 'любой год'}{' '}
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setConfirmRemove(index)}
                  >
                    Удалить вариант {index + 1}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </fieldset>
      <ConfirmationDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          onChange(changeFitmentMode(value, 'UNIVERSAL', true));
          setLabels([]);
          setConfirmDiscard(false);
        }}
        title="Удалить выбранную совместимость?"
        description="Все добавленные варианты автомобилей будут удалены. Это изменение вступит в силу после сохранения объявления."
        confirmLabel="Удалить варианты"
        returnFocusRef={modeRef}
      />
      <ConfirmationDialog
        open={confirmRemove !== null}
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => {
          if (confirmRemove === null) return;
          onChange({
            ...value,
            vehicles: value.vehicles.filter(
              (_, position) => position !== confirmRemove,
            ),
          });
          setLabels((previous) =>
            previous.filter((_, position) => position !== confirmRemove),
          );
          setConfirmRemove(null);
        }}
        title="Удалить вариант совместимости?"
        description="Этот вариант исчезнет из черновика после сохранения объявления."
        confirmLabel="Удалить вариант"
      />
    </>
  );
}

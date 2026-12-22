"use client";

import {
  startTransition,
  useActionState,
  useId,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { addToCartFormAction } from "@/app/(store)/actions/cart";
import {
  addToCartButtonState,
  addToCartStatus,
  describeQuantity,
  isColorChoiceLocked,
  lockedColorsNotice,
  MAX_QUANTITY,
  MIN_QUANTITY,
  normalizeQuantity,
  stepQuantity,
  type AddToCartFormState,
} from "@/lib/add-to-cart";
import { formatPrice } from "@/lib/money";
import type { ProductVariantDetail } from "@/lib/services/product";
import {
  describeSelection,
  initialSelection,
  selectColor,
  selectSize,
} from "@/lib/variant-selection";

type VariantPickerProps = {
  variants: ProductVariantDetail[];
  /** Lowest variant price in kuruş, shown until a variant is selected. */
  priceFrom: number;
};

const optionClass =
  "flex min-w-12 cursor-pointer flex-col items-center rounded-md border border-zinc-300 px-3 py-2 text-sm " +
  "peer-checked:border-zinc-900 peer-checked:bg-zinc-900 peer-checked:text-white " +
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-zinc-900 " +
  "peer-disabled:cursor-not-allowed peer-disabled:opacity-40";

const stepperClass =
  "flex size-10 cursor-pointer first:rounded-l-md last:rounded-r-md items-center justify-center text-lg hover:bg-zinc-100 active:bg-zinc-200 " +
  "disabled:cursor-not-allowed disabled:text-zinc-300 disabled:hover:bg-transparent disabled:active:bg-transparent " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900";

const initialState: AddToCartFormState = null;

const subscribeToNothing = () => () => {};

/** False while the page is server HTML (or still hydrating), true once React runs in the browser. */
function useIsInteractive(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

export function VariantPicker({ variants, priceFrom }: VariantPickerProps) {
  const groupName = useId();
  const quantityId = useId();
  const hintId = useId();
  const interactive = useIsInteractive();
  const [selection, setSelection] = useState(() => initialSelection(variants));
  const [quantityText, setQuantityText] = useState(String(MIN_QUANTITY));
  const [state, formAction, pending] = useActionState(addToCartFormAction, initialState);
  // The result belongs to what was submitted; it is hidden once the choice changes.
  const [statusStale, setStatusStale] = useState(false);
  const { colors, sizes, selected, price, isStartingPrice, stock } = describeSelection(
    variants,
    priceFrom,
    selection,
  );

  if (variants.length === 0) {
    return (
      <div>
        <p className="text-2xl font-semibold">{formatPrice(price)}</p>
        <p className="mt-2 text-sm text-zinc-500">Tükendi</p>
      </div>
    );
  }

  const quantity = describeQuantity(quantityText);
  const button = addToCartButtonState({ stock, pending, interactive });
  const status = addToCartStatus(state, { pending, stale: statusStale });

  // Once hydrated, the action is dispatched here rather than through the form's
  // own action: React resets a form after its action runs, which would clear
  // the controlled color and size radios. Without JavaScript the form posts to
  // the same action and the page comes back with its result.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    setStatusStale(false);
    startTransition(() => formAction(formData));
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} className="space-y-6">
      <div>
        {isStartingPrice ? <p className="text-xs text-zinc-500">Başlangıç fiyatı</p> : null}
        <p className="text-2xl font-semibold">{formatPrice(price)}</p>
      </div>

      <fieldset>
        <legend className="text-sm font-medium">
          Renk
          {selection.color ? (
            <span className="font-normal text-zinc-500">: {selection.color}</span>
          ) : null}
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {colors.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name={`${groupName}-color`}
                value={option}
                checked={option === selection.color}
                disabled={isColorChoiceLocked({
                  interactive,
                  isSelected: option === selection.color,
                })}
                onChange={() => {
                  setSelection(selectColor(variants, selection, option));
                  setStatusStale(true);
                }}
                className="peer sr-only"
              />
              <span className={optionClass}>{option}</span>
            </label>
          ))}
        </div>
        {colors.length > 1 && selection.color ? (
          <noscript>
            <p className="mt-2 text-sm text-zinc-600">{lockedColorsNotice(selection.color)}</p>
          </noscript>
        ) : null}
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Beden</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {sizes.map((variant) => (
            <label key={variant.sku}>
              <input
                type="radio"
                name="sku"
                value={variant.sku}
                required
                checked={variant.sku === selected?.sku}
                onChange={() => {
                  setSelection(selectSize(variants, selection, variant.sku));
                  setStatusStale(true);
                }}
                className="peer sr-only"
              />
              <span
                className={`${optionClass} ${variant.inStock ? "" : "border-dashed text-zinc-500"}`}
              >
                <span className={variant.inStock ? "" : "line-through"}>{variant.size}</span>
                {variant.inStock ? null : <span className="text-xs">Tükendi</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <p role="status" className="text-sm">
        {stock === "unknown" ? (
          <span className="text-zinc-500">Stok durumunu görmek için beden seçin.</span>
        ) : stock === "in-stock" ? (
          <span className="font-medium text-emerald-700">Stokta</span>
        ) : (
          <span className="font-medium text-red-700">Tükendi</span>
        )}
      </p>

      <div>
        <label htmlFor={quantityId} className="text-sm font-medium">
          Adet
        </label>
        <div className="mt-2 inline-flex items-center rounded-md border border-zinc-300">
          <button
            type="button"
            aria-label="Adedi azalt"
            aria-controls={quantityId}
            disabled={!interactive || !quantity.canDecrease}
            onClick={() => setQuantityText(String(stepQuantity(quantityText, -1)))}
            className={stepperClass}
          >
            −
          </button>
          <input
            id={quantityId}
            type="number"
            name="quantity"
            inputMode="numeric"
            min={MIN_QUANTITY}
            max={MAX_QUANTITY}
            step={1}
            required
            value={quantityText}
            onChange={(event) => setQuantityText(event.target.value)}
            onBlur={() => setQuantityText(String(normalizeQuantity(quantityText)))}
            className="h-10 w-14 border-x border-zinc-300 text-center text-sm [appearance:textfield] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button"
            aria-label="Adedi artır"
            aria-controls={quantityId}
            disabled={!interactive || !quantity.canIncrease}
            onClick={() => setQuantityText(String(stepQuantity(quantityText, 1)))}
            className={stepperClass}
          >
            +
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <button
          type="submit"
          disabled={button.disabled}
          aria-describedby={button.hint ? hintId : undefined}
          className="w-full cursor-pointer rounded-md bg-zinc-900 px-4 py-3 text-sm font-medium text-white hover:bg-zinc-700 active:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600"
        >
          {button.label}
        </button>
        {button.hint ? (
          <p id={hintId} className="text-sm text-zinc-600">
            {button.hint}
          </p>
        ) : null}
        <p
          role="status"
          className={`text-sm ${status?.tone === "error" ? "text-red-700" : "text-emerald-700"}`}
        >
          {status?.text}
        </p>
      </div>
    </form>
  );
}

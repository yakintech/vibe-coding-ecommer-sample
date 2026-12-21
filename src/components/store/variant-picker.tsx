"use client";

import { useId, useState } from "react";
import { formatPrice } from "@/lib/money";
import type { ProductVariantDetail } from "@/lib/services/product";

type VariantPickerProps = {
  variants: ProductVariantDetail[];
  /** Lowest variant price in kuruş, shown until a variant is selected. */
  priceFrom: number;
};

const optionClass =
  "flex min-w-12 cursor-pointer flex-col items-center rounded-md border border-zinc-300 px-3 py-2 text-sm " +
  "peer-checked:border-zinc-900 peer-checked:bg-zinc-900 peer-checked:text-white " +
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-zinc-900";

export function VariantPicker({ variants, priceFrom }: VariantPickerProps) {
  const groupName = useId();
  const colors = [...new Set(variants.map((variant) => variant.color))];

  // Start on the first color that can actually be bought.
  const [color, setColor] = useState(
    () => (variants.find((variant) => variant.inStock) ?? variants[0])?.color ?? null,
  );
  const [sku, setSku] = useState<string | null>(null);

  const sizes = variants.filter((variant) => variant.color === color);
  const selected = sizes.find((variant) => variant.sku === sku) ?? null;
  const pricesVary = variants.some((variant) => variant.price !== priceFrom);

  function selectColor(nextColor: string) {
    // Keep the chosen size when the new color also comes in it.
    const sameSize = variants.find(
      (variant) => variant.color === nextColor && variant.size === selected?.size,
    );
    setColor(nextColor);
    setSku(sameSize?.sku ?? null);
  }

  if (variants.length === 0) {
    return (
      <div>
        <p className="text-2xl font-semibold">{formatPrice(priceFrom)}</p>
        <p className="mt-2 text-sm text-zinc-500">Tükendi</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        {!selected && pricesVary ? (
          <p className="text-xs text-zinc-500">Başlangıç fiyatı</p>
        ) : null}
        <p className="text-2xl font-semibold">{formatPrice(selected?.price ?? priceFrom)}</p>
      </div>

      <fieldset>
        <legend className="text-sm font-medium">
          Renk{color ? <span className="font-normal text-zinc-500">: {color}</span> : null}
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {colors.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name={`${groupName}-color`}
                value={option}
                checked={option === color}
                onChange={() => selectColor(option)}
                className="peer sr-only"
              />
              <span className={optionClass}>{option}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Beden</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {sizes.map((variant) => (
            <label key={variant.sku}>
              <input
                type="radio"
                name={`${groupName}-size`}
                value={variant.sku}
                checked={variant.sku === sku}
                onChange={() => setSku(variant.sku)}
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
        {selected === null ? (
          <span className="text-zinc-500">Stok durumunu görmek için beden seçin.</span>
        ) : selected.inStock ? (
          <span className="font-medium text-emerald-700">Stokta</span>
        ) : (
          <span className="font-medium text-red-700">Tükendi</span>
        )}
      </p>
    </div>
  );
}

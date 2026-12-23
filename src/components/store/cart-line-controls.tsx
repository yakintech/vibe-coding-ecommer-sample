"use client";

import { useActionState, useId, useState, type FormEvent } from "react";
import {
  removeCartLineFormAction,
  setCartLineQuantityFormAction,
} from "@/app/(store)/actions/cart";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TrashIcon } from "@/components/ui/icons";
import { Select } from "@/components/ui/select";
import type { CartLineFormState } from "@/lib/cart";
import {
  cartLineStatusMessage,
  type CartLineControlLabels,
  type CartLineSubmission,
} from "@/lib/cart-page";

type CartLineControlsProps = {
  sku: string;
  /** Preselected quantity; omitted for a line whose quantity cannot be changed. */
  quantity: number | null;
  quantityOptions: number[];
  labels: CartLineControlLabels;
};

const initialState: CartLineFormState = null;

/**
 * A cart line's quantity form and "Kaldır" form. Both post only the line's
 * SKU (and the new quantity); the cart comes from the cookie on the server.
 * Without JavaScript the forms post to the same actions and the page comes
 * back with the result. While either request is in flight both are disabled.
 */
export function CartLineControls({ sku, quantity, quantityOptions, labels }: CartLineControlsProps) {
  const quantityId = useId();
  const [quantityState, quantityAction, quantityPending] = useActionState(
    setCartLineQuantityFormAction,
    initialState,
  );
  const [removeState, removeAction, removePending] = useActionState(
    removeCartLineFormAction,
    initialState,
  );
  const [last, setLast] = useState<CartLineSubmission | null>(null);
  const pending = quantityPending || removePending;
  const message = cartLineStatusMessage({ quantityState, removeState, last, pending });

  function track(submission: CartLineSubmission) {
    return (event: FormEvent<HTMLFormElement>) => {
      // A second click before the first answer would only find the line gone.
      if (pending) {
        event.preventDefault();
        return;
      }
      setLast(submission);
    };
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end gap-3">
        {quantity !== null ? (
          <form action={quantityAction} onSubmit={track("quantity")} className="flex items-end gap-2">
            <input type="hidden" name="sku" value={sku} />
            <div>
              <label htmlFor={quantityId} className="text-sm font-medium">
                Adet
              </label>
              <Select
                // Remount on a new quantity so the picker shows what the cart now holds.
                key={quantity}
                id={quantityId}
                name="quantity"
                aria-label={labels.quantity}
                defaultValue={quantity}
                disabled={pending}
                className="mt-1 w-20 tabular-nums"
              >
                {quantityOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary" aria-label={labels.update} disabled={pending}>
              Güncelle
            </Button>
          </form>
        ) : null}
        <form action={removeAction} onSubmit={track("remove")} className="ml-auto">
          <input type="hidden" name="sku" value={sku} />
          <Button type="submit" variant="ghost" aria-label={labels.remove} disabled={pending}>
            <TrashIcon />
            Kaldır
          </Button>
        </form>
      </div>
      {/* Always rendered so screen readers announce the text when it changes. */}
      <div role="status">
        {message !== null ? (
          <Alert tone={message.tone === "error" ? "danger" : "success"} live={false} className="mt-3">
            {message.text}
          </Alert>
        ) : null}
      </div>
    </div>
  );
}

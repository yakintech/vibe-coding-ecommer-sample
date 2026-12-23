import { Button } from "@/components/ui/button";
import { SearchIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/text-field";
import { SEARCH_PARAM, SEARCH_PATH, SEARCH_QUERY_MAX_LENGTH } from "@/lib/search-page";
import { cn } from "@/lib/ui";

type SearchFormProps = {
  /** Unique per page: ties the label to the input. */
  id: string;
  /** Names the search landmark and labels the input. */
  label: string;
  /** Shows the label above the input instead of only to screen readers. */
  showLabel?: boolean;
  defaultValue?: string;
  className?: string;
};

/**
 * Product search as a plain GET form to `/ara?q=`. Works without JavaScript;
 * the text is checked on the search page, not here.
 */
export function SearchForm({ id, label, showLabel = false, defaultValue, className }: SearchFormProps) {
  return (
    <form action={SEARCH_PATH} method="get" role="search" aria-label={label} className={className}>
      <label htmlFor={id} className={showLabel ? "text-sm font-medium" : "sr-only"}>
        {label}
      </label>
      <div className={cn("flex gap-2", showLabel && "mt-2")}>
        <Input
          id={id}
          type="search"
          name={SEARCH_PARAM}
          maxLength={SEARCH_QUERY_MAX_LENGTH}
          defaultValue={defaultValue}
          placeholder="Ürün adı yazın"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="secondary" aria-label="Ara">
          <SearchIcon />
        </Button>
      </div>
    </form>
  );
}

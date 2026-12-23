import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import type { Category } from "@/lib/catalog";
import {
  CATEGORY_SORT_OPTIONS,
  categorySortHref,
  parseCategorySort,
  SORT_PARAM,
  type CategorySortValue,
} from "@/lib/category-page";

const headingId = "category-sort-heading";

type SortLinksProps = {
  category: Category;
  /** `null` while the request's sort is not known yet: no option is marked. */
  current: CategorySortValue | null;
};

function SortLinks({ category, current }: SortLinksProps) {
  return (
    <nav aria-labelledby={headingId} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <p id={headingId} className="text-sm text-muted">
        Sırala
      </p>
      <ul className="flex flex-wrap gap-2">
        {CATEGORY_SORT_OPTIONS.map((option) => {
          const selected = option.value === current;
          return (
            <li key={option.value}>
              <Link
                href={categorySortHref(category, option.value)}
                aria-current={selected ? "page" : undefined}
                className={buttonClass({ variant: selected ? "primary" : "secondary" })}
              >
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type CategorySortProps = {
  category: Category;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Sort choices as plain links, so sorting works without JavaScript. */
export async function CategorySort({ category, searchParams }: CategorySortProps) {
  const current = parseCategorySort((await searchParams)[SORT_PARAM]);
  return <SortLinks category={category} current={current} />;
}

/** Same links with nothing marked, shown until the request's sort is read. */
export function CategorySortFallback({ category }: { category: Category }) {
  return <SortLinks category={category} current={null} />;
}

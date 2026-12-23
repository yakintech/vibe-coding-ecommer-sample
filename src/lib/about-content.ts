import { CATEGORIES, SIZES_BY_CATEGORY } from "@/lib/catalog";

/**
 * Text of the about page (`/hakkimizda`). Fixed in code on purpose: no model,
 * no seed, no service, so the page is fully static and the build needs no
 * database. Editing it from an admin panel would be a separate piece of work.
 */

export const ABOUT_TITLE = "Hakkımızda";

/** Used as the page's meta description. */
export const ABOUT_DESCRIPTION =
  "Tişört ve çorap üzerine kurulu küçük bir mağazayız. Hikayemizi ve değerlerimizi okuyun.";

export const ABOUT_INTRO =
  "Sade, rahat ve uzun ömürlü tişörtler ile çoraplar satan küçük bir ekibiz. Az ama iyi ürün sunmayı seviyoruz.";

export type AboutSection = {
  /** Stable key; also used for the heading's element id. */
  id: string;
  title: string;
  paragraphs: readonly string[];
};

export const ABOUT_SECTIONS: readonly AboutSection[] = [
  {
    id: "hikayemiz",
    title: "Hikayemiz",
    paragraphs: [
      "Her gün giymek istediğimiz basit bir tişörtü bulmakta zorlanınca kendi mağazamızı açmaya karar verdik.",
      "Bugün de aynı fikirle çalışıyoruz: her şeyle uyan renkler, rahat kesimler ve yıkandıkça formunu koruyan kumaşlar.",
    ],
  },
  {
    id: "degerlerimiz",
    title: "Değerlerimiz",
    paragraphs: [
      "Az ama iyi: Koleksiyonumuzu küçük tutuyor, her ürünü kendimiz deniyoruz.",
      "Açıklık: Fiyatı, bedeni ve stok durumunu sayfada olduğu gibi gösteriyoruz.",
      "Rahatlık: Tişörtten çoraba kadar önceliğimiz gün boyu rahat etmeniz.",
    ],
  },
];

export type AboutFigure = {
  /** Stable key for rendering. */
  id: string;
  value: string;
  label: string;
};

/** Short figures under the story. Derived from the catalog, so they stay true. */
export const ABOUT_FIGURES: readonly AboutFigure[] = [
  { id: "categories", value: String(CATEGORIES.length), label: "ürün kategorisi" },
  { id: "tshirt-sizes", value: String(SIZES_BY_CATEGORY.tshirt.length), label: "tişört bedeni" },
  { id: "sock-sizes", value: String(SIZES_BY_CATEGORY.socks.length), label: "çorap numara aralığı" },
];

export type AboutImage = {
  /** Site-relative path under `public/`; no remote host. */
  src: string;
  alt: string;
  width: number;
  height: number;
};

/** Illustration drawn in the design token colors; lives in `public/images/about/`. */
export const ABOUT_IMAGE: AboutImage = {
  src: "/images/about/hikayemiz.png",
  alt: "Mor bir tişört, üst üste katlanmış üç tişört ve çizgili iki çorabın düz renkli çizimi",
  width: 1200,
  height: 800,
};

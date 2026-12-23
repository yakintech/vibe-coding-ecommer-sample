/**
 * Text of the legal pages. Fixed in code on purpose: no model, no seed, no
 * service, so the pages are fully static and the build needs no database.
 * The text is a demo and must be replaced with real legal text before use.
 */

/** Shown on every legal page. */
export const LEGAL_DEMO_NOTICE =
  "Bu metin örnek/demo amaçlıdır; gerçek kullanımdan önce hukuki metinle değiştirilmelidir.";

export type LegalSection = {
  /** Stable key; also used for the heading's element id. */
  id: string;
  title: string;
  paragraphs: readonly string[];
};

export type LegalPage = {
  /** Site-relative address, e.g. `/kvkk`. */
  path: string;
  title: string;
  /** Used as the page's meta description. */
  description: string;
  sections: readonly LegalSection[];
};

export const KVKK_PATH = "/kvkk";
export const DISTANCE_SALES_PATH = "/mesafeli-satis-sozlesmesi";
export const PRE_INFORMATION_PATH = "/on-bilgilendirme";
export const RETURNS_PATH = "/iade-ve-degisim";

export const LEGAL_PAGES: readonly LegalPage[] = [
  {
    path: KVKK_PATH,
    title: "KVKK Aydınlatma Metni",
    description:
      "6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında kişisel verilerinizin nasıl işlendiğini açıklayan örnek aydınlatma metni.",
    sections: [
      {
        id: "veri-sorumlusu",
        title: "Veri sorumlusu",
        paragraphs: [
          "Kişisel verileriniz, veri sorumlusu sıfatıyla [Şirket unvanı] tarafından 6698 sayılı Kişisel Verilerin Korunması Kanunu'na uygun olarak işlenir.",
          "Veri sorumlusuna [İletişim adresi] üzerinden ulaşabilirsiniz.",
        ],
      },
      {
        id: "islenen-veriler",
        title: "İşlenen veriler ve amaçlar",
        paragraphs: [
          "Ad, soyad, teslimat ve fatura adresi, telefon ve e-posta bilgileriniz; siparişinizi almak, ürünü teslim etmek, faturalamak ve sizinle iletişim kurmak amacıyla işlenir.",
          "Kart bilgileriniz sunucularımızda saklanmaz; ödeme, ödeme sağlayıcısının ortamında alınır.",
        ],
      },
      {
        id: "aktarim",
        title: "Verilerin aktarımı",
        paragraphs: [
          "Verileriniz yalnızca siparişin yerine getirilmesi için gerekli olduğu ölçüde kargo, ödeme ve yasal yükümlülük kapsamındaki kurumlarla paylaşılır.",
        ],
      },
      {
        id: "haklariniz",
        title: "Haklarınız",
        paragraphs: [
          "Kanun'un 11. maddesi uyarınca verilerinizin işlenip işlenmediğini öğrenme, düzeltilmesini veya silinmesini isteme ve işlemeye itiraz etme haklarına sahipsiniz.",
          "Başvurularınızı [İletişim adresi] üzerinden iletebilirsiniz.",
        ],
      },
    ],
  },
  {
    path: DISTANCE_SALES_PATH,
    title: "Mesafeli Satış Sözleşmesi",
    description:
      "Sitemizden yapılan alışverişlere uygulanan mesafeli satış sözleşmesinin örnek metni.",
    sections: [
      {
        id: "taraflar",
        title: "Taraflar",
        paragraphs: [
          "Satıcı: [Şirket unvanı], [Adres], [Vergi dairesi ve numarası].",
          "Alıcı: Sitede sipariş veren kişi. Alıcının bilgileri sipariş sırasında girilen bilgilerdir.",
        ],
      },
      {
        id: "konu",
        title: "Sözleşmenin konusu",
        paragraphs: [
          "Sözleşme, alıcının sitede sipariş verdiği ürünlerin satışı ve teslimi ile tarafların hak ve yükümlülüklerini düzenler.",
        ],
      },
      {
        id: "teslimat",
        title: "Teslimat",
        paragraphs: [
          "Ürünler, sipariş onayından sonra alıcının bildirdiği adrese kargo ile teslim edilir. Teslim süresi sipariş sayfasında belirtilir.",
          "Teslimat sırasında paket hasarlıysa tutanak tutturulmalıdır.",
        ],
      },
      {
        id: "cayma",
        title: "Cayma hakkı",
        paragraphs: [
          "Alıcı, ürünün tesliminden itibaren 14 gün içinde gerekçe göstermeden sözleşmeden cayma hakkına sahiptir. Ayrıntılar İade ve Değişim Koşulları sayfasındadır.",
        ],
      },
      {
        id: "uyusmazlik",
        title: "Uyuşmazlıklar",
        paragraphs: [
          "Uyuşmazlıklarda tüketici hakem heyetleri ve tüketici mahkemeleri yetkilidir.",
        ],
      },
    ],
  },
  {
    path: PRE_INFORMATION_PATH,
    title: "Ön Bilgilendirme Formu",
    description:
      "Sipariş vermeden önce alıcıya sunulan ön bilgilendirme formunun örnek metni.",
    sections: [
      {
        id: "satici",
        title: "Satıcı bilgileri",
        paragraphs: [
          "Unvan: [Şirket unvanı]. Adres: [Adres]. E-posta: [E-posta adresi]. Telefon: [Telefon numarası].",
        ],
      },
      {
        id: "urun-ve-fiyat",
        title: "Ürün ve fiyat",
        paragraphs: [
          "Ürünün temel nitelikleri, vergiler dahil satış fiyatı ve varsa kargo ücreti sipariş özetinde gösterilir. Fiyatlar Türk lirasıdır.",
        ],
      },
      {
        id: "odeme-ve-teslimat",
        title: "Ödeme ve teslimat",
        paragraphs: [
          "Ödeme yöntemi ve teslimat bilgileri sipariş sırasında seçilir. Teslimat süresi, siparişin onaylanmasından sonra başlar.",
        ],
      },
      {
        id: "cayma-hakki",
        title: "Cayma hakkı",
        paragraphs: [
          "Alıcı, teslimden itibaren 14 gün içinde cayma hakkını kullanabilir. Cayma bildirimi [İletişim adresi] üzerinden yapılır.",
        ],
      },
    ],
  },
  {
    path: RETURNS_PATH,
    title: "İade ve Değişim Koşulları",
    description:
      "Ürün iadesi ve değişimi için süreleri ve koşulları anlatan örnek metin.",
    sections: [
      {
        id: "iade-suresi",
        title: "İade süresi",
        paragraphs: [
          "Ürünü teslim aldığınız tarihten itibaren 14 gün içinde iade edebilirsiniz.",
        ],
      },
      {
        id: "kosullar",
        title: "İade koşulları",
        paragraphs: [
          "Ürün kullanılmamış, yıkanmamış ve etiketi üzerinde olmalıdır. Ürün, orijinal ambalajıyla gönderilmelidir.",
          "Hijyen nedeniyle çoraplarda ambalajı açılmış ürünler iade alınmayabilir.",
        ],
      },
      {
        id: "degisim",
        title: "Beden ve renk değişimi",
        paragraphs: [
          "Beden veya renk değişimi, istenen varyantın stokta olması koşuluyla yapılır. Stokta yoksa iade seçeneği sunulur.",
        ],
      },
      {
        id: "geri-odeme",
        title: "Geri ödeme",
        paragraphs: [
          "İade edilen ürün tarafımıza ulaşıp kontrol edildikten sonra ödeme, ilk ödeme yöntemine geri yapılır. Sürenin bankanıza göre değişebileceğini unutmayın.",
        ],
      },
    ],
  },
];

/** The legal page at `path`, or `undefined` if there is none. */
export function legalPageByPath(path: string): LegalPage | undefined {
  return LEGAL_PAGES.find((page) => page.path === path);
}

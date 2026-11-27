import type { Metadata } from "next";
import {
  CatalogCategorySchema,
  CatalogPlatformSchema,
  findCatalogRows,
  summarizeRates,
} from "@/lib/fees/catalog";
import CompareView, { type CategoryRates } from "./compare-view";

export const metadata: Metadata = {
  title: "Trước và sau: tra phí sàn theo sản phẩm — Tính lãi thật",
  description: "So sánh phí sàn tính theo mức chung của ngành với phí khớp đúng sản phẩm.",
};

/** Mức phí "trước": mức phổ biến của cả ngành, đúng như calculator đang dùng. */
function buildCategoryRates(): CategoryRates {
  const rates = {} as CategoryRates;
  for (const platform of CatalogPlatformSchema.options) {
    rates[platform] = {} as CategoryRates[typeof platform];
    for (const category of CatalogCategorySchema.options) {
      const summary = summarizeRates(findCatalogRows({ platform, category }));
      if (!summary) throw new Error(`Bảng phí thiếu ${platform}/${category}`);
      rates[platform][category] = summary;
    }
  }
  return rates;
}

export default function ComparePage() {
  return <CompareView categoryRates={buildCategoryRates()} />;
}

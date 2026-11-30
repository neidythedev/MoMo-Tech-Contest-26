"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FeeMatchResult } from "@/lib/agents/fee-matcher";
import type feeCatalogData from "@/lib/fees/fee-catalog.json";
import ShippingEstimator from "./shipping-estimator";
import {
  calculateOrder,
  getRepresentativeRate,
  type OrderCalculation,
  type OrderCalculationInput,
} from "@/lib/calc/order";

type FeeCatalogRow = (typeof feeCatalogData)[number];
type Platform = OrderCalculationInput["platform"];
type Category = OrderCalculationInput["category"];
type FeeIndustryRow = {
  platform: "shopee" | "tiktok";
  category: string;
  commissionRate: number;
  transactionRate: number;
  otherRate: number;
  updatedAt: string;
  sourceUrl: string;
};

type Props = { feeCatalog: FeeCatalogRow[] };
/** Dòng phí mẫu khi mở trang: áo khoác nữ trên Shopee. */
const INITIAL_FEE_ID = "sp-0577";
type ChatMessage = { role: "assistant" | "user"; content: string; imageUrl?: string; fileName?: string; csvContent?: string; csvPreview?: CsvProduct[] };
type CsvProduct = { name: string; price: number | null; cost: number; quantity: number; margin: number; profit: number; targetPrice: number | null };

function parseCsv(text: string): string[][] {
  let commaCount = 0, semicolonCount = 0, inFirstRowQuotes = false;
  for (let i = 0; i < text.length && text[i] !== "\n" && text[i] !== "\r"; i++) {
    if (text[i] === '"') inFirstRowQuotes = !inFirstRowQuotes;
    else if (!inFirstRowQuotes && text[i] === ",") commaCount++;
    else if (!inFirstRowQuotes && text[i] === ";") semicolonCount++;
  }
  const delimiter = semicolonCount > commaCount ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}

function csvCell(value: string | number | null) {
  const text = value === null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function buildSalesStrategy(products: CsvProduct[], totalProfit: number, margin: number, leaders: CsvProduct[], risks: CsvProduct[]) {
  const recommendations = [
    `Tổng lãi ròng dự kiến của ${products.length} mặt hàng là ${currency(totalProfit)}, biên lãi khoảng ${formatPercent(margin)}; dùng đây làm mốc theo dõi sau mỗi đợt bán.`,
    leaders.length ? `Ưu tiên thử nội dung và lượng hàng nhỏ cho ${leaders.map((item) => `${item.name} (lãi ${currency(item.profit * item.quantity)})`).join(", ")}; theo dõi số bán thực tế trước khi tăng ngân sách.` : "Chưa có mặt hàng sinh lãi để ưu tiên; rà soát lại giá vốn và giá bán trước khi chạy khuyến mãi.",
    risks.length ? `Tạm chưa đẩy quảng cáo cho ${risks.map((item) => `${item.name} (đang lỗ ${currency(Math.abs(item.profit))}/món)`).join(", ")}; thử tăng giá hoặc giảm chi phí rồi tính lại.` : "Chưa thấy mặt hàng lỗ theo giả định hiện tại; thử khuyến mãi nhỏ cho một nhóm sản phẩm rồi kiểm tra biên lãi sau phí.",
    "Thử từng thay đổi giá hoặc ưu đãi trên một nhóm nhỏ, ghi lại tỷ lệ chốt và lãi ròng, rồi mới áp dụng rộng.",
  ];
  return recommendations.map((item) => `• ${item}`).join("\n");
}

function normalizeHeader(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("vi").replace(/[^a-z0-9]/g, "");
}

function parseVietnameseNumber(value: string | undefined, fallback = 0) {
  if (!value?.trim()) return fallback;
  const raw = value.trim().toLocaleLowerCase("vi");
  const multiplier = /(?:tr|triệu|million|m)\b/.test(raw) ? 1_000_000 : /k\b|nghìn|ngàn/.test(raw) ? 1_000 : 1;
  const number = Number(raw.replace(/[%\s]/g, "").replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".").replace(/[^\d.-]/g, ""));
  return Number.isFinite(number) ? number * multiplier : fallback;
}

/** Thông tin đơn hàng AI cần đọc được từ tin nhắn; thiếu ô nào thì tô đỏ ô đó. */
type OrderField = "platform" | "category" | "productName" | "unitPrice" | "unitCost" | "quantity";

const orderFieldLabels: Record<OrderField, string> = {
  platform: "sàn bán",
  category: "ngành hàng",
  productName: "tên sản phẩm",
  unitPrice: "giá bán",
  unitCost: "giá vốn",
  quantity: "số lượng",
};

const categoryLabels: Record<Category, string> = {
  thoi_trang: "Thời trang",
  van_phong_pham: "Văn phòng phẩm",
  sac_dep: "Sắc đẹp",
  khac: "Ngành khác",
};

const sourceLinks: Record<"shopee" | "tiktok", string> = {
  shopee: "https://banhang.shopee.vn/edu/article/2139",
  tiktok: "https://seller-vn.tiktok.com/university/essay?knowledge_id=3396736626312961",
};

const initialParams: OrderCalculationInput = {
  platform: "shopee",
  category: "thoi_trang",
  unitPrice: 300_000,
  customerOffer: 0,
  unitCost: 150_000,
  quantity: 1,
  shopDiscount: 0,
  platformFeeRate: 0.165,
  transactionRate: 0.06,
  taxRate: 0.015,
  orderFee: 3_000,
  customerShipping: 20_000,
  shopShipping: 0,
  codFee: 0,
  adRate: 0,
  adPerOrder: 0,
  voucherXtra: false,
  piShip: false,
  targetMargin: 0.2,
};

const currency = (amount: number | null | undefined) =>
  amount === null || amount === undefined
    ? "Chưa xác định"
    : `${Math.round(amount).toLocaleString("vi-VN")}đ`;

function getRateFromCatalog(rows: FeeCatalogRow[], platform: Platform, category: Category) {
  const matches = rows.filter((row) => row.platform === platform && row.category === category);
  if (matches.length === 0 && platform === "tiktok" && category === "khac") return 0.14;
  return getRepresentativeRate(matches.map((row) => row.rate));
}

function formatPercent(rate: number) {
  return `${(rate * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
}

function feeRowLabel(row: FeeCatalogRow) {
  return [row.level1, row.level2, row.level3].filter(Boolean).join(" › ");
}

/** Các ô AI không đọc được từ tin nhắn (null hoặc 0). Facebook không cần ngành và tên sản phẩm. */
function findMissingFields(
  fields: {
    platform?: Platform | null;
    category?: Category | null;
    productName?: string | null;
    unitPrice?: number | null;
    unitCost?: number | null;
    quantity?: number | null;
  },
  platform: Platform,
): OrderField[] {
  const required: OrderField[] =
    platform === "facebook"
      ? ["platform", "unitPrice", "unitCost", "quantity"]
      : ["platform", "category", "productName", "unitPrice", "unitCost", "quantity"];
  return required.filter((field) => !fields[field]);
}

/** Nhắc phần ship: Facebook shop tự gửi hàng nên ship ảnh hưởng thẳng tới lãi. */
function shippingNote(
  fields: { customerShipping?: number | null; shopShipping?: number | null; codFee?: number | null },
  params: OrderCalculationInput,
): string {
  const read: string[] = [];
  if (fields.customerShipping != null) read.push(`khách trả ship ${currency(fields.customerShipping)}`);
  if (fields.shopShipping != null) read.push(`shop chịu ship ${currency(fields.shopShipping)}`);
  if (fields.codFee != null) read.push(`phí COD ${currency(fields.codFee)}`);
  if (read.length > 0) return ` Phần ship mình đọc được: ${read.join(", ")}.`;
  if (params.platform !== "facebook") return "";
  return ` Tin nhắn chưa nói ai trả ship nên mình đang để ship shop chịu ${currency(params.shopShipping)} và phí COD ${currency(params.codFee)}; sửa ở mục “Phí và chi phí khác” nếu khác.`;
}

function makeTemplate(params: OrderCalculationInput, result: OrderCalculation) {
  return `Với giá sau khuyến mãi ${currency(result.salePricePerUnit)} mỗi sản phẩm, shop còn lãi khoảng ${currency(Math.round(result.unitProfit))}/sản phẩm. Giá hòa vốn ước tính ${currency(result.breakEvenPrice)}. Để đạt biên lãi ${Math.round(params.targetMargin * 100)}%, giá niêm yết tham khảo là ${currency(result.targetPrice)}. Mức này được tính theo giả định phí và chi phí bạn đang chọn.`;
}

function NumericField({
  label,
  value,
  suffix,
  hint,
  onChange,
  min = 0,
  step = 1000,
  missing = false,
}: {
  label: string;
  value: number;
  suffix?: string;
  hint?: string;
  onChange: (value: number) => void;
  min?: number;
  step?: number;
  /** AI không tìm thấy giá trị này trong tin nhắn. */
  missing?: boolean;
}) {
  return (
    <label className={missing ? "field field-missing" : "field"}>
      <span className="field-label">{label}</span>
      <span className="input-wrap">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value) || 0)}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </span>
      {missing && <span className="missing-note">Tin nhắn chưa có thông tin này, bạn nhập giúp.</span>}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function RateField({
  label,
  value,
  hint,
  onChange,
  missingNote,
}: {
  label: string;
  value: number;
  hint?: string;
  onChange: (value: number) => void;
  /** Có giá trị thì tô đỏ ô và hiện lời nhắc này. */
  missingNote?: string;
}) {
  return (
    <label className={missingNote ? "field field-missing" : "field"}>
      <span className="field-label">{label}</span>
      <span className="input-wrap">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          max={90}
          step={0.1}
          value={Number((value * 100).toFixed(3))}
          onChange={(event) => onChange((Number(event.target.value) || 0) / 100)}
        />
        <span className="input-suffix">%</span>
      </span>
      {missingNote && <span className="missing-note">{missingNote}</span>}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export default function Calculator({ feeCatalog }: Props) {
  const initialFee = feeCatalog.find((row) => row.id === INITIAL_FEE_ID);
  const [params, setParams] = useState({
    ...initialParams,
    platformFeeRate: initialFee?.rate ?? initialParams.platformFeeRate,
  });
  const [productName, setProductName] = useState("Áo khoác nữ");
  const [selectedFeeId, setSelectedFeeId] = useState(initialFee?.id ?? "");
  /** Bảng phí đang dùng: bản đóng gói sẵn, rồi đổi sang bảng đã duyệt trong database khi tải xong. */
  const [catalog, setCatalog] = useState(feeCatalog);
  /** Các dòng phí để người bán chọn khi tên sản phẩm khớp nhiều nhóm khác mức phí. */
  const [feeChoices, setFeeChoices] = useState<FeeCatalogRow[]>([]);
  const [missingFields, setMissingFields] = useState<OrderField[]>([]);
  const isMissing = (field: OrderField) => missingFields.includes(field);
  const [feeSearch, setFeeSearch] = useState("");
  const [ask, setAsk] = useState("");
  const [chatImage, setChatImage] = useState<{ dataUrl: string; mimeType: "image/jpeg" | "image/png" | "image/webp" } | null>(null);
  const [chatCsvFile, setChatCsvFile] = useState<File | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [conversation, setConversation] = useState<ChatMessage[]>([
    { role: "assistant", content: "Chào bạn! Kể mình nghe về đơn hàng hoặc dán tin nhắn khách. Mình sẽ hỏi thêm nếu còn thiếu dữ liệu, rồi giải thích cách tính lãi." },
  ]);
  const [draftOverride, setDraftOverride] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("");
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [aiAvailable, setAiAvailable] = useState(false);
  const [storageMode, setStorageMode] = useState<"local-json" | "supabase">("local-json");
  const [industryRates, setIndustryRates] = useState<FeeIndustryRow[]>([]);
  const [isWorking, setIsWorking] = useState(false);
  const [copied, setCopied] = useState(false);
  const userEditedRef = useRef(false);

  const matchingFees = useMemo(
    () => catalog.filter((row) => row.platform === params.platform && row.category === params.category),
    [catalog, params.platform, params.category],
  );
  const visibleFees = useMemo(() => {
    const query = feeSearch.trim().toLocaleLowerCase("vi");
    const sorted = [...matchingFees].sort((a, b) =>
      [a.level1, a.level2, a.level3].filter(Boolean).join(" ").localeCompare(
        [b.level1, b.level2, b.level3].filter(Boolean).join(" "),
        "vi",
      ),
    );
    if (!query) return sorted.slice(0, 150);
    return sorted
      .filter((row) => `${row.level1} ${row.level2} ${row.level3}`.toLocaleLowerCase("vi").includes(query))
      .slice(0, 150);
  }, [feeSearch, matchingFees]);

  const selectedFee = matchingFees.find((row) => row.id === selectedFeeId);
  const feeOptions = selectedFee && !visibleFees.some((row) => row.id === selectedFee.id)
    ? [selectedFee, ...visibleFees]
    : visibleFees;
  const representativeRate = getRateFromCatalog(catalog, params.platform === "facebook" ? "shopee" : params.platform, params.category);
  const activeIndustryFee = industryRates.find(
    (row) => row.platform === params.platform && row.category === categorySlug(params.category),
  );
  function getDefaultFee(platform: Platform, category: Category) {
    if (platform === "facebook") return { rate: 0, transactionRate: 0 };
    const databaseRow = industryRates.find(
      (row) => row.platform === platform && row.category === categorySlug(category),
    );
    return {
      rate: databaseRow
        ? databaseRow.commissionRate + databaseRow.otherRate
        : getRateFromCatalog(catalog, platform, category),
      transactionRate: databaseRow?.transactionRate ?? 0.06,
    };
  }
  const result = useMemo(() => {
    try {
      return calculateOrder(params);
    } catch {
      return null;
    }
  }, [params]);

  useEffect(() => {
    let mounted = true;
    fetch("/api/fees")
      .then(async (response) => {
        if (!response.ok) throw new Error("Không đọc được dữ liệu phí.");
        return (await response.json()) as {
          aiAvailable: boolean;
          storage: "local-json" | "supabase";
          industryRates: FeeIndustryRow[];
          catalog: FeeCatalogRow[];
        };
      })
      .then((data) => {
        if (!mounted) return;
        setAiAvailable(data.aiAvailable);
        setStorageMode(data.storage);
        setIndustryRates(data.industryRates);
        if (data.catalog.length > 0) {
          setCatalog(data.catalog);
          // Dòng mẫu ban đầu có thể đã được duyệt mức phí mới: cập nhật nếu người dùng chưa sửa gì.
          const freshInitialFee = data.catalog.find((row) => row.id === INITIAL_FEE_ID);
          if (freshInitialFee && !userEditedRef.current) {
            setParams((current) => ({ ...current, platformFeeRate: freshInitialFee.rate }));
          }
        }
        const dbRate = data.industryRates.find(
          (row) => row.platform === params.platform && row.category === categorySlug(params.category),
        );
        if (data.storage === "supabase" && dbRate && !userEditedRef.current) {
          setParams((current) => ({
            ...current,
            platformFeeRate: dbRate.commissionRate + dbRate.otherRate,
            transactionRate: dbRate.transactionRate,
          }));
        }
      })
      .catch(() => {
        if (mounted) {
          setAiAvailable(false);
          setStorageMode("local-json");
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  function updateParams(patch: Partial<OrderCalculationInput>) {
    userEditedRef.current = true;
    setParams((current) => ({ ...current, ...patch }));
    setMissingFields((current) => current.filter((field) => !(field in patch)));
    setDraftOverride(null);
    setCopied(false);
  }

  function changePlatform(platform: Platform) {
    const category = params.category;
    const defaultFee = getDefaultFee(platform, category);
    updateParams({
      platform,
      customerOffer: 0,
      platformFeeRate: defaultFee.rate,
      transactionRate: defaultFee.transactionRate,
      taxRate: platform === "facebook" ? 0 : 0.015,
      orderFee: platform === "facebook" ? 0 : 3_000,
      voucherXtra: false,
      piShip: false,
    });
    setSelectedFeeId("");
    setFeeChoices([]);
  }

  function changeCategory(category: Category) {
    const defaultFee = getDefaultFee(params.platform, category);
    updateParams({ category, platformFeeRate: defaultFee.rate, transactionRate: defaultFee.transactionRate });
    setSelectedFeeId("");
    setFeeChoices([]);
    setFeeSearch("");
  }

  function applyExample(kind: "shopee" | "tiktok" | "facebook") {
    const examplePrice = kind === "shopee" ? 300_000 : kind === "tiktok" ? 159_000 : 260_000;
    const exampleCost = kind === "tiktok" ? 80_000 : 150_000;
    const exampleFee = kind === "shopee"
      ? catalog.find((row) => row.id === INITIAL_FEE_ID)
      : kind === "tiktok"
        ? catalog.find((row) => row.platform === "tiktok" && row.category === "sac_dep" && row.level3.toLocaleLowerCase("vi").includes("son môi"))
        : undefined;
    const base = {
      ...initialParams,
      platform: kind,
      unitPrice: examplePrice,
      customerOffer: kind === "facebook" ? 220_000 : 0,
      unitCost: exampleCost,
      quantity: 1,
      customerShipping: kind === "facebook" ? 0 : 20_000,
      shopShipping: 0,
      codFee: kind === "facebook" ? 5_000 : 0,
      adPerOrder: kind === "facebook" ? 10_000 : 0,
      transactionRate: kind === "facebook" ? 0 : 0.06,
      taxRate: kind === "facebook" ? 0 : 0.015,
      orderFee: kind === "facebook" ? 0 : 3_000,
      platformFeeRate: kind === "facebook" ? 0 : exampleFee?.rate ?? getRateFromCatalog(catalog, kind, kind === "tiktok" ? "sac_dep" : "thoi_trang"),
      category: kind === "tiktok" ? "sac_dep" : "thoi_trang",
    } satisfies OrderCalculationInput;
    setParams(base);
    setProductName(kind === "facebook" ? "áo khoác" : kind === "tiktok" ? "son môi" : "áo khoác nữ");
    setSelectedFeeId(exampleFee?.id ?? "");
    setFeeChoices([]);
    setMissingFields([]);
    setAsk(
        kind === "facebook"
        ? "Khách trả 220k cho áo khoác mình đang chào 260k. Giá vốn 150k, COD 5k, quảng cáo 10k/đơn."
        : kind === "tiktok"
          ? "Son môi giá vốn 80k, bán 159k trên TikTok Shop. Muốn lãi 20% thì nên bán giá nào?"
          : "Mình bán áo khoác nữ trên Shopee, giá vốn 150k, định bán 300k. Lãi bao nhiêu?",
    );
    setDraftOverride(null);
    setStatusText("Đã nạp tình huống mẫu. Bạn có thể sửa mọi thông số.");
    setStatusTone("success");
  }

  async function calculateOnServer() {
    if (!result) return;
    setIsWorking(true);
    setStatusText("Đang tính lại bằng API...");
    setStatusTone("neutral");
    try {
      const response = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "calculate", params }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Không tính được đơn hàng.");
      setStatusText("Đã tính bằng công thức trên máy chủ. Các ô vẫn tính lại tức thì khi bạn sửa.");
      setStatusTone("success");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "Không kết nối được máy chủ.");
      setStatusTone("error");
    } finally {
      setIsWorking(false);
    }
  }

  /** Chọn một dòng phí; ngành hàng đổi theo dòng đó (agent có thể tìm ra ngành khác ngành đang chọn). */
  function selectFeeRow(row: FeeCatalogRow) {
    setSelectedFeeId(row.id);
    setFeeChoices([]);
    updateParams({ category: row.category as Category, platformFeeRate: row.rate });
  }

  /**
   * Tìm đúng dòng phí theo tên sản phẩm (agent /api/fees/match).
   * `category` undefined nghĩa là chưa biết ngành: agent tìm trong cả 3 ngành và tự suy ra ngành.
   * Trả về câu ghi chú cho dòng trạng thái và ngành tìm được (nếu có).
   */
  async function matchFeeForProduct(
    platform: Platform,
    category: Category | undefined,
    name: string,
  ): Promise<{ note: string; foundCategory: Category | null; foundRate: number | null }> {
    const none = { note: "", foundCategory: null, foundRate: null };
    if (platform === "facebook" || !name.trim()) return none;
    try {
      const response = await fetch("/api/fees/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, category, query: name }),
      });
      if (!response.ok) return none;
      const match = (await response.json()) as FeeMatchResult;
      if (match.status === "matched") {
        const row = catalog.find((item) => item.id === match.row.id);
        if (row) {
          selectFeeRow(row);
          return {
            note: ` Phí sàn theo đúng nhóm ${feeRowLabel(row)} (${formatPercent(row.rate)}).`,
            foundCategory: row.category as Category,
            foundRate: row.rate,
          };
        }
      }
      if (match.status === "ambiguous") {
        const ids = new Set(match.candidates.map((candidate) => candidate.id));
        const choices = catalog.filter((row) => ids.has(row.id));
        const categories = new Set(choices.map((row) => row.category));
        const sharedCategory = categories.size === 1 ? (choices[0].category as Category) : null;
        if (sharedCategory) updateParams({ category: sharedCategory });
        setFeeChoices(choices);
        return {
          note: " Sản phẩm khớp nhiều nhóm phí, hãy chọn đúng nhóm ở mục Ngành hàng.",
          foundCategory: sharedCategory,
          foundRate: null,
        };
      }
    } catch {
      // Không tìm được nhóm phí: giữ mức phổ biến của ngành.
    }
    return none;
  }

  async function sendChatMessage() {
    if (chatCsvFile) {
      await processCsvAttachment(chatCsvFile, ask.trim());
      return;
    }
    const message = ask.trim();
    if ((!message && !chatImage) || isWorking) return;
    const image = chatImage;
    const imageUrl = image?.dataUrl;
    const history = [...conversation, { role: "user" as const, content: message || "Ảnh đoạn chat với khách", ...(imageUrl ? { imageUrl } : {}) }];
    setConversation(history);
    setAsk("");
    setStatusTone("neutral");

    if (!aiAvailable) {
      setConversation([...history, {
        role: "assistant",
        content: "Mình chưa thể đọc và hiểu câu chat vì ứng dụng chưa kết nối Gemini. Bạn vẫn có thể nhập thông số ở mục “Thông tin đơn hàng” để xem công thức tính lãi; khi Gemini được bật, mình sẽ tiếp tục hội thoại nhiều lượt tại đây.",
      }]);
      setStatusText("Trợ lý hội thoại cần Gemini; công thức tính vẫn hoạt động bình thường.");
      setStatusTone("neutral");
      setChatImage(null);
      return;
    }

    setIsWorking(true);
    setStatusText("Đang đọc hội thoại và cập nhật thông tin đơn...");
    try {
      const userTurns = history.filter((turn) => turn.role === "user").map((turn, index) => `Lượt ${index + 1}: ${turn.content}`);
      const turnsToSend = userTurns.join("\n");
      const response = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "extract", message: `Đây là hội thoại nhiều lượt với cùng một người bán. Hãy tổng hợp thông tin đơn hàng từ tất cả lượt. Nếu các lượt mâu thuẫn, ưu tiên thông tin mới nhất. Chỉ trích xuất điều người bán đã nói, không lấy câu trả lời của trợ lý làm dữ liệu.\n\n${turnsToSend}`, ...(image ? { image: { mimeType: image.mimeType, data: image.dataUrl.split(",")[1] } } : {}) }),
      });
      setChatImage(null);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Không đọc được tin nhắn.");
      const fields = data.fields as {
        platform?: Platform | null; category?: Category | null; unitPrice?: number | null;
        customerOffer?: number | null; unitCost?: number | null; quantity?: number | null;
        shopDiscount?: number | null; targetMargin?: number | null; productName?: string | null;
        customerShipping?: number | null; shopShipping?: number | null; codFee?: number | null;
      };
      const nextPlatform = fields.platform ?? params.platform;
      const nextCategory = fields.category ?? params.category;
      const defaultFee = getDefaultFee(nextPlatform, nextCategory);
      const nextParams: OrderCalculationInput = {
        ...params,
        platform: nextPlatform,
        category: nextCategory,
        platformFeeRate: defaultFee.rate,
        unitPrice: fields.unitPrice ?? params.unitPrice,
        customerOffer: fields.customerOffer ?? params.customerOffer,
        unitCost: fields.unitCost ?? params.unitCost,
        quantity: fields.quantity ?? params.quantity,
        shopDiscount: fields.shopDiscount ?? params.shopDiscount,
        targetMargin: fields.targetMargin ?? params.targetMargin,
        customerShipping: fields.customerShipping ?? params.customerShipping,
        shopShipping: fields.shopShipping ?? params.shopShipping,
        codFee: fields.codFee ?? params.codFee,
        transactionRate: defaultFee.transactionRate,
        taxRate: nextPlatform === "facebook" ? 0 : 0.015,
        orderFee: nextPlatform === "facebook" ? 0 : 3_000,
      };
      updateParams(nextParams);
      const nextProductName = fields.productName || productName || "sản phẩm";
      setProductName(nextProductName);
      setSelectedFeeId("");
      setFeeChoices([]);
      setStatusText("Đang đối chiếu nhóm phí sản phẩm...");

      const knownCategory = fields.category && fields.category !== "khac" ? fields.category : undefined;
      const { note: feeNote, foundCategory, foundRate } = await matchFeeForProduct(
        nextPlatform, knownCategory, fields.productName ?? "",
      );
      if (foundRate !== null) nextParams.platformFeeRate = foundRate;
      const notes = feeNote + shippingNote(fields, nextParams);
      if (foundCategory) nextParams.category = foundCategory;
      const missing = findMissingFields(fields, nextPlatform)
        .filter((field) => !(field === "category" && foundCategory))
        .map((field) => orderFieldLabels[field]);
      if (feeNote.includes("khớp nhiều nhóm phí")) missing.push("nhóm phí sản phẩm");
      if (nextPlatform === "shopee" && (foundCategory ?? nextCategory) === "khac") missing.push("tỉ lệ phí sàn");

      if (missing.length > 0) {
        setMissingFields(findMissingFields(fields, nextPlatform));
        const missingList = missing.join(", ");
        setConversation([...history, {
          role: "assistant",
          content: `Mình đã đọc các lượt chat và ghi nhận thông tin đơn.${notes} Để tính chính xác, mình còn cần: ${missingList}. Bạn có thể trả lời ngay tại đây, ví dụ “giá vốn 150 nghìn, số lượng 2”.`,
        }]);
        setStatusText(`Còn thiếu ${missingList}.`);
        setStatusTone("neutral");
      } else {
        setMissingFields([]);
        if (foundRate !== null) updateParams({ platformFeeRate: foundRate, category: foundCategory ?? nextCategory });
        try {
          const calculated = calculateOrder(nextParams);
          let answer = `Mình hiểu đơn ${nextProductName}: ${categoryLabels[nextParams.category]} trên ${nextPlatform === "tiktok" ? "TikTok Shop" : nextPlatform === "shopee" ? "Shopee" : "Facebook"}, giá bán ${currency(nextPlatform === "facebook" && nextParams.customerOffer > 0 ? nextParams.customerOffer : nextParams.unitPrice)}, giá vốn ${currency(nextParams.unitCost)}/sản phẩm, số lượng ${nextParams.quantity}.${notes}\n\nTheo các thông số hiện tại, lãi ròng khoảng ${currency(calculated.unitProfit)}/sản phẩm (tổng đơn ${currency(calculated.totalProfit)}), biên lãi ${formatPercent(calculated.margin)}. Giá hòa vốn ước tính ${currency(calculated.breakEvenPrice)}. Bạn có thể hỏi tiếp như “nếu giảm giá 20 nghìn thì sao?”; mình sẽ tính lại theo thông tin mới.`;
          try {
            const replyResponse = await fetch("/api/quote", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "draft",
                params: nextParams,
                productName: nextProductName,
                userQuestion: message,
                conversationContext: userTurns.slice(0, -1).join("\n"),
              }),
            });
            const replyData = await replyResponse.json();
            if (replyResponse.ok && replyData.source === "gemini" && typeof replyData.message === "string") {
              answer = `${replyData.message}${notes ? `\n\n${notes.trim()}` : ""}`;
            }
          } catch {
            // Keep the formula-backed answer if natural-language generation is unavailable.
          }
          setConversation([...history, {
            role: "assistant",
            content: answer,
          }]);
          setStatusText("Đã tính từ công thức và cập nhật kết quả bên cạnh.");
          setStatusTone("success");
        } catch {
          setConversation([...history, { role: "assistant", content: `Mình đã ghi nhận thông tin nhưng chưa tính được với tổ hợp thông số này. Bạn kiểm tra lại giá và phí giúp mình nhé.${notes}` }]);
          setStatusText("Cần kiểm tra lại thông số.");
          setStatusTone("error");
        }
      }
    } catch (error) {
      const reply = error instanceof Error ? error.message : "Mình gặp lỗi khi đọc tin nhắn. Bạn thử gửi lại nhé.";
      setConversation([...history, { role: "assistant", content: reply }]);
      setStatusText(reply);
      setStatusTone("error");
    } finally {
      setIsWorking(false);
    }
  }

  async function handleImageUpload(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setStatusText("Ảnh cần ở định dạng JPG, PNG hoặc WebP và nhỏ hơn 5 MB."); setStatusTone("error"); return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Không đọc được ảnh.")); reader.readAsDataURL(file);
    });
    setChatImage({ dataUrl, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp" });
    setChatCsvFile(null);
  }

  function handleCsvFileSelect(file?: File) {
    if (!file) return;
    if (!file.name.toLocaleLowerCase().endsWith(".csv") || file.size > 5 * 1024 * 1024) {
      setStatusText("Vui lòng chọn file .csv nhỏ hơn 5 MB."); setStatusTone("error"); return;
    }
    setChatCsvFile(file);
    setChatImage(null);
    setStatusText("File đã đính kèm. Gửi vào chat để tính kết quả và nhận gợi ý kế hoạch.");
    setStatusTone("neutral");
  }

  async function processCsvAttachment(file: File, userNote: string) {
    if (isWorking) return;
    const userMessage: ChatMessage = { role: "user", content: userNote || "Tính lợi nhuận và gợi ý kế hoạch bán hàng từ bảng hàng này.", fileName: file.name };
    const history = [...conversation, userMessage];
    setConversation(history);
    setAsk(""); setChatCsvFile(null); setIsWorking(true);
    setStatusText("Đang tính lợi nhuận và chuẩn bị kế hoạch bán hàng..."); setStatusTone("neutral");
    try {
      const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
      if (rows.length < 2) throw new Error("File cần có hàng tiêu đề và ít nhất một món hàng.");
      const headers = rows[0].map(normalizeHeader);
      const findColumn = (...names: string[]) => headers.findIndex((header) => names.includes(header));
      const nameIndex = findColumn("tenmonhang", "mat hang", "mathang", "tensanpham", "sanpham", "product", "productname", "name", "tenhang");
      const costIndex = findColumn("giavon", "gianhap", "giainhap", "cost", "unitcost", "giavonmotmon");
      const priceIndex = findColumn("giaban", "giaduban", "giadexuat", "price", "unitprice", "sellingprice");
      const quantityIndex = findColumn("soluong", "quantity", "qty", "tonkho");
      const marginIndex = findColumn("phantramloinhuan", "phantramloilaimongmuon", "loilaimongmuon", "loinhuanmongmuon", "loinhuanmuctieu", "muctieuloinhuan", "targetmargin", "margin", "profitmargin");
      if (costIndex < 0 || (priceIndex < 0 && marginIndex < 0)) throw new Error("Cần cột giá nhập/giá vốn và cột giá bán hoặc phần trăm lợi nhuận mục tiêu.");
      const products = rows.slice(1).map((row, index) => {
        const cost = parseVietnameseNumber(row[costIndex]);
        const enteredPrice = priceIndex < 0 || !row[priceIndex]?.trim() ? null : parseVietnameseNumber(row[priceIndex]);
        const quantity = Math.max(1, Math.floor(parseVietnameseNumber(row[quantityIndex], 1)));
        const rawMargin = marginIndex < 0 ? params.targetMargin : parseVietnameseNumber(row[marginIndex], params.targetMargin * 100);
        const margin = rawMargin > 1 ? rawMargin / 100 : rawMargin;
        if (cost < 0 || (enteredPrice !== null && enteredPrice <= 0) || margin < 0 || margin > 0.8) throw new Error(`Dữ liệu không hợp lệ ở dòng ${index + 2}.`);
        const rowParams = { ...params, unitCost: cost, unitPrice: enteredPrice ?? Math.max(cost, 1), quantity, targetMargin: margin, customerOffer: 0, shopDiscount: 0 };
        const target = calculateOrder(rowParams).targetPrice;
        const price = enteredPrice ?? target;
        const calculated = price === null ? calculateOrder(rowParams) : calculateOrder({ ...rowParams, unitPrice: price });
        return { name: row[nameIndex] || `Món hàng ${index + 1}`, price, cost, quantity, margin: calculated.margin, profit: calculated.unitProfit, targetPrice: target };
      });
      const revenue = products.reduce((sum, product) => sum + (product.price ?? 0) * product.quantity, 0);
      const totalProfit = products.reduce((sum, product) => sum + product.profit * product.quantity, 0);
      const weightedMargin = revenue > 0 ? totalProfit / revenue : 0;
      const leaders = [...products].sort((a, b) => b.profit * b.quantity - a.profit * a.quantity).slice(0, 3);
      const risks = products.filter((product) => product.profit < 0).sort((a, b) => a.profit - b.profit).slice(0, 3);
      const strategyFallback = buildSalesStrategy(products, totalProfit, weightedMargin, leaders, risks);
      const platformName = params.platform === "tiktok" ? "TikTok Shop" : params.platform === "shopee" ? "Shopee" : "Facebook";
      const summary = [
        `Nền tảng/ngành hàng đang chọn: ${platformName} / ${categoryLabels[params.category]}.`,
        `Mức phí dùng để tính: phí sàn ${formatPercent(params.platformFeeRate)}, phí thanh toán ${formatPercent(params.transactionRate)}, thuế ${formatPercent(params.taxRate)}, phí xử lý đơn ${params.orderFee} đồng, quảng cáo ${formatPercent(params.adRate)} và ${params.adPerOrder} đồng/đơn.`,
        `Số mặt hàng: ${products.length}; doanh thu ước tính: ${Math.round(revenue)} đồng; tổng lãi ròng ước tính: ${Math.round(totalProfit)} đồng; biên lãi ròng theo doanh thu: ${formatPercent(weightedMargin)}.`,
        `Mặt hàng có tổng lãi cao nhất: ${leaders.map((item) => `${item.name}: ${Math.round(item.profit * item.quantity)} đồng tổng lãi, giá ${item.price ?? "chưa xác định"} đồng, biên lãi ${formatPercent(item.margin)}`).join("; ") || "không có"}.`,
        `Mặt hàng đang lỗ: ${risks.map((item) => `${item.name}: ${Math.round(item.profit)} đồng lỗ/món`).join("; ") || "không có"}.`,
      ].join("\n");
      let strategy = strategyFallback;
      try {
        const response = await fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "strategy", summary, fallback: strategyFallback }) });
        const data = await response.json();
        if (response.ok && typeof data.message === "string") strategy = data.message;
      } catch {
        // Keep the formula-backed recommendations when Gemini is unavailable.
      }
      const csvContent = buildCsvContent(products);
      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: `Đã tính ${products.length} mặt hàng theo mức phí ${platformName} / ${categoryLabels[params.category]}. Tổng lãi ròng ước tính ${currency(totalProfit)}, biên lãi ${formatPercent(weightedMargin)}.\n\n${strategy}`,
        fileName: `loi-nhuan-${file.name.replace(/\.csv$/i, "")}.csv`,
        csvContent,
        csvPreview: products.slice(0, 5),
      };
      setConversation([...history, assistantMessage]);
      setStatusText("Đã phân tích bảng hàng và thêm gợi ý kế hoạch vào cuộc trò chuyện."); setStatusTone("success");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không đọc được file CSV.";
      setConversation([...history, { role: "assistant", content: message }]);
      setStatusText(message); setStatusTone("error");
    } finally {
      setIsWorking(false);
    }
  }

  function downloadCsv(content: string, fileName: string) {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = fileName; link.click(); URL.revokeObjectURL(url);
  }

  function buildCsvContent(products: CsvProduct[]) {
    const header = ["Ten mon hang", "Gia ban", "Gia nhap", "So luong", "Loi nhuan rong moi mon", "Tong loi nhuan don", "Bien loi nhuan", "Gia ban de dat loi nhuan muc tieu"];
    const lines = [header, ...products.map((row) => [row.name, row.price, row.cost, row.quantity, Math.round(row.profit), Math.round(row.profit * row.quantity), `${(row.margin * 100).toFixed(2)}%`, row.targetPrice])];
    return "\uFEFF" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
  }

  async function writeMessage() {
    if (!result) return;
    if (!aiAvailable) {
      setDraftOverride(makeTemplate(params, result));
      setStatusText("Đã soạn tin nhắn mẫu bằng số liệu từ công thức (không cần API key).");
      setStatusTone("success");
      return;
    }
    setIsWorking(true);
    setStatusText("Đang soạn tin nhắn...");
    setStatusTone("neutral");
    try {
      const response = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draft", params, productName }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Không soạn được tin nhắn.");
      setDraftOverride(data.message as string);
      setStatusText(data.source === "gemini"
        ? "Gemini đã soạn lời; hệ thống đối chiếu lại con số với kết quả công thức."
        : "Đã dùng mẫu an toàn vì AI không trả nội dung hợp lệ.");
      setStatusTone("success");
    } catch (error) {
      setDraftOverride(makeTemplate(params, result));
      setStatusText(error instanceof Error ? error.message : "Đã chuyển sang tin nhắn mẫu.");
      setStatusTone("error");
    } finally {
      setIsWorking(false);
    }
  }

  async function copyMessage() {
    const message = draftOverride ?? (result ? makeTemplate(params, result) : "");
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setStatusText("Đã chép tin nhắn vào clipboard.");
      setStatusTone("success");
    } catch {
      setStatusText("Trình duyệt chưa cho phép clipboard. Chọn nội dung tin nhắn rồi nhấn Ctrl+C.");
      setStatusTone("error");
    }
  }

  const messageValue = draftOverride ?? (result ? makeTemplate(params, result) : "");
  const activeSource = params.platform === "facebook"
    ? null
    : selectedFee?.sourceUrl ?? sourceLinks[params.platform];
  const feeDate = selectedFee?.effectiveFrom ?? (params.platform === "shopee" ? "2026-05-23" : "2026-07-03");
  const revenueWidth = result?.revenue ? Math.min(100, Math.max(0, result.cost / result.revenue * 100)) : 0;
  const deductionsWidth = result?.revenue
    ? Math.min(100 - revenueWidth, Math.max(0, result.totalDeductions / result.revenue * 100))
    : 0;
  const profitWidth = result?.revenue ? Math.max(0, 100 - revenueWidth - deductionsWidth) : 0;
  const facebookPriceAdvice = params.platform === "facebook" && params.customerOffer > 0 && result
    ? params.customerOffer >= params.unitPrice
      ? "Giá khách trả đã chạm hoặc vượt giá shop đang chào; shop có thể cân nhắc chốt."
      : params.customerOffer >= (result.targetPrice ?? result.breakEvenPrice ?? Number.POSITIVE_INFINITY)
        ? "Giá khách trả cao hơn giá đáy theo mục tiêu; shop có thể trả giá lại quanh mức này."
        : "Giá khách trả thấp hơn giá đáy; cân nhắc từ chối hoặc đề nghị lại mức cao hơn."
    : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Tính lãi thật, về đầu trang">
          <span className="brand-logo-crop"><img src="/assets/opus-profit-assistant-lockup.png" alt="Opus Profit Assistant" /></span>
        </a>
        <div className="topbar-right">
          <Link className="mode-pill" href="/so-sanh">So sánh phí trước / sau</Link>
          <Link className="mode-pill" href="/cap-nhat-phi">Cập nhật bảng phí</Link>
          <span className={`mode-pill ${storageMode === "supabase" ? "mode-db" : ""}`}>
            <span className="status-dot" />
            {storageMode === "supabase" ? "Supabase" : "JSON cục bộ"}
          </span>
          <span className={`ai-pill ${aiAvailable ? "ai-on" : ""}`}>
            <span className="ai-spark">✦</span>
            {aiAvailable ? "Trợ lý AI sẵn sàng" : "Công thức đang hoạt động"}
          </span>
        </div>
      </header>

      <main id="top" className="page-wrap">
        <div className="hero-copy">
          <p className="eyebrow">MOMO TECHDAY 2026 <span>•</span> TRỢ LÝ BÁN HÀNG</p>
          <h1>Chốt đơn sáng suốt,<br /><em>lãi thật trong tay.</em></h1>
          <p className="hero-description">
            Tính đủ phí trước khi chốt. Biết giá hòa vốn và chọn cách trả lời khách tự tin hơn.
          </p>
        </div>

        <div className="workspace-grid">
          <div className="left-column">
            <section className="card platform-card">
              <div className="section-heading">
                <span className="section-number">01</span>
                <div><h2>Bạn đang bán ở đâu?</h2><p>Chọn kênh để áp dụng đúng khoản phí.</p></div>
              </div>
              <div className={isMissing("platform") ? "platform-tabs group-missing" : "platform-tabs"} role="group" aria-label="Chọn nền tảng bán hàng">
                {(["shopee", "tiktok", "facebook"] as const).map((platform) => (
                  <button
                    key={platform}
                    type="button"
                    className={params.platform === platform ? "platform-tab active" : "platform-tab"}
                    aria-pressed={params.platform === platform}
                    onClick={() => changePlatform(platform)}
                  >
                    <span className={`platform-icon ${platform}`}>
                      {platform === "shopee" ? "S" : platform === "tiktok" ? "♪" : "f"}
                    </span>
                    <span>{platform === "shopee" ? "Shopee" : platform === "tiktok" ? "TikTok Shop" : "Facebook"}</span>
                    <small>{platform === "facebook" ? "Khách trả giá" : "Giá niêm yết"}</small>
                  </button>
                ))}
              </div>
            </section>

            <section className="card assistant-card">
              <div className="section-heading">
                <span className="section-number">02</span>
                <div><h2>Trò chuyện với trợ lý</h2><p>Bổ sung thông tin qua nhiều lượt; bạn có thể hỏi lại hoặc đổi giả định.</p></div>
                <span className="heading-spark" aria-hidden="true">✳</span>
              </div>
              <div className="chat-thread" role="log" aria-live="polite" aria-label="Lịch sử trò chuyện">
                {conversation.map((turn, index) => <div className={`chat-bubble ${turn.role}`} key={`${index}-${turn.role}`}><span>{turn.role === "assistant" ? "Trợ lý" : "Bạn"}</span>{turn.imageUrl && <img className="chat-image" src={turn.imageUrl} alt="Ảnh đoạn chat với khách" />}{turn.role === "user" && turn.fileName && <div className="chat-file-attachment"><span>CSV</span><b>{turn.fileName}</b></div>}<p>{turn.content}</p>{turn.csvPreview && <div className="csv-preview-wrap"><table className="csv-preview"><thead><tr><th>Món hàng</th><th>Giá bán</th><th>Lãi/món</th><th>Biên lãi</th><th>Giá mục tiêu</th></tr></thead><tbody>{turn.csvPreview.map((row, rowIndex) => <tr key={`${row.name}-${rowIndex}`}><td>{row.name}</td><td>{row.price === null ? "—" : currency(row.price)}</td><td>{currency(row.profit)}</td><td>{formatPercent(row.margin)}</td><td>{currency(row.targetPrice)}</td></tr>)}</tbody></table></div>}{turn.csvContent && <button className="button button-outline csv-download-button" type="button" onClick={() => downloadCsv(turn.csvContent!, turn.fileName || "loi-nhuan.csv")}>Tải CSV kết quả ↓</button>}</div>)}
                {isWorking && <div className="chat-typing" role="status"><span className="typing-dots">•••</span> Đang đọc thông tin và tính toán...</div>}
              </div>
              <div className="chat-compose">
                <textarea
                  className="ask-input"
                  value={ask}
                  onChange={(event) => setAsk(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendChatMessage(); } }}
                  placeholder="Ví dụ: Giá vốn 150k, mình bán áo khoác 300k trên Shopee..."
                  aria-label="Tin nhắn gửi trợ lý"
                  maxLength={3000}
                  rows={2}
                />
                {chatImage && <div className="attachment-preview"><img src={chatImage.dataUrl} alt="Ảnh sắp gửi" /><span>Ảnh chat đã sẵn sàng</span><button type="button" onClick={() => setChatImage(null)} aria-label="Bỏ ảnh">×</button></div>}
                {chatCsvFile && <div className="csv-attachment-preview"><span className="csv-file-icon">CSV</span><b>{chatCsvFile.name}</b><small>{(chatCsvFile.size / 1024).toFixed(0)} KB</small><button type="button" onClick={() => setChatCsvFile(null)} aria-label="Bỏ file CSV">×</button></div>}
                <div className="chat-tools">
                  <input ref={imageInputRef} className="hidden-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void handleImageUpload(event.target.files?.[0]); event.currentTarget.value = ""; }} />
                  <input ref={csvInputRef} className="hidden-file-input" type="file" accept=".csv,text/csv" onChange={(event) => { handleCsvFileSelect(event.target.files?.[0]); event.currentTarget.value = ""; }} />
                  <button className="button button-outline" type="button" disabled={Boolean(chatCsvFile)} onClick={() => imageInputRef.current?.click()}>＋ Thêm ảnh chat</button>
                  <button className="button button-outline" type="button" disabled={Boolean(chatImage)} onClick={() => csvInputRef.current?.click()}>＋ Đính kèm CSV</button>
                  <button className="button button-primary chat-send" type="button" onClick={sendChatMessage} disabled={isWorking || (!ask.trim() && !chatImage && !chatCsvFile)}>{isWorking ? "Đang xử lý..." : chatCsvFile ? "Gửi file và phân tích ↗" : "Gửi tin nhắn ↗"}</button>
                </div>
              </div>
              <p className="chat-hint">Đính kèm ảnh chat hoặc file CSV; khi gửi CSV, trợ lý sẽ tính lãi, xuất file kết quả và gợi ý kế hoạch bán.</p>
              <div className="example-list">
                <button type="button" onClick={() => applyExample("shopee")}>Áo khoác trên Shopee <span>↗</span></button>
                <button type="button" onClick={() => applyExample("tiktok")}>Son môi trên TikTok <span>↗</span></button>
                <button type="button" onClick={() => applyExample("facebook")}>Khách trả giá <span>↗</span></button>
              </div>
              <div className="assistant-actions">
                <span className={`inline-status ${statusTone}`} role="status">{statusText || (aiAvailable ? "AI sẽ gợi ý, bạn luôn được quyền sửa." : "Chưa cần API key — hãy nhập thông số bên dưới.")}</span>
              </div>
              <div className="agent-steps" aria-label="Quy trình xử lý">
                <span className={aiAvailable ? "step-done" : "step-active"}><i>1</i> Hiểu đơn hàng</span>
                <b>→</b><span><i>2</i> Tính bằng công thức</span>
                <b>→</b><span><i>3</i> Soạn câu trả lời</span>
              </div>
            </section>

            <section className="card inputs-card">
              <div className="section-heading">
                <span className="section-number">03</span>
                <div><h2>Thông tin đơn hàng</h2><p>Sửa thông số nào, kết quả cập nhật ngay.</p></div>
              </div>

              <div className="input-grid">
                <label className={isMissing("productName") ? "field field-missing" : "field"}>
                  <span className="field-label">Tên sản phẩm <span className="optional">không bắt buộc</span></span>
                  <input className="text-control" value={productName} onChange={(event) => { setProductName(event.target.value); setMissingFields((current) => current.filter((field) => field !== "productName")); setDraftOverride(null); }} placeholder="Ví dụ: Áo khoác nữ" />
                  {isMissing("productName") && <span className="missing-note">Nhập tên sản phẩm để tìm đúng phí sàn.</span>}
                </label>
                <NumericField label={params.platform === "facebook" ? "Giá đang chào" : "Giá niêm yết"} value={params.unitPrice} suffix="đ" missing={isMissing("unitPrice")} onChange={(unitPrice) => updateParams({ unitPrice })} />
                <NumericField label="Giá vốn / sản phẩm" value={params.unitCost} suffix="đ" hint="Gồm giá nhập và đóng gói." missing={isMissing("unitCost")} onChange={(unitCost) => updateParams({ unitCost })} />
                <NumericField label="Số lượng trong đơn" value={params.quantity} suffix="sp" step={1} missing={isMissing("quantity")} onChange={(quantity) => updateParams({ quantity: Math.max(1, Math.round(quantity)) })} />
                {params.platform !== "facebook" && <NumericField label="Voucher shop chịu" value={params.shopDiscount} suffix="đ" hint="Mức giảm trên mỗi sản phẩm." onChange={(shopDiscount) => updateParams({ shopDiscount })} />}
                {params.platform === "facebook" && <NumericField label="Giá khách trả" value={params.customerOffer} suffix="đ" hint="Để trống hoặc nhập 0 nếu chưa có giá trả." onChange={(customerOffer) => updateParams({ customerOffer })} />}
              </div>

              {params.platform !== "facebook" && (
                <div className="category-block">
                  <div className="category-head"><span className="field-label">Ngành hàng</span><span className="category-note">Áp phí theo bảng bạn chọn</span></div>
                  <div className={isMissing("category") ? "category-chips group-missing" : "category-chips"}>
                    {(Object.keys(categoryLabels) as Category[]).map((category) => (
                      <button key={category} type="button" className={params.category === category ? "category-chip selected" : "category-chip"} onClick={() => changeCategory(category)}>{categoryLabels[category]}</button>
                    ))}
                  </div>
                  {params.category !== "khac" && (
                    <div className="catalog-picker">
                      <input className="text-control" value={feeSearch} onChange={(event) => setFeeSearch(event.target.value)} placeholder="Tìm ngành hàng cấp 3, ví dụ: áo khoác, son môi..." aria-label="Tìm dòng ngành hàng" />
                      <select
                        className="select-control"
                        value={selectedFeeId}
                        onChange={(event) => {
                          const row = matchingFees.find((item) => item.id === event.target.value);
                          setSelectedFeeId(event.target.value);
                          setFeeChoices([]);
                          updateParams({
                            platformFeeRate: row?.rate ?? getDefaultFee(params.platform, params.category).rate,
                          });
                        }}
                        aria-label="Chọn dòng ngành hàng trong biểu phí"
                      >
                        <option value="">Mức phổ biến của ngành · {formatPercent(representativeRate)}</option>
                        {feeOptions.map((row) => (
                          <option key={row.id} value={row.id}>
                            {[row.level1, row.level2, row.level3].filter(Boolean).join(" › ")} · {formatPercent(row.rate)}
                          </option>
                        ))}
                      </select>
                      <p className="field-hint">{selectedFee ? `Mã ${selectedFee.id} · hiệu lực ${selectedFee.effectiveFrom}` : `${matchingFees.length} dòng phí trong bảng dữ liệu nguồn.`} {matchingFees.length > visibleFees.length && feeSearch && "Hiển thị tối đa 150 kết quả; nhập thêm để lọc."}</p>
                      {feeChoices.length > 0 && (
                        <div role="group" aria-label="Chọn nhóm sản phẩm">
                          <p className="field-hint">Sản phẩm thuộc nhóm nào? Mỗi nhóm có mức phí khác nhau:</p>
                          <div className="category-chips">
                            {feeChoices.map((row) => (
                              <button key={row.id} type="button" className="category-chip" onClick={() => selectFeeRow(row)}>
                                {feeRowLabel(row)} · {formatPercent(row.rate)}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {params.category === "khac" && params.platform === "shopee" && (
                    <div className="catalog-picker">
                      <RateField
                        label="Phí sàn của sản phẩm này"
                        value={params.platformFeeRate}
                        hint="Ví dụ nhập 12 nghĩa là 12% giá bán."
                        missingNote={
                          params.platformFeeRate === 0
                            ? "Bảng phí chỉ có 3 ngành. Xem Phí Cố Định của ngành này trong Kênh Người Bán Shopee rồi nhập vào đây."
                            : undefined
                        }
                        onChange={(platformFeeRate) => updateParams({ platformFeeRate: Math.min(0.9, platformFeeRate) })}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="target-block">
                <div className="target-label"><span className="field-label">Mục tiêu lãi ròng</span><span className="target-current">{formatPercent(params.targetMargin)} doanh thu</span></div>
                <div className="target-options">
                  {[0.1, 0.15, 0.2, 0.3].map((rate) => (
                    <button type="button" key={rate} className={params.targetMargin === rate ? "target-chip active" : "target-chip"} onClick={() => updateParams({ targetMargin: rate })}>{formatPercent(rate)}</button>
                  ))}
                  <RateField label="Tùy chỉnh" value={params.targetMargin} onChange={(targetMargin) => updateParams({ targetMargin: Math.min(0.8, targetMargin) })} />
                </div>
              </div>

              <details className="advanced-settings">
                <summary><span className="settings-icon">＋</span><span><b>Phí và chi phí khác</b><small>Điều chỉnh mức phí thanh toán, ship, quảng cáo và dịch vụ.</small></span><span className="summary-chevron">⌄</span></summary>
                <div className="advanced-grid">
                  {params.platform !== "facebook" && <RateField label="Phí sàn theo ngành" value={params.platformFeeRate} hint={selectedFee ? `Dòng ${selectedFee.id}` : "Mức phổ biến; có thể nhập tỷ lệ từ đơn thực tế."} onChange={(platformFeeRate) => { updateParams({ platformFeeRate: Math.min(0.9, platformFeeRate) }); setSelectedFeeId(""); }} />}
                  {params.platform !== "facebook" && <RateField label="Phí thanh toán" value={params.transactionRate} hint="Mặc định theo tài liệu sản phẩm; có thể sửa." onChange={(transactionRate) => updateParams({ transactionRate: Math.min(0.5, transactionRate) })} />}
                  {params.platform !== "facebook" && <NumericField label="Phí xử lý mỗi đơn" value={params.orderFee} suffix="đ/đơn" onChange={(orderFee) => updateParams({ orderFee })} />}
                  {params.platform !== "facebook" && <RateField label="Thuế sàn khấu trừ" value={params.taxRate} hint="Tự kiểm tra nghĩa vụ thuế của shop." onChange={(taxRate) => updateParams({ taxRate: Math.min(0.5, taxRate) })} />}
                  <NumericField label="Ship khách trả" value={params.customerShipping} suffix="đ" hint="Dùng để tính phí thanh toán." onChange={(customerShipping) => updateParams({ customerShipping })} />
                  <NumericField label="Ship shop chịu" value={params.shopShipping} suffix="đ" onChange={(shopShipping) => updateParams({ shopShipping })} />
                  {params.platform === "facebook" && <NumericField label="Phí thu hộ COD" value={params.codFee} suffix="đ" onChange={(codFee) => updateParams({ codFee })} />}
                  <RateField label="Quảng cáo / affiliate" value={params.adRate} onChange={(adRate) => updateParams({ adRate: Math.min(0.9, adRate) })} />
                  <NumericField label="Quảng cáo cố định mỗi đơn" value={params.adPerOrder} suffix="đ" onChange={(adPerOrder) => updateParams({ adPerOrder })} />
                  {params.platform !== "facebook" && <label className="toggle-field"><input type="checkbox" checked={params.voucherXtra} onChange={(event) => updateParams({ voucherXtra: event.target.checked })} /><span><b>Voucher Xtra</b><small>{params.platform === "shopee" ? "5,5%" : "5%"} giá sản phẩm, trần 50.000đ/sản phẩm.</small></span></label>}
                  {params.platform === "shopee" && <label className="toggle-field"><input type="checkbox" checked={params.piShip} onChange={(event) => updateParams({ piShip: event.target.checked })} /><span><b>PiShip</b><small>2.700đ mỗi đơn theo tài liệu đầu vào.</small></span></label>}
                </div>
                {params.platform === "facebook" && (
                  <ShippingEstimator
                    orderValue={(params.customerOffer > 0 ? params.customerOffer : params.unitPrice) * params.quantity}
                    onApply={(payer, amount) => updateParams(payer === "shop" ? { shopShipping: amount, customerShipping: 0 } : { customerShipping: amount, shopShipping: 0 })}
                  />
                )}
                {params.platform !== "facebook" && (
                  <p className="source-footnote">
                    {activeIndustryFee && !selectedFee
                      ? `Mức ngành đang lấy từ ${storageMode === "supabase" ? "Supabase" : "JSON cục bộ"}; mức trên vẫn có thể sửa.`
                      : `Nguồn mức phí: ${selectedFee?.sourceDocument ?? (params.platform === "shopee" ? "Shopee fee schedule" : "TikTok Shop standard seller fee schedule")}, hiệu lực ${feeDate}.`}
                    {activeSource && <> <a href={activeSource} target="_blank" rel="noreferrer">Mở nguồn ↗</a></>}
                  </p>
                )}
              </details>

              <div className="calculate-row">
                <button className="button button-dark" type="button" onClick={calculateOnServer} disabled={isWorking || !result}>
                  {isWorking ? "Đang xử lý..." : "Tính lại bằng công thức"}<span>↗</span>
                </button>
                <span className="calculate-hint">Kết quả tự cập nhật khi bạn sửa dữ liệu.</span>
              </div>
            </section>
          </div>

          <aside className="right-column" id="ketqua">
            <section className="result-card">
              <div className="result-topline"><span className="result-kicker">KẾT QUẢ ƯỚC TÍNH</span><span className={`profit-status ${result && result.totalProfit >= 0 ? "positive" : "negative"}`}>{result && result.totalProfit >= 0 ? "ĐANG CÓ LÃI" : "ĐANG LỖ"}</span></div>
              {result ? (
                <>
                  <p className="result-caption">Lãi ròng mỗi sản phẩm</p>
                  <details className="explain-number">
                    <summary><h2 className={result.unitProfit < 0 ? "profit-number loss" : "profit-number"}>{currency(Math.round(result.unitProfit))}</h2><span className="explain-hint"><span className="hint-default">⌄ Xem cách tính</span><span className="hint-hover">↗ Bấm để xem công thức</span></span></summary>
                    <div className="formula-panel"><b>Lãi ròng / sản phẩm = (Doanh thu − tất cả khoản trừ) ÷ số lượng</b><code>({currency(result.revenue)} − {currency(result.totalDeductions)}) ÷ {params.quantity} = {currency(result.unitProfit)}</code><p>Doanh thu {currency(result.revenue)} trừ giá vốn, phí sàn, phí thanh toán, quảng cáo, vận chuyển và thuế bên dưới.</p></div>
                  </details>
                  <div className="result-context"><details className="inline-explain"><summary>Tổng đơn {currency(Math.round(result.totalProfit))}</summary><div className="formula-panel"><b>Lãi mỗi sản phẩm × số lượng</b><code>{currency(result.unitProfit)} × {params.quantity} = {currency(result.totalProfit)}</code></div></details><span>·</span><details className="inline-explain"><summary>Biên lãi {formatPercent(result.margin)}</summary><div className="formula-panel"><b>Lãi ròng toàn đơn ÷ doanh thu</b><code>{currency(result.totalProfit)} ÷ {currency(result.revenue)} = {formatPercent(result.margin)}</code><p>Tỷ lệ này tính trên doanh thu sau khuyến mãi.</p></div></details></div>
                  <div className="profit-bar" aria-label="Phân bổ doanh thu">
                    <span className="bar-cost" style={{ width: `${revenueWidth}%` }} />
                    <span className="bar-fees" style={{ width: `${deductionsWidth}%` }} />
                    <span className="bar-profit" style={{ width: `${profitWidth}%` }} />
                  </div>
                  <div className="bar-legend"><span><i className="dot-cost" />Giá vốn</span><span><i className="dot-fees" />Phí & thuế</span><span><i className="dot-profit" />Lãi ròng</span></div>
                  <div className="result-metrics">
                    <details className="metric-explain"><summary><span>Giá hòa vốn</span><b>{currency(result.breakEvenPrice)}</b><small>{params.platform === "facebook" ? "giá bán thấp nhất để không lỗ" : "giá niêm yết / sản phẩm"}</small><i>⌄ Xem công thức</i></summary><div className="formula-panel"><b>Giải phương trình lãi = 0 để tìm giá bán</b><code>(giá vốn × số lượng + phí cố định) ÷ (số lượng × (1 − tổng phí theo %))</code><p>Giá niêm yết làm tròn lên đến đồng; phí voucher Xtra có trần 50.000đ/sản phẩm.</p></div></details>
                    <details className="metric-explain"><summary><span>Giá đạt lãi mục tiêu</span><b>{currency(result.targetPrice)}</b><small>{formatPercent(params.targetMargin)} biên lãi</small><i>⌄ Xem công thức</i></summary><div className="formula-panel"><b>Giải phương trình lãi / doanh thu = {formatPercent(params.targetMargin)}</b><code>(giá vốn × số lượng + phí cố định) ÷ (số lượng × (1 − tổng phí theo % − {formatPercent(params.targetMargin)}))</code><p>Cộng lại voucher shop chịu và làm tròn giá lên. Phí cố định gồm phí đơn, phí thanh toán trên ship khách trả, ship shop chịu, COD và quảng cáo cố định.</p></div></details>
                  </div>
                  <div className="result-note"><span>✦</span><p>{facebookPriceAdvice ?? (result.unitProfit >= 0 ? `Ở mức giá hiện tại, mỗi sản phẩm đóng góp khoảng ${currency(Math.round(result.unitProfit))} vào lãi ròng.` : `Mỗi sản phẩm đang âm khoảng ${currency(Math.abs(Math.round(result.unitProfit)))}. Xem lại giá bán hoặc chi phí.`)}</p></div>
                  <details className="breakdown" open>
                    <summary><span>Chi tiết khoản trừ</span><b>{currency(result.totalDeductions)}</b><i>⌄</i></summary>
                    <div className="breakdown-list">
                      {result.deductions.map((deduction) => <details className="deduction-explain" key={deduction.label}><summary><span>{deduction.label}</span><b>{deduction.amount > 0 ? `− ${currency(deduction.amount)}` : currency(0)}</b><i>ⓘ</i></summary><p>{deductionFormula(deduction.label, params, result)}</p></details>)}
                      <div className="breakdown-total"><span>Doanh thu sau khuyến mãi</span><b>{currency(result.revenue)}</b></div>
                    </div>
                  </details>
                </>
              ) : (
                <div className="invalid-result"><span>!</span><b>Kiểm tra lại thông số</b><p>Giá giảm phải thấp hơn giá niêm yết và các mức phí cần hợp lệ.</p></div>
              )}
            </section>

            <section className="message-card">
              <div className="message-heading"><div><span className="result-kicker">TRẢ LỜI KHÁCH HÀNG</span><h2>Tin nhắn gợi ý</h2></div><span className="message-spark">✳</span></div>
              <p className="message-intro">Dùng mẫu tự động hoặc nhờ AI viết lại lời cho tự nhiên hơn.</p>
              <textarea className="message-editor" value={messageValue} onChange={(event) => setDraftOverride(event.target.value)} aria-label="Tin nhắn gợi ý có thể chỉnh sửa" />
              <div className="message-actions">
                <button className="button button-primary" type="button" onClick={copyMessage}>{copied ? "Đã chép ✓" : "Chép tin nhắn"}</button>
                <button className="button button-outline" type="button" onClick={writeMessage} disabled={isWorking}>{aiAvailable ? "✦ Nhờ AI viết" : "✦ Tạo tin mẫu"}</button>
              </div>
              <p className="message-safety">{aiAvailable ? "AI chỉ viết lời. Mọi con số vẫn lấy từ công thức." : "Tin mẫu chạy hoàn toàn cục bộ, không cần API key."}</p>
            </section>

            <div className="source-card">
              <span className="source-icon">i</span>
              <p><b>Kiểm tra phí trước khi chốt.</b> Danh mục đang dùng biểu phí shop thường từ tài liệu nguồn: Shopee hiệu lực 23/05/2026, TikTok Shop hiệu lực 03/07/2026. TikTok Mall có bảng riêng. Chính sách có thể thay đổi; hãy mở nguồn hoặc nhập phí thực tế của shop.</p>
            </div>
          </aside>
        </div>

        <footer className="app-footer">
          <span>PROFIT ASSISTANT <i>•</i> MOMO TECHDAY 2026</span>
          <span>Không tư vấn thuế. Mọi mức phí và giả định đều có thể chỉnh sửa.</span>
        </footer>
      </main>
    </div>
  );
}

function deductionFormula(label: string, params: OrderCalculationInput, result: OrderCalculation) {
  const revenue = currency(result.revenue);
  const quantity = params.quantity;
  switch (label) {
    case "Phí sàn theo ngành": return params.platform === "facebook" ? "Không áp dụng phí sàn trên Facebook trong công cụ này." : `${revenue} doanh thu × ${formatPercent(params.platformFeeRate)} phí ngành hàng đang chọn.`;
    case "Phí thanh toán": return params.platform === "facebook" ? "Không áp dụng phí thanh toán sàn trên Facebook trong công cụ này." : `(${revenue} doanh thu + ${currency(params.customerShipping)} ship khách trả) × ${formatPercent(params.transactionRate)}.`;
    case "Phí cố định theo đơn": return params.platform === "facebook" ? "Không áp dụng phí xử lý đơn của sàn trên Facebook trong công cụ này." : `${currency(params.orderFee)} phí cố định / đơn.`;
    case "Voucher Xtra": return params.platform === "facebook" || !params.voucherXtra ? "Chưa bật Voucher Xtra nên khoản phí hiện tại là 0đ." : `Min(${currency(result.salePricePerUnit)} × ${params.platform === "tiktok" ? "5%" : "5,5%"}, 50.000đ) × ${quantity} sản phẩm.`;
    case "PiShip": return params.platform !== "shopee" || !params.piShip ? "Chưa bật PiShip (chỉ áp dụng Shopee) nên khoản phí hiện tại là 0đ." : "2.700đ phí PiShip mỗi đơn.";
    case "Quảng cáo": return `${revenue} doanh thu × ${formatPercent(params.adRate)} + ${currency(params.adPerOrder)} quảng cáo cố định / đơn.`;
    case "Ship shop chịu và COD": return `${currency(params.shopShipping)} shop chịu + ${currency(params.codFee)} phí COD.`;
    case "Thuế sàn khấu trừ": return params.platform === "facebook" ? "Công cụ hiện không tự tính thuế cho đơn Facebook; hãy tự kiểm tra nghĩa vụ thuế của shop." : `${revenue} doanh thu × ${formatPercent(params.taxRate)} thuế suất đã nhập.`;
    case "Giá vốn": return `${currency(params.unitCost)} giá vốn / sản phẩm × ${quantity} sản phẩm.`;
    default: return "Khoản trừ này lấy từ các thông số đơn hàng hiện tại.";
  }
}

function categorySlug(category: Category) {
  if (category === "thoi_trang") return "fashion";
  if (category === "van_phong_pham") return "office_supplies";
  if (category === "sac_dep") return "beauty";
  return "other";
}

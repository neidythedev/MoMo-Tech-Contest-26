"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FeeMatchResult } from "@/lib/agents/fee-matcher";
import type feeCatalogData from "@/lib/fees/fee-catalog.json";
import AppFrame from "./app-frame";
import ShippingEstimator from "./shipping-estimator";
import PaymentComparison from "./payment-comparison";
import { PLATFORM_NAMES, resultCsvRows } from "@/lib/portfolio/analyze";
import { analysisSummary, analyzeCsvText, PORTFOLIO_STORAGE_KEY, type StoredPortfolio } from "@/lib/portfolio/client";
import { toCsv } from "@/lib/portfolio/csv";
import { saveOrders } from "@/lib/orders/client";
import { tokenize } from "@/lib/fees/text";
import { buildCustomerReply } from "@/lib/calc/customer-reply";
import {
  calculateOrder,
  getRepresentativeRate,
  priceForUnitProfit,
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
type ChatMessage = { role: "assistant" | "user"; content: string; imageUrl?: string; fileName?: string; csvContent?: string; csvPreview?: CsvPreviewRow[]; dashboardLink?: boolean };
type CsvPreviewRow = { name: string; shopeeProfit: number | null; tiktokProfit: number | null; best: string };

/** Thông tin đơn hàng AI cần đọc được từ tin nhắn; thiếu ô nào thì tô đỏ ô đó. */
type OrderField =
  | "platform" | "category" | "productName" | "unitPrice" | "unitCost" | "quantity"
  | "paymentMethod" | "pickProvince" | "pickWard" | "province" | "ward" | "weightGrams";

type ShippingConversation = {
  shippingPayer: "shop" | "customer" | null;
  paymentMethod: "cod" | "prepaid" | null;
  pickProvince: string | null;
  pickWard: string | null;
  province: string | null;
  ward: string | null;
  weightGrams: number | null;
  shippingAmountKnown: boolean;
};

const emptyShippingConversation = (): ShippingConversation => ({
  shippingPayer: "shop",
  paymentMethod: null,
  pickProvince: null,
  pickWard: null,
  province: null,
  ward: null,
  weightGrams: null,
  shippingAmountKnown: false,
});

const orderFieldLabels: Record<OrderField, string> = {
  platform: "sàn bán",
  category: "ngành hàng",
  productName: "tên sản phẩm",
  unitPrice: "giá bán",
  unitCost: "giá vốn",
  quantity: "số lượng",
  paymentMethod: "hình thức thanh toán (COD hay chuyển trước)",
  pickProvince: "tỉnh/thành nơi gửi",
  pickWard: "phường/xã nơi gửi",
  province: "tỉnh/thành nơi nhận",
  ward: "phường/xã nơi nhận",
  weightGrams: "cân nặng kiện hàng (gram)",
};

const categoryLabels: Record<Category, string> = {
  thoi_trang: "Thời trang",
  van_phong_pham: "Văn phòng phẩm",
  sac_dep: "Sắc đẹp",
  khac: "Ngành khác",
};
/** Ngành có trong bảng phí; "Ngành khác" không hiện thành nút, chỉ dùng khi trợ lý không xếp được ngành. */
const CATEGORY_CHIPS: Category[] = ["thoi_trang", "van_phong_pham", "sac_dep"];

const sourceLinks: Record<"shopee" | "tiktok", string> = {
  shopee: "https://banhang.shopee.vn/edu/article/2139",
  tiktok: "https://seller-vn.tiktok.com/university/essay?knowledge_id=3396736626312961",
};

const initialParams: OrderCalculationInput = {
  platform: "shopee",
  category: "thoi_trang",
  unitPrice: 0,
  customerOffer: 0,
  unitCost: 0,
  quantity: 1,
  shopDiscount: 0,
  platformFeeRate: 0.165,
  transactionRate: 0.06,
  taxRate: 0.015,
  orderFee: 3_000,
  customerShipping: 0,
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

function desiredUnitProfitFromMessage(message: string): number | null {
  const unit = "(?:(?:mỗi|một)\\s*(?:đôi|sản phẩm|sp|cái|chiếc)|/\\s*(?:đôi|sp|sản phẩm))";
  const amountMatch = new RegExp(
    `(?:lãi|lời|lợi nhuận)(?:\\s*ròng)?(?:\\s*mục tiêu)?\\s*(?:${unit}\\s*)?(?:là|đạt|khoảng)?\\s*([\\d][\\d.,]*)\\s*(k|nghìn|ngàn|triệu)?(?:\\s*${unit})?`,
    "iu",
  ).exec(message);
  if (!amountMatch || !new RegExp(unit, "iu").test(amountMatch[0])) return null;
  const amount = amountMatch[2]
    ? Number(amountMatch[1].replace(",", ".")) * (amountMatch[2].toLowerCase() === "triệu" ? 1_000_000 : 1_000)
    : Number(amountMatch[1].replace(/[.,]/g, ""));
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function explicitPerItemPrice(message: string, kind: "retail" | "wholesale"): number | null {
  const cue = kind === "wholesale"
    ? /(?:giá\s*sỉ|bán\s*sỉ|sỉ\s+\d|khách\s*(?:chốt|trả)|chốt\s+giá)/iu
    : /(?:giá\s*lẻ|bán\s*lẻ)/iu;
  if (!cue.test(message)) return null;
  const match = /mỗi\s+(?:1\s*)?(?:đôi|sản phẩm|sp|cái|chiếc)\s*(?:(?:là|giá)\s*)?([\d][\d.,]*)\s*(k|nghìn|ngàn|triệu|tr|đồng|đ)?/iu.exec(message);
  if (!match) return null;
  const amount = match[2]
    ? Number(match[1].replace(",", ".")) * (["triệu", "tr"].includes(match[2].toLowerCase()) ? 1_000_000 : ["k", "nghìn", "ngàn"].includes(match[2].toLowerCase()) ? 1_000 : 1)
    : Number(match[1].replace(/[.,]/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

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

/** Ô trợ lý cần hỏi khi tin nhắn không có. */
function requiredFields(platform: Platform): OrderField[] {
  const base = platform === "facebook"
    ? ["platform", "productName", "unitPrice", "unitCost", "quantity", "paymentMethod"] as OrderField[]
    : ["platform", "category", "productName", "unitPrice", "unitCost"] as OrderField[];
  return base;
}

/** Cùng một món nếu cùng các từ (không phân biệt hoa thường, dấu cách). */
function sameProduct(a: string, b: string): boolean {
  return tokenize(a, true).join(" ") === tokenize(b, true).join(" ");
}

function imagePayloadFromDataUrl(dataUrl: string): { mimeType: "image/jpeg" | "image/png" | "image/webp"; data: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl);
  return match ? { mimeType: match[1] as "image/jpeg" | "image/png" | "image/webp", data: match[2] } : null;
}

/** Nhắc phần ship: Facebook shop tự gửi hàng nên ship ảnh hưởng thẳng tới lãi. */
function shippingNote(
  fields: { customerShipping?: number | null; shopShipping?: number | null; codFee?: number | null },
): string {
  const read: string[] = [];
  if (fields.customerShipping != null) read.push(`khách trả ship ${currency(fields.customerShipping)}`);
  if (fields.shopShipping != null) read.push(`shop chịu ship ${currency(fields.shopShipping)}`);
  if (fields.codFee != null) read.push(`phí COD ${currency(fields.codFee)}`);
  if (read.length > 0) return ` Phần ship mình đọc được: ${read.join(", ")}.`;
  return "";
}

/** Tin nhắn gửi khách: chỉ giá, số lượng, ship; không có lãi hay giá vốn của shop. */
function makeTemplate(params: OrderCalculationInput, result: OrderCalculation, productName: string) {
  return buildCustomerReply(params, result, productName).text;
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
  emptyWhenMissing = false,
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
  emptyWhenMissing?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className={missing ? "field field-missing" : "field"}>
      <span className="field-label">{label}</span>
      <span className="input-wrap">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          // Trong lúc gõ giữ đúng chữ người dùng nhập (cho phép xoá trống), rời ô thì hiện lại số đã chuẩn hoá.
          value={draft ?? (emptyWhenMissing && missing ? "" : value)}
          onChange={(event) => {
            setDraft(event.target.value);
            onChange(Number(event.target.value) || 0);
          }}
          onBlur={() => setDraft(null)}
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
  const [draft, setDraft] = useState<string | null>(null);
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
          value={draft ?? Number((value * 100).toFixed(3))}
          onChange={(event) => {
            setDraft(event.target.value);
            onChange((Number(event.target.value) || 0) / 100);
          }}
          onBlur={() => setDraft(null)}
        />
        <span className="input-suffix">%</span>
      </span>
      {missingNote && <span className="missing-note">{missingNote}</span>}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export default function Calculator({ feeCatalog }: Props) {
  const [params, setParams] = useState({
    ...initialParams,
  });
  const [productName, setProductName] = useState("");
  const [selectedFeeId, setSelectedFeeId] = useState("");
  /** Bảng phí đang dùng: bản đóng gói sẵn, rồi đổi sang bảng đã duyệt trong database khi tải xong. */
  const [catalog, setCatalog] = useState(feeCatalog);
  /** Các dòng phí để người bán chọn khi tên sản phẩm khớp nhiều nhóm khác mức phí. */
  const [feeChoices, setFeeChoices] = useState<FeeCatalogRow[]>([]);
  const [missingFields, setMissingFields] = useState<OrderField[]>([]);
  const [chatShipping, setChatShipping] = useState<ShippingConversation>(emptyShippingConversation);
  const isMissing = (field: OrderField) => missingFields.includes(field);
  const [ask, setAsk] = useState("");
  const [chatImage, setChatImage] = useState<{ dataUrl: string; mimeType: "image/jpeg" | "image/png" | "image/webp" } | null>(null);
  const [chatCsvFile, setChatCsvFile] = useState<File | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [orderSaveNote, setOrderSaveNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  /** Cột kết quả mặc định thu gọn; mỗi lần tính xong thì tăng số đếm để dải kết quả nháy báo. */
  const [resultCollapsed, setResultCollapsed] = useState(true);
  const [resultUpdates, setResultUpdates] = useState(0);
  const [seenResultUpdates, setSeenResultUpdates] = useState(0);
  const [conversation, setConversation] = useState<ChatMessage[]>([
    { role: "assistant", content: "Chào bạn! Kể mình nghe về đơn hàng hoặc dán tin nhắn khách. Mình sẽ hỏi thêm nếu còn thiếu dữ liệu, rồi giải thích cách tính lãi." },
  ]);
  const [draftOverride, setDraftOverride] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("");
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [aiAvailable, setAiAvailable] = useState(false);
  /** Đã biết chắc máy chủ có Gemini hay chưa (trang vừa mở thì chưa biết). */
  const [aiChecked, setAiChecked] = useState(false);
  const [storageMode, setStorageMode] = useState<"local-json" | "supabase">("local-json");
  const [industryRates, setIndustryRates] = useState<FeeIndustryRow[]>([]);
  const [isWorking, setIsWorking] = useState(false);
  const [copied, setCopied] = useState(false);
  const userEditedRef = useRef(false);
  /** Đã có tin nhắn đơn hàng nào trong chat chưa; tin đầu tiên luôn là một đơn mới. */
  const chatOrderStartedRef = useRef(false);
  /** Vị trí lượt chat bắt đầu đơn hiện tại để không gửi nhầm ảnh đơn cũ. */
  const chatOrderStartIndexRef = useRef(0);
  const [chatOrderStarted, setChatOrderStarted] = useState(false);
  /** Sàn đang chọn, để bỏ kết quả dò phí trả về muộn của sàn cũ. */
  const platformRef = useRef(params.platform);
  useEffect(() => {
    platformRef.current = params.platform;
  }, [params.platform]);

  // Menu "+" đóng khi bấm ra ngoài hoặc nhấn Esc.
  useEffect(() => {
    if (!attachMenuOpen) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!attachMenuRef.current?.contains(event.target as Node)) setAttachMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAttachMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [attachMenuOpen]);

  const matchingFees = useMemo(
    () => catalog.filter((row) => row.platform === params.platform && row.category === params.category),
    [catalog, params.platform, params.category],
  );
  /** Danh sách dòng phí nhóm theo "cấp 1 › cấp 2", để chọn thẳng trong ô thả xuống. */
  const feeGroups = useMemo(() => {
    const sorted = [...matchingFees].sort((a, b) =>
      [a.level1, a.level2, a.level3].join(" ").localeCompare([b.level1, b.level2, b.level3].join(" "), "vi"),
    );
    return [...Map.groupBy(sorted, (row) => `${row.level1} › ${row.level2}`).entries()];
  }, [matchingFees]);
  const selectedFee = matchingFees.find((row) => row.id === selectedFeeId);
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
  /** Shopee, TikTok: người bán đặt giá niêm yết cho từng món, không chốt từng đơn như Facebook. */
  const isMarketplace = params.platform !== "facebook";
  /** Shopee "Ngành khác" chưa có phí sàn: không báo lãi với phí 0% (lãi sẽ cao hơn thực tế). */
  const needsFeeInput = params.platform === "shopee" && params.category === "khac" && params.platformFeeRate === 0;
  /** Chưa có dữ liệu đầu vào thì không hiện phép tính mẫu ở cột kết quả. */
  const missingPrice =
    missingFields.includes("unitCost") ||
    missingFields.includes("unitPrice") ||
    params.unitPrice <= 0 ||
    (!chatOrderStarted && params.unitCost <= 0) ||
    (params.platform !== "facebook" && !productName.trim());
  const missingChatShipping = params.platform === "facebook" && chatOrderStarted && !chatShipping.shippingAmountKnown;
  const missingChatInfo = chatOrderStarted && missingFields.length > 0;
  const shownResult = needsFeeInput || missingPrice || missingChatShipping || missingChatInfo ? null : result;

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
        setAiChecked(true);
        setStorageMode(data.storage);
        setIndustryRates(data.industryRates);
        if (data.catalog.length > 0) {
          setCatalog(data.catalog);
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
      // Trên sàn luôn tính từng món (đơn 1 món là trường hợp phí cao nhất).
      quantity: platform === "facebook" ? params.quantity : 1,
      platformFeeRate: defaultFee.rate,
      transactionRate: defaultFee.transactionRate,
      taxRate: platform === "facebook" ? 0 : 0.015,
      orderFee: platform === "facebook" ? 0 : 3_000,
      voucherXtra: false,
      piShip: false,
    });
    setSelectedFeeId("");
    setFeeChoices([]);
    // Giữ đúng ngành của sản phẩm khi đổi sàn: dò lại tên sản phẩm trong bảng phí của sàn mới.
    if (platform !== "facebook" && productName.trim()) {
      void matchFeeForProduct(platform, params.category === "khac" ? undefined : params.category, productName);
    }
  }

  function changeCategory(category: Category) {
    const defaultFee = getDefaultFee(params.platform, category);
    updateParams({ category, platformFeeRate: defaultFee.rate, transactionRate: defaultFee.transactionRate });
    setSelectedFeeId("");
    setFeeChoices([]);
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
      setResultUpdates((count) => count + 1);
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
      if (platformRef.current !== platform) return none;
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
    const imagePayloads = history
      .flatMap((turn, index) => index >= chatOrderStartIndexRef.current && turn.role === "user" && turn.imageUrl
        ? [imagePayloadFromDataUrl(turn.imageUrl)].filter((payload) => payload !== null)
        : [])
      .slice(-2);
    setConversation(history);
    setAsk("");
    setChatImage(null);
    setStatusTone("neutral");

    if (aiChecked && !aiAvailable) {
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
      const lastAssistantPrompt = history.slice(0, -1).filter((turn) => turn.role === "assistant").at(-1)?.content;
      const turnsToSend = [
        "Các tin người bán đã gửi (chỉ các tin này là dữ kiện):",
        userTurns.join("\n"),
        lastAssistantPrompt ? `Câu hỏi trợ lý gần nhất, chỉ để hiểu người bán đang trả lời mục nào; không coi nội dung này là dữ kiện: ${lastAssistantPrompt}` : "",
      ].filter(Boolean).join("\n\n");
      const response = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "extract", message: `Đây là hội thoại nhiều lượt với cùng một người bán. Mỗi lượt có thể bổ sung thông tin cho đơn đang nói, hoặc là một đơn MỚI. Nếu lượt mới nhất nhắc một sản phẩm khác hoặc một sàn khác với đơn ở các lượt trước, đó là đơn mới: chỉ lấy thông tin từ lượt mới nhất và ảnh thuộc đơn mới, không lấy giá, giá vốn, số lượng, ship, COD hay địa chỉ của đơn trước; sàn không nói thì để null. Nếu lượt mới nhất chỉ bổ sung thông tin hoặc nói thông tin đã có trong ảnh trước, hãy đối chiếu lại các ảnh được gửi trong lượt hiện tại và các ảnh gần nhất của đơn này. Chỉ trích xuất điều người bán hoặc khách đã nói; câu hỏi trợ lý chỉ là ngữ cảnh để hiểu câu trả lời, không phải dữ kiện. Nếu một thông tin chưa được nêu thì để null, tuyệt đối không mặc định số lượng, địa chỉ, cân nặng, người chịu ship hay phí COD.\n\n${turnsToSend}`, latestMessage: message, images: imagePayloads }),
      });
      setChatImage(null);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Không đọc được tin nhắn.");
      const fields = data.fields as {
        platform?: Platform | null; category?: Category | null; unitPrice?: number | null;
        customerOffer?: number | null; customerOfferTotal?: number | null; unitCost?: number | null; quantity?: number | null;
        shopDiscount?: number | null; targetMargin?: number | null; productName?: string | null;
        customerShipping?: number | null; shopShipping?: number | null; codFee?: number | null;
        shippingPayer?: "shop" | "customer" | null; paymentMethod?: "cod" | "prepaid" | null;
        pickProvince?: string | null; pickWard?: string | null; province?: string | null; ward?: string | null; weightGrams?: number | null;
      };
      // Đơn mới (tin nhắn đầu, đổi sàn hoặc đổi món): không mang giá khách trả, ship, COD... của đơn trước sang.
      const aiName = fields.productName?.trim() ?? "";
      const isNewOrder = !chatOrderStartedRef.current
        || Boolean(fields.platform && fields.platform !== params.platform)
        || Boolean(aiName && productName.trim() && !sameProduct(aiName, productName));
      const orderUserTurns = history
        .slice(isNewOrder ? history.length - 1 : chatOrderStartIndexRef.current)
        .filter((turn) => turn.role === "user")
        .map((turn) => turn.content);
      const orderUserText = orderUserTurns.join("\n");
      // Don't accept a number as unit cost unless the seller explicitly described it as cost/purchase price.
      const hasExplicitUnitCost = /(?:giá\s*vốn|giá\s*nhập|tiền\s*nhập|nhập\s*hàng|mua\s*vào|cost)/iu.test(orderUserText);
      const extractedUnitCost = hasExplicitUnitCost
        ? fields.unitCost
        : fields.unitCost != null ? 0 : null;
      const latestWholesalePrice = explicitPerItemPrice(message, "wholesale");
      const latestRetailPrice = explicitPerItemPrice(message, "retail");
      const customerOfferTotal = latestWholesalePrice == null ? fields.customerOfferTotal : null;
      const offerQuantity = fields.quantity ?? (isNewOrder ? null : params.quantity);
      const offerPerUnit = latestWholesalePrice ?? (customerOfferTotal != null
        ? offerQuantity && offerQuantity > 0 ? Math.round(customerOfferTotal / offerQuantity) : null
        : fields.customerOffer);
      chatOrderStartedRef.current = true;
      setChatOrderStarted(true);
      if (isNewOrder) chatOrderStartIndexRef.current = history.length - 1;
      const base: OrderCalculationInput = isNewOrder
        ? { ...params, unitPrice: 0, unitCost: 0, customerOffer: 0, shopDiscount: 0, quantity: 1, customerShipping: 0, shopShipping: 0, codFee: 0 }
        : params;
      const previousShipping = isNewOrder ? emptyShippingConversation() : chatShipping;
      const nextShipping: ShippingConversation = {
        shippingPayer: fields.shippingPayer ?? previousShipping.shippingPayer ?? "shop",
        paymentMethod: fields.paymentMethod ?? previousShipping.paymentMethod,
        pickProvince: fields.pickProvince ?? previousShipping.pickProvince,
        pickWard: fields.pickWard ?? previousShipping.pickWard,
        province: fields.province ?? previousShipping.province,
        ward: fields.ward ?? previousShipping.ward,
        weightGrams: fields.weightGrams ?? previousShipping.weightGrams,
        shippingAmountKnown: previousShipping.shippingAmountKnown,
      };
      const explicitShippingAmount =
        (fields.customerShipping != null || fields.shopShipping != null) &&
        (fields.shippingPayer != null || (fields.customerShipping ?? 0) > 0 || (fields.shopShipping ?? 0) > 0);
      const addressOrWeightChanged = !isNewOrder && (
        (fields.pickProvince != null && fields.pickProvince !== previousShipping.pickProvince) ||
        (fields.pickWard != null && fields.pickWard !== previousShipping.pickWard) ||
        (fields.province != null && fields.province !== previousShipping.province) ||
        (fields.ward != null && fields.ward !== previousShipping.ward) ||
        (fields.weightGrams != null && fields.weightGrams !== previousShipping.weightGrams) ||
        (fields.shippingPayer != null && fields.shippingPayer !== previousShipping.shippingPayer)
      );
      if (explicitShippingAmount) nextShipping.shippingAmountKnown = true;
      else if (addressOrWeightChanged || isNewOrder) nextShipping.shippingAmountKnown = false;
      const nextPlatform = fields.platform ?? params.platform;
      const nextCategory = fields.category ?? params.category;
      const nextProductName = aiName || (!isNewOrder ? productName.trim() : "") || "sản phẩm";
      // Cùng món, cùng sàn, đã khớp dòng phí: giữ nguyên dòng phí, không đặt lại về mức phổ biến.
      const keptFee = !isNewOrder && !fields.category && nextPlatform === params.platform ? selectedFee : undefined;
      const defaultFee = getDefaultFee(nextPlatform, nextCategory);
      let nextParams: OrderCalculationInput = {
        ...base,
        platform: nextPlatform,
        category: keptFee ? params.category : nextCategory,
        platformFeeRate: keptFee ? params.platformFeeRate : defaultFee.rate,
        unitPrice: latestRetailPrice ?? (latestWholesalePrice != null ? base.unitPrice : fields.unitPrice ?? base.unitPrice),
        customerOffer: offerPerUnit ?? base.customerOffer,
        unitCost: extractedUnitCost ?? base.unitCost,
        quantity: nextPlatform === "facebook" ? fields.quantity ?? base.quantity : 1,
        shopDiscount: fields.shopDiscount ?? base.shopDiscount,
        targetMargin: fields.targetMargin ?? base.targetMargin,
        // Shop chịu ship thì khách không trả ship.
        customerShipping: fields.customerShipping ?? (fields.shopShipping != null ? 0 : base.customerShipping),
        shopShipping: fields.shopShipping ?? base.shopShipping,
        // GHTK miễn phí dịch vụ thu hộ COD; phần cước giao hàng được tính riêng từ API.
        codFee: fields.codFee ?? (nextPlatform === "facebook" ? 0 : base.codFee),
        transactionRate: keptFee ? params.transactionRate : defaultFee.transactionRate,
        taxRate: nextPlatform === "facebook" ? 0 : 0.015,
        orderFee: nextPlatform === "facebook" ? 0 : 3_000,
      };
      if (fields.shippingPayer == null) {
        if ((fields.customerShipping ?? 0) > 0 && fields.shopShipping == null) nextShipping.shippingPayer = "customer";
        else if ((fields.shopShipping ?? 0) > 0 && fields.customerShipping == null) nextShipping.shippingPayer = "shop";
      }
      if (isNewOrder || nextPlatform === "facebook") setChatShipping(nextShipping);
      updateParams(nextParams);
      setProductName(aiName || (!isNewOrder ? productName.trim() : ""));
      if (!keptFee) {
        setSelectedFeeId("");
        setFeeChoices([]);
      }
      setStatusText("Đang đối chiếu nhóm phí sản phẩm...");

      const knownCategory = fields.category && fields.category !== "khac" ? fields.category : undefined;
      const { note: feeNote, foundCategory, foundRate } = keptFee
        ? { note: ` Phí sàn theo đúng nhóm ${feeRowLabel(keptFee)} (${formatPercent(keptFee.rate)}).`, foundCategory: keptFee.category as Category, foundRate: keptFee.rate }
        : await matchFeeForProduct(nextPlatform, knownCategory, aiName || productName.trim());
      if (foundRate !== null || foundCategory) {
        nextParams = {
          ...nextParams,
          ...(foundRate !== null ? { platformFeeRate: foundRate } : {}),
          ...(foundCategory ? { category: foundCategory } : {}),
        };
      }
      let notes = feeNote + shippingNote(fields);
      // A follow-up may only say "I want 18,000 net profit"; keep the per-item basis
      // from an earlier user message in this same order instead of sending it to Gemini.
      const desiredUnitProfit = desiredUnitProfitFromMessage(message) ?? desiredUnitProfitFromMessage(orderUserText);
      if (desiredUnitProfit == null && customerOfferTotal != null && offerQuantity != null && offerQuantity > 0) {
        notes += ` Giá sỉ ${currency(customerOfferTotal)} cho cả ${offerQuantity} sản phẩm, tương đương ${currency(offerPerUnit ?? 0)}/sản phẩm.`;
      }
      // Đơn mới: hỏi mọi ô bắt buộc tin nhắn chưa có. Tin tiếp theo của cùng đơn: chỉ hỏi ô vẫn còn thiếu.
      const stillAsking = (field: OrderField) => isNewOrder || missingFields.includes(field);
      const missingKeys = requiredFields(nextPlatform).filter((field) => {
        if (field === "paymentMethod") return nextPlatform === "facebook" && !nextShipping.paymentMethod;
        if (field === "productName") return !aiName && (isNewOrder || !productName.trim());
        if (field === "category") return !fields.category && !foundCategory && stillAsking(field);
        if (field === "unitCost") return (!hasExplicitUnitCost && fields.unitCost != null) || (extractedUnitCost == null && (isNewOrder || missingFields.includes(field)));
        return fields[field] == null && stillAsking(field);
      });
      if (nextPlatform === "facebook" && !nextShipping.shippingAmountKnown) {
        for (const field of ["pickProvince", "pickWard", "province", "ward", "weightGrams"] as const) {
          if (nextShipping[field] == null) missingKeys.push(field);
        }
      }
      const missing = missingKeys.map((field) => orderFieldLabels[field]);
      if (feeNote.includes("khớp nhiều nhóm phí")) missing.push("nhóm phí sản phẩm");
      if (nextPlatform === "shopee" && (foundCategory ?? nextCategory) === "khac") missing.push("tỉ lệ phí sàn");

      if (missing.length > 0) {
        setMissingFields(missingKeys);
        const missingList = missing.join(", ");
        const imageContext = imagePayloads.length > 0 ? "Mình đã xem lại ảnh và tin nhắn, " : "Mình đã đọc tin nhắn, ";
        setConversation([...history, {
          role: "assistant",
          content: `${imageContext}nhưng chưa đọc rõ ${missingList}.${notes} Bạn bổ sung giúp mình nhé${imagePayloads.length > 0 ? ", hoặc gửi ảnh rõ hơn" : ""}.`,
        }]);
        setStatusText(`Còn thiếu ${missingList}.`);
        setStatusTone("neutral");
      } else {
        setMissingFields([]);
        if (nextPlatform === "facebook" && !nextShipping.shippingAmountKnown) {
          setStatusText("Đang tính phí ship...");
          const salePrice = nextParams.customerOffer > 0 ? nextParams.customerOffer : nextParams.unitPrice - nextParams.shopDiscount;
          const shippingResponse = await fetch("/api/shipping/quote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pickProvince: nextShipping.pickProvince,
              pickWard: nextShipping.pickWard,
              province: nextShipping.province,
              ward: nextShipping.ward,
              weightGrams: nextShipping.weightGrams,
              value: Math.max(0, Math.round(salePrice * nextParams.quantity)),
            }),
          });
          const shippingData = await shippingResponse.json();
          if (!shippingResponse.ok) {
            throw new Error(shippingData.error ?? "Chưa tính được phí ship. Kiểm tra địa chỉ rồi thử lại.");
          }
          const quote = shippingData as { total: number; source: "ghtk" | "estimate" };
          nextParams = {
            ...nextParams,
            customerShipping: nextShipping.shippingPayer === "customer" ? quote.total : 0,
            shopShipping: nextShipping.shippingPayer === "shop" ? quote.total : 0,
          };
          const shippingWithQuote = { ...nextShipping, shippingAmountKnown: true };
          setChatShipping(shippingWithQuote);
          notes += quote.source === "ghtk"
            ? ` Đã lấy phí ship trực tiếp từ GHTK: ${currency(quote.total)}; ${nextShipping.shippingPayer === "shop" ? "shop" : "khách"} chịu phí.`
            : ` GHTK chưa khả dụng nên đã dùng mức tạm tính trong bảng ship: ${currency(quote.total)}; ${nextShipping.shippingPayer === "shop" ? "shop" : "khách"} chịu phí.`;
          if (nextShipping.paymentMethod === "cod") notes += " GHTK miễn phí dịch vụ thu hộ COD.";
          updateParams(nextParams);
        }
        if (foundRate !== null) updateParams({ platformFeeRate: foundRate, category: foundCategory ?? nextCategory });
        try {
          let requiredSalePrice: number | null = null;
          if (desiredUnitProfit != null) {
            requiredSalePrice = priceForUnitProfit(nextParams, desiredUnitProfit);
            if (requiredSalePrice != null && nextPlatform === "facebook") {
              const currentSalePrice = nextParams.customerOffer > 0 ? nextParams.customerOffer : nextParams.unitPrice;
              const offerRatio = nextParams.unitPrice > 0 && currentSalePrice > 0
                ? currentSalePrice / nextParams.unitPrice
                : 1;
              const newListPrice = Math.ceil(requiredSalePrice / offerRatio);
              const newCustomerOffer = Math.ceil(newListPrice * offerRatio);
              nextParams = { ...nextParams, unitPrice: newListPrice, customerOffer: newCustomerOffer };
              updateParams(nextParams);
            } else if (requiredSalePrice != null) {
              nextParams = { ...nextParams, unitPrice: requiredSalePrice + nextParams.shopDiscount };
              updateParams(nextParams);
            }
          }
          const calculated = calculateOrder(nextParams);
          let answer = desiredUnitProfit != null
            ? requiredSalePrice == null
              ? `Với các chi phí hiện tại, mình chưa tìm được mức giá trong giới hạn tính toán để đạt lãi ${currency(desiredUnitProfit)}/sản phẩm. Bạn kiểm tra lại giá vốn và phí ship nhé.${notes ? `\n\n${notes.trim()}` : ""}`
              : `Để đạt ít nhất ${currency(desiredUnitProfit)} lãi ròng mỗi đôi, giá sỉ cần khoảng ${currency(nextParams.customerOffer)}/đôi (tổng ${currency(nextParams.customerOffer * nextParams.quantity)} cho ${nextParams.quantity} đôi). Giữ tỷ lệ giảm giá hiện tại, giá lẻ nên tăng lên khoảng ${currency(nextParams.unitPrice)}/đôi. Mình đã cập nhật hai mức giá này vào bảng; lãi sau cập nhật khoảng ${currency(calculated.unitProfit)}/đôi.${notes ? `\n\n${notes.trim()}` : ""}`
            : `Mình hiểu đơn ${nextProductName}: ${categoryLabels[nextParams.category]} trên ${nextPlatform === "tiktok" ? "TikTok Shop" : nextPlatform === "shopee" ? "Shopee" : "Facebook"}, giá bán ${currency(nextPlatform === "facebook" && nextParams.customerOffer > 0 ? nextParams.customerOffer : nextParams.unitPrice)}, giá vốn ${currency(nextParams.unitCost)}/sản phẩm${nextPlatform === "facebook" ? `, số lượng ${nextParams.quantity}` : ""}.${notes}\n\nTheo các thông số hiện tại, lãi ròng khoảng ${currency(calculated.unitProfit)}/sản phẩm (tổng đơn ${currency(calculated.totalProfit)}), biên lãi ${formatPercent(calculated.margin)}. Giá hòa vốn ước tính ${currency(calculated.breakEvenPrice)}. Bạn có thể hỏi tiếp như “nếu giảm giá 20 nghìn thì sao?”; mình sẽ tính lại theo thông tin mới.`;
          if (desiredUnitProfit == null) try {
            const replyResponse = await fetch("/api/quote", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "draft",
                params: nextParams,
                productName: nextProductName,
                userQuestion: message,
                conversationContext: orderUserTurns.slice(0, -1).join("\n"),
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
          setResultUpdates((count) => count + 1);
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
    setStatusText("Đang dò phí từng món trên Shopee và TikTok Shop..."); setStatusTone("neutral");
    try {
      const text = await file.text();
      const { analysis } = await analyzeCsvText(text);
      const stored: StoredPortfolio = { fileName: file.name, text };
      sessionStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify(stored));
      const summary = analysisSummary(analysis);
      const fallback = analysis.insights.map((insight) => `• ${insight.title}. ${insight.detail}`).join("\n");
      let strategy = fallback;
      try {
        const response = await fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "strategy", summary, fallback }) });
        const data = await response.json();
        if (response.ok && typeof data.message === "string") strategy = data.message;
      } catch {
        // Giữ nhận xét tính từ công thức khi Gemini không trả lời.
      }
      const { shopee, tiktok } = analysis.totals;
      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: `Đã tính ${analysis.products.length} mặt hàng, mỗi món tính như một đơn riêng với phí sàn theo đúng ngành của món đó. Bán hết trên Shopee lãi ${currency(shopee.profit)}, trên TikTok Shop lãi ${currency(tiktok.profit)}; bán mỗi món ở sàn lãi hơn thì được ${currency(analysis.bestMix.profit)}.\n\n${strategy}`,
        fileName: `loi-nhuan-${file.name.replace(/\.csv$/i, "")}.csv`,
        csvContent: toCsv(resultCsvRows(analysis)),
        csvPreview: analysis.products.slice(0, 5).map((product) => ({
          name: product.input.name,
          shopeeProfit: product.results.shopee?.unitProfit ?? null,
          tiktokProfit: product.results.tiktok?.unitProfit ?? null,
          best: product.best ? PLATFORM_NAMES[product.best] : "—",
        })),
        dashboardLink: true,
      };
      setConversation([...history, assistantMessage]);
      setStatusText("Đã phân tích bảng hàng; mở dashboard để xem chi tiết."); setStatusTone("success");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không đọc được file CSV.";
      setConversation([...history, { role: "assistant", content: message }]);
      setStatusText(message); setStatusTone("error");
    } finally {
      setIsWorking(false);
    }
  }

  /** Lưu đơn đang tính vào lịch sử (Neon), theo mã ẩn danh của trình duyệt này. */
  async function saveClosedOrder() {
    setIsSavingOrder(true);
    try {
      const [saved] = await saveOrders([{ input: params, productName: productName.trim() || "Sản phẩm" }]);
      setOrderSaveNote({ tone: "success", text: `Đã lưu đơn ${saved.productName}: lãi ${currency(saved.profit)}.` });
    } catch (error) {
      setOrderSaveNote({ tone: "error", text: error instanceof Error ? error.message : "Chưa lưu được đơn." });
    } finally {
      setIsSavingOrder(false);
    }
  }

  function downloadCsv(content: string, fileName: string) {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = fileName; link.click(); URL.revokeObjectURL(url);
  }


  async function writeMessage() {
    if (!result) return;
    if (!aiAvailable) {
      setDraftOverride(makeTemplate(params, result, productName));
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
      setDraftOverride(makeTemplate(params, result, productName));
      setStatusText(error instanceof Error ? error.message : "Đã chuyển sang tin nhắn mẫu.");
      setStatusTone("error");
    } finally {
      setIsWorking(false);
    }
  }

  async function copyMessage() {
    const message = draftOverride ?? (result ? makeTemplate(params, result, productName) : "");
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

  const messageValue = draftOverride ?? (result ? makeTemplate(params, result, productName) : "");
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
      ? "Giá sỉ đã chạm hoặc vượt giá lẻ; shop có thể cân nhắc chốt."
      : params.customerOffer >= (result.targetPrice ?? result.breakEvenPrice ?? Number.POSITIVE_INFINITY)
        ? "Giá sỉ cao hơn giá đáy theo mục tiêu; shop có thể cân nhắc chốt mức này."
        : "Giá sỉ thấp hơn giá đáy; cân nhắc từ chối hoặc đề nghị mức cao hơn."
    : null;

  return (
    <AppFrame platform={params.platform}>
      <header className="calc-topbar">
        <div className="calc-title">
          <h1>Tính lãi thật</h1>
          <span className={`ai-pill ${aiAvailable ? "ai-on" : ""}`}>
            <span className="status-dot" />
            {aiAvailable ? "Trợ lý AI sẵn sàng" : "Đang dùng công thức"}
          </span>
        </div>
        <div className={isMissing("platform") ? "platform-switch group-missing" : "platform-switch"} role="group" aria-label="Chọn nền tảng bán hàng">
          {(["shopee", "tiktok", "facebook"] as const).map((platform) => (
            <button
              key={platform}
              type="button"
              className={params.platform === platform ? `platform-option ${platform} active` : `platform-option ${platform}`}
              aria-pressed={params.platform === platform}
              title={platform === "facebook" ? "Khách trả giá" : "Giá niêm yết"}
              onClick={() => changePlatform(platform)}
            >
              <span className="platform-icon" aria-hidden="true">{platform === "shopee" ? "S" : platform === "tiktok" ? "♪" : "f"}</span>
              {platform === "shopee" ? "Shopee" : platform === "tiktok" ? "TikTok Shop" : "Facebook"}
            </button>
          ))}
        </div>
      </header>

      <main id="top" className="page-wrap">
        <div className={resultCollapsed ? "workspace-grid result-collapsed" : "workspace-grid"}>
          <div className="left-column">
            <section className="card assistant-card">
              <div className="chat-box">
                <div className="chat-thread" role="log" aria-live="polite" aria-label="Lịch sử trò chuyện">
                  {conversation.map((turn, index) => <div className={`chat-bubble ${turn.role}`} key={`${index}-${turn.role}`}><span>{turn.role === "assistant" ? "Trợ lý" : "Bạn"}</span>{turn.imageUrl && <img className="chat-image" src={turn.imageUrl} alt="Ảnh đoạn chat với khách" />}{turn.role === "user" && turn.fileName && <div className="chat-file-attachment"><span>CSV</span><b>{turn.fileName}</b></div>}<p>{turn.content}</p>{turn.csvPreview && <div className="csv-preview-wrap"><table className="csv-preview"><thead><tr><th>Món hàng</th><th>Lãi/món Shopee</th><th>Lãi/món TikTok</th><th>Nên bán ở</th></tr></thead><tbody>{turn.csvPreview.map((row, rowIndex) => <tr key={`${row.name}-${rowIndex}`}><td>{row.name}</td><td>{currency(row.shopeeProfit)}</td><td>{currency(row.tiktokProfit)}</td><td>{row.best}</td></tr>)}</tbody></table></div>}{turn.csvContent && <button className="button button-outline csv-download-button" type="button" onClick={() => downloadCsv(turn.csvContent!, turn.fileName || "loi-nhuan.csv")}>Tải CSV kết quả ↓</button>}{turn.dashboardLink && <Link className="button button-primary csv-download-button" href="/phan-tich">Mở dashboard phân tích →</Link>}</div>)}
                  {isWorking && <div className="chat-typing" role="status"><span className="typing-dots">•••</span> Đang đọc thông tin và tính toán...</div>}
                </div>
                <div className="chat-compose">
                  {chatImage && <div className="attachment-preview"><img src={chatImage.dataUrl} alt="Ảnh sắp gửi" /><span>Ảnh chat đã sẵn sàng</span><button type="button" onClick={() => setChatImage(null)} aria-label="Bỏ ảnh">×</button></div>}
                  {chatCsvFile && <div className="csv-attachment-preview"><span className="csv-file-icon">CSV</span><b>{chatCsvFile.name}</b><small>{(chatCsvFile.size / 1024).toFixed(0)} KB</small><button type="button" onClick={() => setChatCsvFile(null)} aria-label="Bỏ file CSV">×</button></div>}
                  <div className="composer-row">
                    <input ref={imageInputRef} className="hidden-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void handleImageUpload(event.target.files?.[0]); event.currentTarget.value = ""; }} />
                    <input ref={csvInputRef} className="hidden-file-input" type="file" accept=".csv,text/csv" onChange={(event) => { handleCsvFileSelect(event.target.files?.[0]); event.currentTarget.value = ""; }} />
                    <div className="attach-menu" ref={attachMenuRef}>
                      <button className="composer-icon" type="button" aria-label="Đính kèm ảnh chat hoặc file CSV" aria-haspopup="menu" aria-expanded={attachMenuOpen} onClick={() => setAttachMenuOpen((open) => !open)}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                      </button>
                      {attachMenuOpen && (
                        <div className="attach-popover" role="menu">
                          <button type="button" role="menuitem" disabled={Boolean(chatCsvFile)} onClick={() => { setAttachMenuOpen(false); imageInputRef.current?.click(); }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-8 8" /></svg>
                            <span><b>Ảnh đoạn chat</b><small>Ảnh chụp tin nhắn với khách</small></span>
                          </button>
                          <button type="button" role="menuitem" disabled={Boolean(chatImage)} onClick={() => { setAttachMenuOpen(false); csvInputRef.current?.click(); }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>
                            <span><b>File CSV bảng hàng</b><small>Tính lãi nhiều món cùng lúc</small></span>
                          </button>
                        </div>
                      )}
                    </div>
                    <textarea
                      className="ask-input"
                      value={ask}
                      onChange={(event) => setAsk(event.target.value)}
                      onPaste={(event) => {
                        const items = Array.from(event.clipboardData.items);
                        const imageItem = items.find((item) => item.kind === "file" && item.type.startsWith("image/"));
                        const imageFile = imageItem?.getAsFile() ?? Array.from(event.clipboardData.files).find((file) => file.type.startsWith("image/"));
                        if (!imageFile) return;
                        event.preventDefault();
                        void handleImageUpload(imageFile);
                      }}
                      onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendChatMessage(); } }}
                      placeholder="Nhập tin nhắn hoặc Ctrl+V để dán ảnh"
                      aria-label="Tin nhắn gửi trợ lý"
                      maxLength={3000}
                      rows={1}
                    />
                    <button className="composer-send" type="button" onClick={sendChatMessage} disabled={isWorking || (!ask.trim() && !chatImage && !chatCsvFile)} aria-label={chatCsvFile ? "Gửi file và phân tích" : "Gửi tin nhắn"} title={chatCsvFile ? "Gửi file và phân tích" : "Gửi tin nhắn"}>
                      {isWorking
                        ? <span className="composer-spinner" aria-hidden="true" />
                        : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>}
                    </button>
                  </div>
                </div>
              </div>
              {statusText && <p className={`inline-status ${statusTone}`} role="status">{statusText}</p>}
            </section>

            <section className="card inputs-card">
              <h2 className="card-title">{isMarketplace ? "Sản phẩm niêm yết" : "Thông tin đơn hàng"}</h2>

              <div className="input-grid">
                <label className={isMissing("productName") ? "field field-missing" : "field"}>
                  <span className="field-label">Tên sản phẩm</span>
                  <input className="text-control" value={productName} onChange={(event) => { setProductName(event.target.value); setMissingFields((current) => current.filter((field) => field !== "productName")); setDraftOverride(null); }} placeholder="Ví dụ: Áo khoác nữ" />
                  {isMissing("productName") && <span className="missing-note">Nhập tên sản phẩm để tìm đúng phí sàn.</span>}
                </label>
                <NumericField label={params.platform === "facebook" ? "Giá lẻ" : "Giá niêm yết"} value={params.unitPrice} suffix="đ" missing={isMissing("unitPrice")} onChange={(unitPrice) => updateParams({ unitPrice })} />
                <NumericField label="Giá vốn / sản phẩm" value={params.unitCost} suffix="đ" missing={isMissing("unitCost")} onChange={(unitCost) => updateParams({ unitCost })} />
                {!isMarketplace && <NumericField label="Số lượng trong đơn" value={params.quantity} suffix="sp" step={1} missing={isMissing("quantity")} emptyWhenMissing={chatOrderStarted && isMissing("quantity")} onChange={(quantity) => updateParams({ quantity: Math.max(1, Math.round(quantity)) })} />}
                {params.platform !== "facebook" && <NumericField label="Voucher shop chịu" value={params.shopDiscount} suffix="đ" onChange={(shopDiscount) => updateParams({ shopDiscount })} />}
                {params.platform === "facebook" && <NumericField label="Giá sỉ" value={params.customerOffer} suffix="đ" onChange={(customerOffer) => updateParams({ customerOffer })} />}
              </div>

              {params.platform !== "facebook" && (
                <div className="category-block">
                  <span className="field-label">Ngành hàng</span>
                  <div className={isMissing("category") ? "category-chips group-missing" : "category-chips"}>
                    {CATEGORY_CHIPS.map((category) => (
                      <button key={category} type="button" className={params.category === category ? "category-chip selected" : "category-chip"} onClick={() => changeCategory(category)}>{categoryLabels[category]}</button>
                    ))}
                  </div>
                  {params.category !== "khac" && (
                    <div className="catalog-picker">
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
                        {feeGroups.map(([group, rows]) => (
                          <optgroup key={group} label={group}>
                            {rows.map((row) => (
                              <option key={row.id} value={row.id}>
                                {row.level3 || row.level2} · {formatPercent(row.rate)}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <p className="field-hint">
                        {selectedFee
                          ? `${feeRowLabel(selectedFee)} · mã ${selectedFee.id} · hiệu lực ${selectedFee.effectiveFrom}`
                          : `Chọn đúng dòng của sản phẩm (${matchingFees.length} dòng trong ngành). Nhắn cho trợ lý thì app tự chọn.`}
                      </p>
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

            </section>

            <section className="card fees-card">
              <details className="advanced-settings">
                <summary><span className="settings-icon">＋</span><span><b>Phí và chi phí khác</b><small>Điều chỉnh mức phí thanh toán, ship, quảng cáo và dịch vụ.</small></span><span className="summary-chevron">⌄</span></summary>
                <div className="advanced-grid">
                  {params.platform !== "facebook" && <RateField label="Phí sàn theo ngành" value={params.platformFeeRate} hint={selectedFee ? `Dòng ${selectedFee.id}` : "Mức phổ biến; có thể nhập tỷ lệ từ đơn thực tế."} onChange={(platformFeeRate) => { updateParams({ platformFeeRate: Math.min(0.9, platformFeeRate) }); setSelectedFeeId(""); }} />}
                  {params.platform !== "facebook" && <RateField label="Phí thanh toán" value={params.transactionRate} hint="Mặc định theo tài liệu sản phẩm; có thể sửa." onChange={(transactionRate) => updateParams({ transactionRate: Math.min(0.5, transactionRate) })} />}
                  {params.platform !== "facebook" && <NumericField label="Phí xử lý mỗi đơn" value={params.orderFee} suffix="đ/đơn" onChange={(orderFee) => updateParams({ orderFee })} />}
                  {params.platform !== "facebook" && <RateField label="Thuế sàn khấu trừ" value={params.taxRate} hint="Tự kiểm tra nghĩa vụ thuế của shop." onChange={(taxRate) => updateParams({ taxRate: Math.min(0.5, taxRate) })} />}
                  {params.platform === "facebook" && <NumericField label="Ship khách trả" value={params.customerShipping} suffix="đ" hint="Dùng trong so sánh COD và số tiền khách chuyển trước." onChange={(customerShipping) => updateParams({ customerShipping })} />}
                  <NumericField label="Ship shop chịu" value={params.shopShipping} suffix="đ" onChange={(shopShipping) => updateParams({ shopShipping })} />
                  {params.platform === "facebook" && <NumericField label="Phí thu hộ COD" value={params.codFee} suffix="đ" onChange={(codFee) => updateParams({ codFee })} />}
                  <RateField label="Quảng cáo / affiliate" value={params.adRate} onChange={(adRate) => updateParams({ adRate: Math.min(0.9, adRate) })} />
                  <NumericField label="Quảng cáo cố định mỗi đơn" value={params.adPerOrder} suffix="đ" onChange={(adPerOrder) => updateParams({ adPerOrder })} />
                  {params.platform !== "facebook" && <label className="toggle-field"><input type="checkbox" checked={params.voucherXtra} onChange={(event) => updateParams({ voucherXtra: event.target.checked })} /><span><b>Voucher Xtra</b><small>{params.platform === "shopee" ? "5,5%" : "5%"} giá sản phẩm, trần 50.000đ/sản phẩm.</small></span></label>}
                  {params.platform === "shopee" && <label className="toggle-field"><input type="checkbox" checked={params.piShip} onChange={(event) => updateParams({ piShip: event.target.checked })} /><span><b>PiShip</b><small>2.700đ mỗi đơn theo tài liệu đầu vào.</small></span></label>}
                </div>
                {params.platform === "facebook" && (
                  <ShippingEstimator
                    key={JSON.stringify([chatShipping.pickProvince, chatShipping.pickWard, chatShipping.province, chatShipping.ward, chatShipping.weightGrams])}
                    orderValue={(params.customerOffer > 0 ? params.customerOffer : params.unitPrice) * params.quantity}
                    prefill={{
                      pickProvince: chatShipping.pickProvince ?? "",
                      pickWard: chatShipping.pickWard ?? "",
                      province: chatShipping.province ?? "",
                      ward: chatShipping.ward ?? "",
                      weightGrams: chatShipping.weightGrams ?? 500,
                    }}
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

              {params.platform === "facebook" && result && <PaymentComparison params={params} result={result} productName={productName} />}
            </section>

            <div className="calculate-row">
              <button className="button button-dark" type="button" onClick={calculateOnServer} disabled={isWorking || !result}>
                {isWorking ? "Đang xử lý..." : "Tính lại bằng công thức"}<span>↗</span>
              </button>
              {!isMarketplace && (
                <button className="button button-outline" type="button" onClick={() => void saveClosedOrder()} disabled={isWorking || isSavingOrder || !shownResult}>
                  {isSavingOrder ? "Đang lưu..." : "Lưu đơn đã chốt"}
                </button>
              )}
              <span className="calculate-hint">
                {isMarketplace
                  ? <>Kết quả tự cập nhật khi bạn sửa dữ liệu. Nhiều sản phẩm cùng lúc: dùng <Link href="/phan-tich">Phân tích bảng hàng</Link>.</>
                  : <>Kết quả tự cập nhật khi bạn sửa dữ liệu. Đơn đã lưu xem ở <Link href="/don-da-chot">Đơn đã chốt</Link>.</>}
              </span>
              {orderSaveNote && <span className={`order-save-note order-save-${orderSaveNote.tone}`} role="status">{orderSaveNote.text}</span>}
            </div>
          </div>

          <aside className="right-column" id="ketqua">
            <button
              key={resultUpdates}
              className={resultUpdates > seenResultUpdates ? "result-rail has-update" : "result-rail"}
              type="button"
              onClick={() => { setResultCollapsed(false); setSeenResultUpdates(resultUpdates); }}
              aria-expanded={false}
              aria-controls="ketqua-noidung"
              title="Mở kết quả"
            >
              {resultUpdates > seenResultUpdates && <i className="rail-badge">Mới</i>}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
              <span>Kết quả</span>
              {shownResult && result && <b className={result.unitProfit < 0 ? "loss" : undefined}>{currency(Math.round(result.unitProfit))}</b>}
            </button>
            <div className="right-content" id="ketqua-noidung">
              <section className="result-card">
                <div className="result-topline"><span className="result-kicker">KẾT QUẢ ƯỚC TÍNH</span>{shownResult && <span className={`profit-status ${shownResult.totalProfit >= 0 ? "positive" : "negative"}`}>{shownResult.totalProfit >= 0 ? "ĐANG CÓ LÃI" : "ĐANG LỖ"}</span>}<button className="collapse-button" type="button" onClick={() => { setResultCollapsed(true); setSeenResultUpdates(resultUpdates); }} aria-expanded={true} aria-controls="ketqua-noidung" aria-label="Thu gọn cột kết quả" title="Thu gọn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></button></div>
                {shownResult && result ? (
                  <>
                    <p className="result-caption">{isMarketplace ? "Lãi ròng mỗi món" : "Lãi ròng mỗi sản phẩm"}</p>
                    <details className="explain-number">
                      <summary><h2 className={result.unitProfit < 0 ? "profit-number loss" : "profit-number"}>{currency(Math.round(result.unitProfit))}</h2><span className="explain-hint"><span className="hint-default">⌄ Xem cách tính</span><span className="hint-hover">↗ Bấm để xem công thức</span></span></summary>
                      <div className="formula-panel"><b>Lãi ròng / sản phẩm = (Doanh thu − tất cả khoản trừ) ÷ số lượng</b><code>({currency(result.revenue)} − {currency(result.totalDeductions)}) ÷ {params.quantity} = {currency(result.unitProfit)}</code><p>Doanh thu {currency(result.revenue)} trừ giá vốn, phí sàn, phí thanh toán, quảng cáo, vận chuyển và thuế bên dưới.</p></div>
                    </details>
                    <div className="result-context">{!isMarketplace && <><details className="inline-explain"><summary>Tổng đơn {currency(Math.round(result.totalProfit))}</summary><div className="formula-panel"><b>Lãi mỗi sản phẩm × số lượng</b><code>{currency(result.unitProfit)} × {params.quantity} = {currency(result.totalProfit)}</code></div></details><span>·</span></>}<details className="inline-explain"><summary>Biên lãi {formatPercent(result.margin)}</summary><div className="formula-panel"><b>Lãi ròng toàn đơn ÷ doanh thu</b><code>{currency(result.totalProfit)} ÷ {currency(result.revenue)} = {formatPercent(result.margin)}</code><p>Tỷ lệ này tính trên doanh thu sau khuyến mãi.</p></div></details></div>
                    {isMarketplace && <p className="unit-note">Tính cho đơn 1 món, trường hợp phí cao nhất. Khách mua nhiều món trong một đơn thì phí mỗi đơn chia đều, lãi mỗi món cao hơn.</p>}
                    <div className="profit-bar" aria-label="Phân bổ doanh thu">
                      <span className="bar-cost" style={{ width: `${revenueWidth}%` }} />
                      <span className="bar-fees" style={{ width: `${deductionsWidth}%` }} />
                      <span className="bar-profit" style={{ width: `${profitWidth}%` }} />
                    </div>
                    <div className="bar-legend"><span><i className="dot-cost" />Giá vốn</span><span><i className="dot-fees" />Phí & thuế</span><span><i className="dot-profit" />Lãi ròng</span></div>
                    <div className="result-metrics">
                      <details className="metric-explain"><summary><span>Giá hòa vốn</span><b>{currency(result.breakEvenPrice)}</b><small>{params.platform === "facebook" ? "giá bán thấp nhất để không lỗ" : "giá niêm yết / sản phẩm"}</small><i>⌄ Xem công thức</i></summary><div className="formula-panel"><b>Giải phương trình lãi = 0 để tìm giá bán</b><code>(giá vốn × số lượng + phí cố định) ÷ (số lượng × (1 − tổng phí theo %))</code><p>Giá niêm yết làm tròn lên đến đồng; phí voucher Xtra có trần 50.000đ/sản phẩm.</p></div></details>
                      <details className="metric-explain"><summary><span>{isMarketplace ? "Giá nên niêm yết" : "Giá đạt lãi mục tiêu"}</span><b>{currency(result.targetPrice)}</b><small>{formatPercent(params.targetMargin)} biên lãi</small><i>⌄ Xem công thức</i></summary><div className="formula-panel"><b>Giải phương trình lãi / doanh thu = {formatPercent(params.targetMargin)}</b><code>(giá vốn × số lượng + phí cố định) ÷ (số lượng × (1 − tổng phí theo % − {formatPercent(params.targetMargin)}))</code><p>Cộng lại voucher shop chịu và làm tròn giá lên. Phí cố định gồm phí đơn, ship shop chịu, COD và quảng cáo cố định.</p></div></details>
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
                  missingPrice ? (
                    <div className="invalid-result"><span>!</span><b>Cần thêm thông tin để tính lãi</b><p>{missingFields.length > 0 ? `Tin nhắn chưa có ${missingFields.includes("unitCost") ? "giá vốn" : "giá bán"}. Trả lời trợ lý hoặc nhập vào ô đang tô đỏ.` : "Nhập tên sản phẩm, giá niêm yết và giá vốn để xem kết quả."}</p></div>
                  ) : needsFeeInput ? (
                    <div className="invalid-result"><span>!</span><b>Nhập phí sàn để tính lãi</b><p>Ngành này chưa có trong bảng phí. Nhập tỉ lệ ở ô “Phí sàn của sản phẩm này” (thường 12–17%), app mới báo lãi.</p></div>
                  ) : missingChatShipping ? (
                    <div className="invalid-result"><span>!</span><b>Cần xác nhận thông tin giao hàng</b><p>Trợ lý sẽ hỏi địa chỉ, cân nặng, người chịu phí và thông tin thanh toán còn thiếu trước khi tính lãi.</p></div>
                  ) : missingChatInfo ? (
                    <div className="invalid-result"><span>!</span><b>Cần bổ sung thông tin đơn hàng</b><p>Trợ lý sẽ hỏi các dữ liệu còn thiếu trước khi tính lãi.</p></div>
                  ) : (
                    <div className="invalid-result"><span>!</span><b>Kiểm tra lại thông số</b><p>Giá giảm phải thấp hơn giá niêm yết và các mức phí cần hợp lệ.</p></div>
                  )
                )}
              </section>

              {!isMarketplace && <section className="message-card">
                <div className="message-heading"><div><span className="result-kicker">TRẢ LỜI KHÁCH HÀNG</span><h2>Tin nhắn gợi ý</h2></div><span className="message-spark">✳</span></div>
                <p className="message-intro">Dùng mẫu tự động hoặc nhờ AI viết lại lời cho tự nhiên hơn.</p>
                <textarea className="message-editor" value={messageValue} onChange={(event) => setDraftOverride(event.target.value)} aria-label="Tin nhắn gợi ý có thể chỉnh sửa" />
                <div className="message-actions">
                  <button className="button button-primary" type="button" onClick={copyMessage}>{copied ? "Đã chép ✓" : "Chép tin nhắn"}</button>
                  <button className="button button-outline" type="button" onClick={writeMessage} disabled={isWorking}>{aiAvailable ? "✦ Nhờ AI viết" : "✦ Tạo tin mẫu"}</button>
                </div>
                <p className="message-safety">{aiAvailable ? "AI chỉ viết lời. Mọi con số vẫn lấy từ công thức." : "Tin mẫu chạy hoàn toàn cục bộ, không cần API key."}</p>
              </section>}

              <div className="source-card">
                <span className="source-icon">i</span>
                <p><b>Kiểm tra phí trước khi chốt.</b> Danh mục đang dùng biểu phí shop thường từ tài liệu nguồn: Shopee hiệu lực 23/05/2026, TikTok Shop hiệu lực 03/07/2026. TikTok Mall có bảng riêng. Chính sách có thể thay đổi; hãy mở nguồn hoặc nhập phí thực tế của shop.</p>
              </div>
            </div>
          </aside>
        </div>

        <footer className="app-footer">
          <span>PROFIT ASSISTANT <i>•</i> MOMO TECHDAY 2026</span>
          <span>Không tư vấn thuế. Mọi mức phí và giả định đều có thể chỉnh sửa.</span>
        </footer>
      </main>
    </AppFrame>
  );
}

function deductionFormula(label: string, params: OrderCalculationInput, result: OrderCalculation) {
  const revenue = currency(result.revenue);
  const quantity = params.quantity;
  switch (label) {
    case "Phí sàn theo ngành": return params.platform === "facebook" ? "Không áp dụng phí sàn trên Facebook trong công cụ này." : `${revenue} doanh thu × ${formatPercent(params.platformFeeRate)} phí ngành hàng đang chọn.`;
    case "Phí thanh toán": return params.platform === "facebook" ? "Không áp dụng phí thanh toán sàn trên Facebook trong công cụ này." : `${revenue} doanh thu tiền hàng × ${formatPercent(params.transactionRate)}.`;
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

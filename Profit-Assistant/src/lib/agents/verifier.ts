/**
 * M5 – Kiểm tra số (Bách). Mọi con số tiền hoặc phần trăm trong văn bản AI viết
 * phải khớp một giá trị do lớp tính toán (hoặc người bán) đưa ra.
 *
 * Quy ước đọc số kiểu Việt Nam: dấu chấm + đúng 3 chữ số là phân cách hàng nghìn
 * ("195.000"), dấu phẩy hoặc chấm + 1–2 chữ số là phần thập phân ("4,2%").
 * Bỏ qua số nguyên nhỏ hơn 100 không có đơn vị (số thứ tự, "2–3 phương án", ngày).
 */

const NUMBER_PATTERN =
  /(\d+(?:\.\d{3})*)(?:[.,](\d{1,2})(?!\d))?\s*(%|k(?!\p{L})|nghìn|ngàn|triệu|tr(?!\p{L}))?/giu;

const UNIT_MULTIPLIER: Record<string, number> = {
  k: 1_000,
  nghìn: 1_000,
  ngàn: 1_000,
  tr: 1_000_000,
  triệu: 1_000_000,
};

export interface AllowedValues {
  /** Số tiền (đồng) và số lượng hợp lệ. */
  amounts: readonly number[];
  /** Tỉ lệ dạng phân số (0.042 = 4,2%). */
  rates: readonly number[];
}

export interface VerifyOptions {
  /** Sai số tương đối cho tiền, đủ cho việc làm tròn tới hàng trăm. */
  amountRelativeTolerance?: number;
  /** Sai số tuyệt đối cho tỉ lệ, đủ cho làm tròn 1 chữ số thập phân của %. */
  rateAbsoluteTolerance?: number;
}

interface ParsedNumber {
  raw: string;
  value: number;
  isRate: boolean;
}

function parseNumbers(text: string): ParsedNumber[] {
  const results: ParsedNumber[] = [];
  for (const match of text.matchAll(NUMBER_PATTERN)) {
    const [raw, integerPart, decimalPart, rawUnit] = match;
    const unit = rawUnit?.toLowerCase();
    const base = Number(`${integerPart.replaceAll(".", "")}.${decimalPart ?? "0"}`);

    if (unit === "%") {
      results.push({ raw: raw.trim(), value: base / 100, isRate: true });
      continue;
    }
    if (unit === undefined && decimalPart === undefined && base < 100) {
      continue;
    }
    const multiplier = unit === undefined ? 1 : UNIT_MULTIPLIER[unit];
    results.push({ raw: raw.trim(), value: base * multiplier, isRate: false });
  }
  return results;
}

/** Trả về các con số trong `text` không khớp giá trị nào được phép. Rỗng = hợp lệ. */
export function findUnverifiedNumbers(
  text: string,
  allowed: AllowedValues,
  options: VerifyOptions = {},
): string[] {
  const amountTolerance = options.amountRelativeTolerance ?? 0.005;
  const rateTolerance = options.rateAbsoluteTolerance ?? 0.0006;

  return parseNumbers(text)
    .filter(({ value, isRate }) =>
      isRate
        ? !allowed.rates.some((rate) => Math.abs(rate - value) <= rateTolerance)
        : !allowed.amounts.some(
            (amount) => Math.abs(amount - value) <= Math.abs(amount) * amountTolerance,
          ),
    )
    .map(({ raw }) => raw);
}

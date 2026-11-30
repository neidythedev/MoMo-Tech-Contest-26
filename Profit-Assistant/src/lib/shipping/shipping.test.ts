import { describe, expect, it, vi } from "vitest";
import { BadRequestError } from "@/lib/errors";
import { estimateShipping, normalizeProvince } from "./estimate";
import { fetchGhtkQuote, GHTK_FEE_URL, GhtkRejectedError } from "./ghtk";
import { quoteShipping } from "./quote";
import type { ShippingQuoteRequest } from "./types";

const request: ShippingQuoteRequest = {
  pickProvince: "Thành phố Hồ Chí Minh",
  pickWard: "Phường Bến Thành",
  province: "Hà Nội",
  ward: "Phường Hoàn Kiếm",
  weightGrams: 1_200,
  value: 300_000,
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("estimateShipping", () => {
  it("nhận ra cùng tỉnh dù viết khác nhau", () => {
    expect(normalizeProvince("TP. Hồ Chí Minh")).toBe(normalizeProvince("thành phố  hồ chí minh"));
    expect(normalizeProvince("Tỉnh Bắc Ninh")).toBe("bắc ninh");
  });

  it("cộng thêm theo từng nấc 500g, khác tỉnh đắt hơn cùng tỉnh", () => {
    const other = estimateShipping(request);
    expect(other).toMatchObject({ source: "estimate", fee: 30_000 + 2 * 5_000, insuranceFee: 0 });
    const same = estimateShipping({ ...request, province: "TP. Hồ Chí Minh", weightGrams: 500 });
    expect(same.fee).toBe(22_000);
    expect(same.note).toContain("cùng tỉnh");
  });
});

describe("fetchGhtkQuote", () => {
  it("gửi đúng tham số, header và cộng phí khai giá", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ success: true, message: "", fee: { name: "area1", fee: 30_400, insurance_fee: 15_000, delivery: true } }),
    );
    const quote = await fetchGhtkQuote(request, { token: "t", clientSource: "S1" }, fetchImpl as typeof fetch);
    expect(quote).toMatchObject({ source: "ghtk", fee: 30_400, insuranceFee: 15_000, total: 45_400 });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(GHTK_FEE_URL);
    expect(Object.fromEntries(parsed.searchParams)).toMatchObject({
      pick_province: "Thành phố Hồ Chí Minh",
      pick_ward: "Phường Bến Thành",
      province: "Hà Nội",
      ward: "Phường Hoàn Kiếm",
      weight: "1200",
      value: "300000",
    });
    expect(init.headers).toEqual({ Token: "t", "X-Client-Source": "S1" });
  });

  it("phân biệt GHTK từ chối địa chỉ với lỗi token", async () => {
    const reject = async () => jsonResponse({ success: false, message: "Địa chỉ không hợp lệ" });
    await expect(fetchGhtkQuote(request, { token: "t" }, reject as typeof fetch)).rejects.toBeInstanceOf(GhtkRejectedError);
    const noDelivery = async () => jsonResponse({ success: true, fee: { fee: 30_000, delivery: false } });
    await expect(fetchGhtkQuote(request, { token: "t" }, noDelivery as typeof fetch)).rejects.toBeInstanceOf(GhtkRejectedError);
    const forbidden = async () => new Response("", { status: 403 });
    await expect(fetchGhtkQuote(request, { token: "t" }, forbidden as typeof fetch)).rejects.toThrow("token GHTK");
  });
});

describe("quoteShipping", () => {
  it("chưa có token: dùng giá tạm tính", async () => {
    expect((await quoteShipping(request, { ghtk: null })).source).toBe("estimate");
  });

  it("GHTK lỗi mạng/token: tạm tính và ghi rõ lý do", async () => {
    const quote = await quoteShipping(request, {
      ghtk: { token: "t" },
      fetchGhtk: async () => Promise.reject(new Error("token GHTK không hợp lệ hoặc hết hạn")),
    });
    expect(quote.source).toBe("estimate");
    expect(quote.note).toContain("token GHTK không hợp lệ");
  });

  it("GHTK nói không giao được: báo lỗi cho người bán, không đoán", async () => {
    const result = quoteShipping(request, {
      ghtk: { token: "t" },
      fetchGhtk: async () => Promise.reject(new GhtkRejectedError("GHTK chưa giao tới địa chỉ nhận này.")),
    });
    await expect(result).rejects.toBeInstanceOf(BadRequestError);
  });
});

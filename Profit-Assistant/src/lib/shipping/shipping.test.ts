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

  it("khớp giá GHTK thật đã lấy mẫu (30/11/2026, gửi từ TP.HCM)", () => {
    // GHTK: HCM → Hà Nội 500g = 30.000 + 1.905 phụ phí; 2kg = 45.000 + 2.857.
    expect(estimateShipping({ ...request, weightGrams: 500 })).toMatchObject({ fee: 30_000, surchargeFee: 1_905, total: 31_905 });
    expect(estimateShipping({ ...request, weightGrams: 2_000 })).toMatchObject({ fee: 45_000, surchargeFee: 2_858 });
    // GHTK: nội tỉnh HCM đến 3kg = 22.000 + 1.397; 5kg = 32.000.
    const same = estimateShipping({ ...request, province: "TP. Hồ Chí Minh", weightGrams: 3_000 });
    expect(same).toMatchObject({ source: "estimate", fee: 22_000, surchargeFee: 1_397, insuranceFee: 0 });
    expect(same.note).toContain("cùng tỉnh");
    expect(estimateShipping({ ...request, province: "TP. Hồ Chí Minh", weightGrams: 5_000 }).fee).toBe(32_000);
  });
});

describe("fetchGhtkQuote", () => {
  it("gửi đúng tham số, header và tách cước, phụ phí, khai giá như phản hồi thật", async () => {
    // Phản hồi thật: fee là tổng đã gồm phụ phí xăng dầu và khai giá; delivery = false dù địa chỉ hợp lệ.
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ success: true, fee: { name: "special1", fee: 56_905, ship_fee_only: 30_000, insurance_fee: 25_000, delivery: false } }),
    );
    const quote = await fetchGhtkQuote(request, { token: "t", clientSource: "S1" }, fetchImpl as typeof fetch);
    expect(quote).toMatchObject({ source: "ghtk", fee: 30_000, surchargeFee: 1_905, insuranceFee: 25_000, total: 56_905 });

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
    // Phản hồi thật với tỉnh không tồn tại.
    const reject = async () => jsonResponse({ success: false, fee: null, message: "", log_id: "x" });
    await expect(fetchGhtkQuote(request, { token: "t" }, reject as typeof fetch)).rejects.toThrow("kiểm tra lại tên tỉnh");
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

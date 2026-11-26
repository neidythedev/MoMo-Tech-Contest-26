import { describe, expect, it } from "vitest";
import { findUnverifiedNumbers, type AllowedValues } from "./verifier";

const allowed: AllowedValues = {
  amounts: [185_000, 195_000, 175_460.12, 7_775, 15_925, 30],
  rates: [0.042027, 0.081667],
};

describe("findUnverifiedNumbers", () => {
  it("chấp nhận tin nhắn chỉ dùng số đã tính", () => {
    const text = "Dạ đơn 30 cái bên em để mình giá 195k/cái, đây là mức tốt nhất em hỗ trợ được.";
    expect(findUnverifiedNumbers(text, allowed)).toEqual([]);
  });

  it("chấp nhận số làm tròn và phần trăm kiểu Việt Nam", () => {
    const text = "Lãi 7.775đ mỗi áo (4,2%), giá hòa vốn khoảng 175.500đ. Báo 195.000đ thì lãi 8,2%.";
    expect(findUnverifiedNumbers(text, allowed)).toEqual([]);
  });

  it("bắt số không có trong kết quả tính", () => {
    const text = "Bán 185.000đ thì lãi 9.000đ, tương đương 5%.";
    expect(findUnverifiedNumbers(text, allowed)).toEqual(["9.000", "5%"]);
  });

  it("đọc đơn vị nghìn và triệu", () => {
    expect(findUnverifiedNumbers("Giá 185 nghìn", allowed)).toEqual([]);
    expect(findUnverifiedNumbers("Tổng 1,2 triệu", allowed)).toEqual(["1,2 triệu"]);
  });

  it("bỏ qua số nhỏ không có đơn vị và không nhầm chữ bắt đầu bằng k", () => {
    expect(findUnverifiedNumbers("Có 2 đến 3 phương án cho 30 khách", allowed)).toEqual([]);
  });
});

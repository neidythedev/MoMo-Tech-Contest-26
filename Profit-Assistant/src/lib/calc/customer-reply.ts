/**
 * Tin nhắn shop gửi KHÁCH. Chỉ có thông tin khách cần: giá, số lượng, tổng tiền, ship, giá trả lại.
 * Không bao giờ có lãi, giá vốn, phí sàn, biên lãi hay giá hoà vốn: đó là số nội bộ của shop.
 */
import type { OrderCalculation, OrderCalculationInput } from "./order";

const money = (amount: number) => `${Math.round(amount).toLocaleString("vi-VN")}đ`;
const PLATFORM_NAMES = { shopee: "Shopee", tiktok: "TikTok Shop" } as const;

export interface CustomerReply {
  text: string;
  /** Các số tiền có trong tin nhắn, để kiểm tra lời AI viết lại không thêm số khác. */
  amounts: number[];
}

/** Làm tròn lên nghìn đồng cho giá trả lại khách. */
const roundUpThousand = (amount: number) => Math.ceil(amount / 1_000) * 1_000;

export function buildCustomerReply(
  params: OrderCalculationInput,
  result: OrderCalculation,
  productName: string,
): CustomerReply {
  const name = productName.trim() || "sản phẩm";
  const quantity = params.quantity;

  if (params.platform !== "facebook") {
    const price = result.salePricePerUnit;
    const platformName = PLATFORM_NAMES[params.platform];
    return {
      text: `Dạ ${name} bên shop đang bán ${money(price)}/sản phẩm trên ${platformName}. Anh/chị đặt trực tiếp trên ${platformName} giúp shop để được hỗ trợ giao hàng và đổi trả nha ạ.`,
      amounts: [price],
    };
  }

  const shipText = params.customerShipping > 0
    ? `, phí ship ${money(params.customerShipping)}`
    : params.shopShipping > 0
      ? ", shop miễn phí ship"
      : "";
  const total = (price: number) => price * quantity + params.customerShipping;
  const confirm = (price: number): CustomerReply => ({
    text: `Dạ shop để anh/chị ${name} giá ${money(price)}/sản phẩm, ${quantity} sản phẩm tổng ${money(total(price))}${shipText}. Anh/chị xác nhận để shop lên đơn và gửi hàng ngay ạ.`,
    amounts: [price, quantity, total(price), params.customerShipping],
  });

  const offer = params.customerOffer;
  if (offer <= 0 || offer >= params.unitPrice) return confirm(offer > 0 ? offer : params.unitPrice);

  // Khách trả thấp hơn giá chào: nhận nếu vẫn đạt lãi mục tiêu, không thì trả lại một mức shop bán được.
  const floor = result.targetPrice ?? result.breakEvenPrice;
  if (floor !== null && offer >= floor) return confirm(offer);
  const counter = Math.min(params.unitPrice, roundUpThousand(floor ?? params.unitPrice));
  return {
    text: `Dạ giá ${money(offer)} shop chưa bán được ạ. Shop để anh/chị ${name} giá ${money(counter)}/sản phẩm${shipText}, hàng chuẩn như ảnh ạ. Anh/chị lấy giá này nhé?`,
    amounts: [offer, counter, params.customerShipping],
  };
}

import { z } from "zod";
import { calculateOrder, OrderCalculationInputSchema } from "@/lib/calc/order";
import { generateContent } from "@/lib/ai/gemini";
import { findUnverifiedNumbers } from "@/lib/agents/verifier";
import { buildCustomerReply } from "@/lib/calc/customer-reply";
import { errorResponse } from "@/lib/http";
import { getServerEnv } from "@/lib/env";

export const maxDuration = 60;

const CategorySchema = z.enum(["thoi_trang", "van_phong_pham", "sac_dep", "khac"]);
const ExtractedFieldsSchema = z.object({
  platform: z.enum(["shopee", "tiktok", "facebook"]).nullable(),
  category: CategorySchema.nullable(),
  unitPrice: z.number().nonnegative().nullable(),
  /** Negotiated price for one item. */
  customerOffer: z.number().nonnegative().nullable(),
  /** Negotiated total for the whole order; the client divides by quantity. */
  customerOfferTotal: z.number().nonnegative().nullable(),
  unitCost: z.number().nonnegative().nullable(),
  quantity: z.number().int().positive().nullable(),
  shopDiscount: z.number().nonnegative().nullable(),
  targetMargin: z.number().min(0).max(0.8).nullable(),
  productName: z.string().max(120).nullable(),
  customerShipping: z.number().nonnegative().max(10_000_000).nullable(),
  shopShipping: z.number().nonnegative().max(10_000_000).nullable(),
  codFee: z.number().nonnegative().max(10_000_000).nullable(),
  shippingPayer: z.enum(["shop", "customer"]).nullable(),
  paymentMethod: z.enum(["cod", "prepaid"]).nullable(),
  pickProvince: z.string().trim().min(2).max(80).nullable(),
  pickWard: z.string().trim().min(2).max(80).nullable(),
  province: z.string().trim().min(2).max(80).nullable(),
  ward: z.string().trim().min(2).max(80).nullable(),
  weightGrams: z.number().int().positive().max(50_000).nullable(),
});

const QuoteActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("calculate"), params: OrderCalculationInputSchema }),
  z.object({
    action: z.literal("extract"),
    message: z.string().trim().max(3000).default(""),
    latestMessage: z.string().trim().max(2000).optional(),
    image: z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().max(7_000_000) }).optional(),
    images: z.array(z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().max(7_000_000) })).max(2).optional(),
  }).refine((value) => value.message.length > 0 || Boolean(value.image) || Boolean(value.images?.length), "Cần tin nhắn hoặc ảnh."),
  z.object({
    action: z.literal("draft"),
    params: OrderCalculationInputSchema,
    productName: z.string().max(120).optional(),
    userQuestion: z.string().max(2000).optional(),
    conversationContext: z.string().max(6000).optional(),
  }),
  z.object({ action: z.literal("strategy"), summary: z.string().trim().min(1).max(6000), fallback: z.string().trim().min(1).max(2000) }),
]);

const extractionResponseSchema = {
  type: "OBJECT",
  properties: {
    platform: { type: "STRING", enum: ["shopee", "tiktok", "facebook"], nullable: true },
    category: {
      type: "STRING",
      enum: ["thoi_trang", "van_phong_pham", "sac_dep", "khac"],
      nullable: true,
    },
    unitPrice: { type: "NUMBER", nullable: true },
    customerOffer: { type: "NUMBER", nullable: true },
    customerOfferTotal: { type: "NUMBER", nullable: true },
    unitCost: { type: "NUMBER", nullable: true },
    quantity: { type: "INTEGER", nullable: true },
    shopDiscount: { type: "NUMBER", nullable: true },
    targetMargin: { type: "NUMBER", nullable: true },
    productName: { type: "STRING", nullable: true },
    customerShipping: { type: "NUMBER", nullable: true },
    shopShipping: { type: "NUMBER", nullable: true },
    codFee: { type: "NUMBER", nullable: true },
    shippingPayer: { type: "STRING", enum: ["shop", "customer"], nullable: true },
    paymentMethod: { type: "STRING", enum: ["cod", "prepaid"], nullable: true },
    pickProvince: { type: "STRING", nullable: true },
    pickWard: { type: "STRING", nullable: true },
    province: { type: "STRING", nullable: true },
    ward: { type: "STRING", nullable: true },
    weightGrams: { type: "INTEGER", nullable: true },
  },
  required: [
    "platform",
    "category",
    "unitPrice",
    "customerOffer",
    "customerOfferTotal",
    "unitCost",
    "quantity",
    "shopDiscount",
    "targetMargin",
    "productName",
    "customerShipping",
    "shopShipping",
    "codFee",
    "shippingPayer",
    "paymentMethod",
    "pickProvince",
    "pickWard",
    "province",
    "ward",
    "weightGrams",
  ],
};

export async function POST(request: Request): Promise<Response> {
  try {
    const action = QuoteActionSchema.parse(await request.json());

    if (action.action === "calculate") {
      return Response.json({ result: calculateOrder(action.params) });
    }

    if (action.action === "extract") {
      if (!getServerEnv().GEMINI_API_KEY) {
        return Response.json(
          { error: "Chưa cấu hình Gemini. Bạn vẫn có thể điền thông số và tính bằng công thức." },
          { status: 503 },
        );
      }

      const response = await generateContent({
        contents: [{
          role: "user",
          parts: [
          { text: [
          "Đọc tin nhắn và các ảnh hội thoại được cung cấp để trích thông số đơn hàng.",
          "Tin nhắn mới nhất là nguồn cập nhật ưu tiên cao nhất: nếu nó nêu giá, số lượng, địa chỉ, cân nặng hoặc cách thanh toán mới, phải trả đúng giá trị mới đó, ghi đè dữ liệu cũ cùng trường. Chỉ giữ dữ liệu cũ cho trường mà tin mới không nhắc tới.",
          "Nếu người bán hỏi tình huống giả định như 'nếu bán giá X thì sao', hãy trích X làm mức giá của tình huống cần tính, không lặp lại mức giá cũ.",
          "Nếu người bán nói thông tin đã có trong ảnh trước, hãy kiểm tra lại các ảnh đính kèm trước khi hỏi lại. Chỉ dùng ảnh thuộc đơn hiện tại; bỏ qua ảnh của sản phẩm/đơn khác.",
          "Không tự đoán. Không có dữ liệu thì trả null. Quy đổi 150k thành 150000 đồng, 1,5 triệu thành 1500000 đồng.",
          [
            "Phân biệt đơn vị giá thật chặt chẽ; không suy ra giá vốn từ giá bán hoặc giá khách trả.",
            "Với Facebook: unitPrice là giá lẻ cho MỘT sản phẩm; customerOffer là giá sỉ/giá khách chốt cho MỘT sản phẩm; customerOfferTotal là TỔNG giá sỉ cho CẢ ĐƠN nếu hội thoại nói rõ giá tổng/cả đơn/giá sau giảm áp dụng cho số lượng đã nêu.",
            "Nếu có số lượng và câu như '10 đôi giá 255k', 'lấy 10 đôi giảm còn 255k', 'tổng còn 255k', hãy điền customerOfferTotal=255000 và để customerOffer=null. Không nhân giá tổng với số lượng. Nếu giá 255k là giá mỗi sản phẩm thì chỉ điền customerOffer=255000.",
            "Ví dụ: 'mỗi đôi giá 30k; lấy 10 đôi giảm 15% còn 255k' => unitPrice=30000, quantity=10, customerOfferTotal=255000, customerOffer=null.",
            "unitCost chỉ có giá trị khi người bán nói rõ giá vốn/giá nhập/tiền nhập/mua vào; 'giá lẻ' và 'giá sỉ' là giá bán, tuyệt đối không phải giá vốn. Thiếu giá vốn thì null.",
            "Với sàn thì customerOffer và customerOfferTotal là null.",
          ].join("\n"),
          "targetMargin là tỷ lệ thập phân: 20% trả về 0.2. Nếu không nói nền tảng thì platform là null.",
          "category chọn thoi_trang, van_phong_pham, sac_dep, khac hoặc null.",
          [
            "Phí ship (đồng, cho cả đơn):",
            "- customerShipping: tiền ship khách trả. Câu 'khách trả ship' mà không có số tiền thì null.",
            "- shopShipping: tiền ship shop chịu hoặc bù cho khách (freeship, trợ ship, shop trả ship). 'Freeship' mà không có số tiền thì null.",
            "- Nếu chỉ nói 'ship 30k' mà không rõ ai trả thì để cả hai null.",
            "- codFee: phí thu hộ COD bằng đồng. Chỉ nói phần trăm thì null.",
            "Thông tin để tự báo giá GHTK:",
            "- shippingPayer: chỉ chọn shop/customer khi người bán nói rõ bên nào chịu ship; không rõ thì null.",
            "- paymentMethod: cod nếu khách trả tiền khi nhận hàng, prepaid nếu khách chuyển trước/đã thanh toán; không rõ thì null.",
            "- pickProvince/pickWard: tỉnh thành và phường xã nơi shop gửi.",
            "- province/ward: tỉnh thành và phường xã nơi khách nhận, trích từ địa chỉ giao hàng.",
            "- weightGrams: cân nặng kiện hàng theo gram. Không đoán nếu không được nêu.",
          ].join("\n"),
          `Lịch sử đơn hiện tại:\n${action.message || "Không có."}`,
          `Tin nhắn mới nhất cần cập nhật trước tiên:\n${action.latestMessage || action.message || "Đọc thông tin đơn hàng trong ảnh hội thoại này."}`,
          ].join("\n\n") },
          ...(action.image ? [{ inlineData: { mimeType: action.image.mimeType, data: action.image.data } }] : []),
          ...(action.images ?? []).map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.data } })),
          ],
        }],
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: extractionResponseSchema,
          temperature: 0.1,
        },
      });

      const parsed = ExtractedFieldsSchema.parse(JSON.parse(response.text ?? "{}"));
      return Response.json({ fields: parsed });
    }

    if (action.action === "strategy") {
      const fallback = action.fallback;
      if (!getServerEnv().GEMINI_API_KEY) return Response.json({ message: fallback, source: "template" });
      try {
        const response = await generateContent({
          contents: [
            "Bạn là trợ lý kinh doanh cho shop nhỏ tại Việt Nam. Đọc các kết quả đã tính từ bảng hàng và đề xuất kế hoạch bán hàng ngắn, thực tế.",
            "Chỉ dựa trên số liệu được cung cấp. Không tự thêm chi phí, mức giá, hành vi khách hàng hoặc con số. Nếu mục nào đang lỗ, nêu rõ và đề nghị kiểm tra giá/chi phí trước khi đẩy quảng cáo.",
            "Nêu: món nên ưu tiên, món cần rà soát, cách thử giá/khuyến mãi, và 2-3 bước có thể làm tiếp theo. Tối đa 5 gạch đầu dòng, tiếng Việt, dễ hiểu.",
            `Số liệu và phí đã dùng:\n${action.summary}`,
          ].join("\n\n"),
          config: { temperature: 0.3 },
        });
        const message = response.text?.trim();
        if (message) return Response.json({ message, source: "gemini" });
      } catch (error) {
        console.error("Không tạo được kế hoạch bán hàng bằng Gemini:", error);
      }
      return Response.json({ message: fallback, source: "template" });
    }

    const result = calculateOrder(action.params);

    // Không có câu hỏi: viết tin nhắn gửi KHÁCH. Chỉ diễn đạt lại tin mẫu, không thêm số nội bộ (lãi, vốn, phí).
    if (!action.userQuestion) {
      const reply = buildCustomerReply(action.params, result, action.productName ?? "sản phẩm");
      if (!getServerEnv().GEMINI_API_KEY) return Response.json({ message: reply.text, source: "template" });
      try {
        const response = await generateContent({
          contents: [
            "Viết lại tin nhắn shop gửi khách hàng dưới đây cho tự nhiên, lịch sự, tiếng Việt, tối đa 3 câu.",
            "Giữ đúng mọi số tiền và số lượng, viết số tiền dạng 300.000đ. Không thêm số nào khác.",
            "Không nhắc lãi, giá vốn, phí sàn, biên lãi, giá hoà vốn hay chi phí của shop.",
            `Tin nhắn: ${reply.text}`,
          ].join("\n"),
          config: { temperature: 0.4 },
        });
        const message = response.text?.trim();
        const internal = /lãi|vốn|biên|hoà vốn|hòa vốn|phí sàn/i;
        if (message && !internal.test(message) && findUnverifiedNumbers(message, { amounts: reply.amounts, rates: [] }).length === 0) {
          return Response.json({ message, source: "gemini" });
        }
      } catch (error) {
        console.error("Không viết lại được tin nhắn gửi khách, dùng mẫu:", error);
      }
      return Response.json({ message: reply.text, source: "template" });
    }

    const fallback = buildFallbackMessage(action.params, result, action.productName ?? "sản phẩm");
    if (!getServerEnv().GEMINI_API_KEY) {
      return Response.json({ message: fallback, source: "template" });
    }

    const prompt = [
      "Trả lời câu hỏi mới nhất như một trợ lý bán hàng đang trò chuyện, bằng tiếng Việt tự nhiên. Dùng ngữ cảnh để hiểu câu nối tiếp và tập trung vào thay đổi hoặc điều người bán đang hỏi.",
      "Không mở đầu bằng mẫu 'Mình hiểu đơn...' và không lặp lại toàn bộ thông tin đơn, lãi, biên lãi, giá hòa vốn nếu người bán không hỏi các mục đó.",
      "Viết số tiền dạng 300.000đ và phần trăm dạng 26%.",
      action.conversationContext ? `Ngữ cảnh hội thoại trước đó:\n${action.conversationContext}` : "",
      `Câu hỏi mới nhất: ${action.userQuestion}`,
      "Các kết quả công thức bên dưới là nguồn sự thật. Không tự tính lại, không đổi hoặc bịa con số; chỉ dùng số tiền/phần trăm có trong dữ liệu. Nếu cần nêu phép so sánh chưa có sẵn, diễn đạt định tính thay vì tự tính số mới.",
      "Không tư vấn thuế. Tối đa 3 câu.",
      `Sản phẩm: ${action.productName || "chưa rõ"}`,
      `Giá sau khuyến mãi mỗi sản phẩm: ${result.salePricePerUnit} đồng`,
      `Giá lẻ: ${action.params.unitPrice} đồng`,
      `Giá sỉ: ${action.params.customerOffer || "không có"} đồng`,
      `Giá vốn mỗi sản phẩm: ${action.params.unitCost} đồng`,
      `Số lượng: ${action.params.quantity}`,
      `Thông số phí/chi phí: phí sàn ${action.params.platformFeeRate * 100}%, phí thanh toán ${action.params.transactionRate * 100}%, thuế ${action.params.taxRate * 100}%, quảng cáo ${action.params.adRate * 100}%, phí xử lý đơn ${action.params.orderFee} đồng, ship khách trả ${action.params.customerShipping} đồng, ship shop chịu ${action.params.shopShipping} đồng, COD ${action.params.codFee} đồng, quảng cáo cố định ${action.params.adPerOrder} đồng, giảm giá shop ${action.params.shopDiscount} đồng, Voucher Xtra ${action.params.voucherXtra ? "đang bật" : "đang tắt"}, PiShip ${action.params.piShip ? "đang bật" : "đang tắt"}.`,
      `Lãi ròng mỗi sản phẩm: ${Math.round(result.unitProfit)} đồng`,
      `Tổng lãi ròng đơn hàng: ${Math.round(result.totalProfit)} đồng`,
      `Biên lãi ròng: ${(result.margin * 100).toFixed(1)}%`,
      `Chi tiết các khoản trừ đã tính: ${result.deductions.map((line) => `${line.label}: ${Math.round(line.amount)} đồng`).join("; ")}`,
      `Giá hòa vốn sau khuyến mãi mỗi sản phẩm: ${result.breakEvenPrice ?? "không xác định"} đồng`,
      `Giá niêm yết mục tiêu: ${result.targetPrice ?? "không xác định"} đồng`,
      `Biên lãi mục tiêu: ${(action.params.targetMargin * 100).toFixed(0)}%`,
    ].join("\n");

    try {
      const response = await generateContent({
        contents: prompt,
        config: { temperature: 0.3 },
      });
      const message = response.text?.trim();
      const allowed = {
        amounts: [
          action.params.unitPrice,
          action.params.customerOffer,
          action.params.unitCost,
          action.params.shopDiscount,
          action.params.orderFee,
          action.params.customerShipping,
          action.params.shopShipping,
          action.params.codFee,
          action.params.adPerOrder,
          action.params.quantity,
          result.salePricePerUnit,
          result.revenue,
          result.cost,
          result.totalDeductions,
          ...result.deductions.map((line) => line.amount),
          Math.round(result.unitProfit),
          Math.round(result.totalProfit),
          result.breakEvenPrice ?? 0,
          result.targetPrice ?? 0,
        ],
        rates: [
          action.params.platformFeeRate,
          action.params.transactionRate,
          action.params.taxRate,
          action.params.adRate,
          action.params.targetMargin,
          result.margin,
        ],
      };
      if (message && findUnverifiedNumbers(message, allowed).length === 0) {
        return Response.json({ message, source: "gemini" });
      }
      if (message) {
        const conversationalRewrite = await generateContent({
          contents: [
            "Viết lại câu trả lời thành lời nhắn hội thoại tự nhiên, ngắn gọn, tập trung đúng câu hỏi mới nhất của người bán.",
            "Không viết bất kỳ chữ số, số tiền, phần trăm hay phép tính nào. Không lặp lại toàn bộ đơn. Trả lời tối đa 3 câu.",
            action.conversationContext ? `Ngữ cảnh:\n${action.conversationContext}` : "",
            `Câu hỏi mới nhất: ${action.userQuestion}`,
            `Ý cần trả lời: ${message}`,
          ].filter(Boolean).join("\n\n"),
          config: { temperature: 0.5 },
        });
        const rewrite = conversationalRewrite.text?.trim();
        if (rewrite && findUnverifiedNumbers(rewrite, { amounts: [], rates: [] }).length === 0) {
          return Response.json({ message: rewrite, source: "gemini" });
        }
      }
    } catch (error) {
      console.error("Không tạo được tin nhắn bằng Gemini, dùng mẫu cục bộ:", error);
    }

    return Response.json({ message: fallback, source: "template" });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Nội dung gửi lên không phải JSON hợp lệ." }, { status: 400 });
    }
    if (error instanceof RangeError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return errorResponse(error);
  }
}

function buildFallbackMessage(
  params: z.infer<typeof OrderCalculationInputSchema>,
  result: ReturnType<typeof calculateOrder>,
  productName: string,
): string {
  const money = (value: number | null) => (value === null ? "chưa xác định" : `${Math.round(value).toLocaleString("vi-VN")}đ`);
  const targetPrice = result.targetPrice === null
    ? "Chưa có mức giá phù hợp với biên lãi mục tiêu đã chọn."
    : `Nếu muốn đạt lãi ${Math.round(params.targetMargin * 100)}%, giá niêm yết tham khảo là ${money(result.targetPrice)}.`;
  return `Với ${productName}, giá sau khuyến mãi ${money(result.salePricePerUnit)} mỗi sản phẩm đang cho lãi khoảng ${money(Math.round(result.unitProfit))}/sản phẩm, tổng đơn khoảng ${money(Math.round(result.totalProfit))}. Giá hòa vốn sau khuyến mãi ước tính ${money(result.breakEvenPrice)} mỗi sản phẩm. ${targetPrice} Đây là ước tính theo biểu phí và chi phí bạn đã chọn.`;
}

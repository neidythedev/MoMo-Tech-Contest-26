/** Báo phần việc chưa làm, để API trả 501 thay vì lỗi 500 khó hiểu. */
export class NotImplementedError extends Error {
  constructor(feature: string) {
    super(`Chưa làm: ${feature}`);
    this.name = "NotImplementedError";
  }
}

/** Gemini quá tải hoặc hết lượt sau khi đã thử lại; API trả 503 kèm lời nhắn dễ hiểu. */
export class AiUnavailableError extends Error {
  constructor(cause: unknown) {
    super("Trợ lý AI đang quá tải. Vui lòng thử lại sau ít phút hoặc nhập thông số bằng tay.", {
      cause,
    });
    this.name = "AiUnavailableError";
  }
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Không có quyền");
    this.name = "UnauthorizedError";
  }
}

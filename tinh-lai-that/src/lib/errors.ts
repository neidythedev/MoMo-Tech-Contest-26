/** Báo phần việc chưa làm, để API trả 501 thay vì lỗi 500 khó hiểu. */
export class NotImplementedError extends Error {
  constructor(feature: string) {
    super(`Chưa làm: ${feature}`);
    this.name = "NotImplementedError";
  }
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Không có quyền");
    this.name = "UnauthorizedError";
  }
}

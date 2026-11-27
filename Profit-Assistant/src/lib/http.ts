import "server-only";
import { timingSafeEqual } from "node:crypto";
import { ZodError } from "zod";
import { getServerEnv } from "@/lib/env";
import { AiUnavailableError, NotImplementedError, UnauthorizedError } from "@/lib/errors";

/** Chuyển lỗi thành phản hồi JSON có mã HTTP phù hợp; lỗi lạ được log và giấu chi tiết. */
export function errorResponse(error: unknown): Response {
  if (error instanceof ZodError) {
    return Response.json({ error: "Dữ liệu không hợp lệ", issues: error.issues }, { status: 400 });
  }
  if (error instanceof UnauthorizedError) {
    return Response.json({ error: error.message }, { status: 401 });
  }
  if (error instanceof NotImplementedError) {
    return Response.json({ error: error.message }, { status: 501 });
  }
  if (error instanceof AiUnavailableError) {
    console.error(error.cause);
    return Response.json({ error: error.message }, { status: 503 });
  }
  console.error(error);
  return Response.json({ error: "Lỗi máy chủ" }, { status: 500 });
}

/** Yêu cầu header `Authorization: Bearer <ADMIN_TOKEN>`. Chưa đặt ADMIN_TOKEN thì chặn hết. */
export function requireAdmin(request: Request): void {
  const expected = getServerEnv().ADMIN_TOKEN;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !safeEqual(provided, expected)) {
    throw new UnauthorizedError();
  }
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

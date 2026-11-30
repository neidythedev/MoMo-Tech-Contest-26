import { z } from "zod";
import { errorResponse } from "@/lib/http";
import { deleteOrder, requireOwnerHash } from "@/lib/orders/store";
import { requireDatabase } from "@/lib/fees/updates/service";

/** Xoá một đơn đã lưu; chỉ xoá được đơn của chính mã trong header. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/orders/[id]">): Promise<Response> {
  try {
    const ownerHash = requireOwnerHash(request);
    const id = z.coerce.number().int().positive().parse((await ctx.params).id);
    const deleted = await deleteOrder(requireDatabase(), ownerHash, id);
    return deleted ? Response.json({ deleted: id }) : Response.json({ error: "Không tìm thấy đơn." }, { status: 404 });
  } catch (error) {
    return errorResponse(error);
  }
}

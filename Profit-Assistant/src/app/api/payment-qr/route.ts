import { connection } from "next/server";
import { z } from "zod";
import { requireDatabase } from "@/lib/fees/updates/service";
import { errorResponse, readJson } from "@/lib/http";
import { deletePaymentQr, getPaymentQr, savePaymentQr } from "@/lib/orders/qr-store";
import { requireOwnerHash } from "@/lib/orders/store";

/** Mã QR nhận tiền MoMo của shop, theo mã ẩn danh trong header x-order-key. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    const ownerHash = requireOwnerHash(request);
    return Response.json({ qr: await getPaymentQr(requireDatabase(), ownerHash) });
  } catch (error) {
    return errorResponse(error);
  }
}

const SaveSchema = z.object({ image: z.string().min(1), payload: z.string().max(512).nullable().default(null) });

export async function PUT(request: Request): Promise<Response> {
  try {
    const ownerHash = requireOwnerHash(request);
    const { image, payload } = SaveSchema.parse(await readJson(request));
    return Response.json({ qr: await savePaymentQr(requireDatabase(), ownerHash, image, payload) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const ownerHash = requireOwnerHash(request);
    await deletePaymentQr(requireDatabase(), ownerHash);
    return Response.json({ qr: null });
  } catch (error) {
    return errorResponse(error);
  }
}

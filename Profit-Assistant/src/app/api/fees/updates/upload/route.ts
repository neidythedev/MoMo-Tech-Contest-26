import { CatalogPlatformSchema } from "@/lib/fees/catalog";
import { BadRequestError } from "@/lib/errors";
import { errorResponse, requireAdmin } from "@/lib/http";
import { runUploadedFeeCheck } from "@/lib/fees/updates/service";

/** Đọc PDF vài chục trang có thể mất vài chục giây. */
export const maxDuration = 60;

/** Vercel giới hạn body request khoảng 4,5 MB; file biểu phí thật chỉ 1–2 MB. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Người duyệt tải file PDF biểu phí lên (form-data: platform, file) khi không có link dùng được. */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAdmin(request);
    const form = await request.formData().catch(() => {
      throw new BadRequestError("Gửi file bằng form-data");
    });
    const platform = CatalogPlatformSchema.parse(form.get("platform"));
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new BadRequestError("Chọn file PDF biểu phí trước.");
    if (file.size > MAX_UPLOAD_BYTES) throw new BadRequestError("File quá lớn, tối đa 4 MB.");
    return Response.json(await runUploadedFeeCheck(platform, file.name, new Uint8Array(await file.arrayBuffer())));
  } catch (error) {
    return errorResponse(error);
  }
}

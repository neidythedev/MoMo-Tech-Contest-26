/** M6 – Giao diện chính (Thiện). Trang tạm cho tới khi có mockup đã chốt. */
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-widest text-accent">
        MoMo TechDay 2026
      </p>
      <h1 className="text-4xl font-bold">Trợ lý Tính lãi thật</h1>
      <p className="text-lg leading-relaxed">
        Gõ một câu hỏi hoặc dán đoạn chat của khách, trợ lý tính lãi ròng, giá hòa vốn theo bảng
        phí đã duyệt và soạn sẵn 2–3 phương án báo giá.
      </p>
      <p className="text-base opacity-70">Giao diện đang được xây dựng.</p>
    </main>
  );
}

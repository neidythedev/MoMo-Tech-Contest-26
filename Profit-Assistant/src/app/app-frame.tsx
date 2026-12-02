"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type Platform = "shopee" | "tiktok" | "facebook";

const NAV = [
  { href: "/", label: "Tính lãi", icon: "calc" },
  { href: "/phan-tich", label: "Phân tích bảng hàng", icon: "chart" },
  { href: "/don-da-chot", label: "Đơn Facebook đã chốt", icon: "receipt" },
  { href: "/cap-nhat-phi", label: "Cập nhật bảng phí", icon: "refresh" },
] as const;

function Icon({ name }: { name: (typeof NAV)[number]["icon"] }) {
  const common = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "calc":
      return (
        <svg {...common}>
          <rect x="5" y="3" width="14" height="18" rx="2.5" />
          <path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01" />
        </svg>
      );
    case "chart":
      return (
        <svg {...common}>
          <path d="M4 20h16" />
          <path d="M7 16v-5M12 16V7M17 16v-8" />
        </svg>
      );
    case "receipt":
      return (
        <svg {...common}>
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
          <path d="M9 8h6M9 12h6" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
          <path d="M4 3v5h5" />
          <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
          <path d="M20 21v-5h-5" />
        </svg>
      );
  }
}

/**
 * Khung chung của mọi trang: menu bên trái có icon, nội dung bên phải.
 * `platform` (chỉ trang Tính lãi) đổi màu chủ đạo theo sàn đang chọn.
 */
export default function AppFrame({ children, platform, className }: { children: ReactNode; platform?: Platform; className?: string }) {
  const pathname = usePathname();
  return (
    <div className={`app-frame${className ? ` ${className}` : ""}`} data-platform={platform}>
      <nav className="side-nav" aria-label="Menu chính">
        <Link className="side-brand" href="/" aria-label="Tính lãi thật">
          <span className="side-brand-mark" aria-hidden="true">₫</span>
          <span className="side-brand-name">tính lãi <b>thật</b></span>
        </Link>
        <ul>
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link className={active ? "side-link active" : "side-link"} href={item.href} aria-current={active ? "page" : undefined} title={item.label}>
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="app-main">{children}</div>
    </div>
  );
}

# Fees and product documents

- `product/Tính lãi thật.pdf`: product rules and calculation assumptions implemented in the calculator.
- `data/fees_day_du.csv`: source fee rows; the application catalog currently includes the prototype's fashion, office-supplies, and beauty categories.
- `../src/lib/fees/fee-catalog.json`: local JSON catalog derived from those CSV rows.
- `../src/lib/fees/fee-table.sample.json`: broad category fee rates used as the Supabase fallback.

The listed platform schedules apply to regular Shopee sellers (effective 23 May 2026) and TikTok Shop Marketplace sellers (effective 3 July 2026). TikTok Mall has a separate schedule. The transaction, tax, per-order, Voucher Xtra, and PiShip defaults come from the supplied product PDF/prototype and are editable in the UI. Check the linked platform source before relying on a rate for a real pricing decision.

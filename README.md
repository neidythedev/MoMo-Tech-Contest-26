# MoMo TechDay 2026 — Profit Assistant

An app for helping small sellers on Shopee, TikTok Shop, and Facebook estimate net profit and break-even prices before confirming an order. The calculator and local sample fee data work without API keys; Gemini and Supabase are optional.

## Repository layout

- [`Profit-Assistant/`](Profit-Assistant/): application source and app-specific documentation.
- [`Profit-Assistant/docs/`](Profit-Assistant/docs/): competition brief, proposal, planning documents, product references, and fee data.
- [`Profit-Assistant/docs/requirements/Exam _ MoMo TechDay 2026.pdf`](Profit-Assistant/docs/requirements/Exam%20_%20MoMo%20TechDay%202026.pdf): official competition brief.
- [`Profit-Assistant/docs/proposal/Proposal_Tinh_lai_that_v2.pdf`](Profit-Assistant/docs/proposal/Proposal_Tinh_lai_that_v2.pdf): current proposal.
- [`Profit-Assistant/docs/planning/Viec_can_lam.xlsx`](Profit-Assistant/docs/planning/Viec_can_lam.xlsx): primary task tracker.

## Run locally

Requires Node.js 24 or newer.

```bash
cd Profit-Assistant
npm install
npm run dev
```

Open http://localhost:3000. See the [application README](Profit-Assistant/README.md) for optional environment variables, calculation details, and API routes.

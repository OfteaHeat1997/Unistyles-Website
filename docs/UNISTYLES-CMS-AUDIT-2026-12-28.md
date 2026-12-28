# UniStyles · Directus CMS integration audit
Date: 2026-12-28 · Scope: code inspection, **not** a production verification.

## Read before deploying
- Work in draft PR #2. Keep the active checkout/delivery/email fixes in `master`. Do not force-merge or overwrite production.
- Directus is for editorial content and published product/catalog records. The commerce backend must remain authoritative for orders, payment state, delivery quotes, customer accounts and private data.
- The current Directus `pages` schema already includes `title`, `slug`, `content`, `excerpt`, `featured_image` and SEO fields. This change uses that existing schema; it does not migrate the database.
- CMS edits, public-read permissions, media access, preview iframe, authorized editor role and deployed URLs **must be verified** independently before publishing.

## Storefront page and shared-component map
| Area | Data source in draft PR #2 | What is not yet fully CMS editable |
|---|---|---|
| Home, hero, promotions | Directus `homepage`; product/category/brand selections from current records | Slide input uses JSON; editor's actual saving and uploads not production-verified |
| Header / footer | Directus categories, brands and business settings with fixed safe routes | Layout, some labels, supported brand names and link sets remain coded |
| Category / fragrance / skin-care listing | Directus catalog via `useProductsByCategory` or `useProducts`; `useCategory` descriptive metadata | Filter logic, headings, default descriptions and product presentation remain partly coded |
| Product detail / images | Directus products, image assets, variants, gallery | Size guide, some labels and selection behavior remain coded; stock and checkout need independent end-to-end testing |
| Brand landing | Directus brands and products | Brand route whitelist and fallback logos remain coded |
| About | Directus `pages/about`, `homepage` promo assets, brand records | Several secondary promotional panels/values remain coded |
| Contact | Directus `pages/contact` plus `business_settings`, delivery policy and WhatsApp | Form wording and presentation remain coded |
| FAQ | Directus `pages/faq`: headings (H2/H3) followed by paragraphs become collapsible FAQ rows | Falls back to existing hardcoded Q&A if CMS content has no valid Q&A. Terms/returns policy must be approved before editing |
| Shipping | Directus `pages/shipping` informational copy | Actual zone charges/availability from commerce API, not CMS copy |
| Terms | Directus `pages/terms` content and title if supplied; otherwise existing copy | Legal accuracy, disclosure date, approval and backend-affecting rules require separate review |
| Privacy | Directus `pages/privacy` content and title if supplied; otherwise existing copy | Privacy/legal approval and data-handling implementation require separate review |
| Cart, checkout, accounts, payment, tracking, admin | Commerce backend, session and private APIs | **Do not** expose as publicly editable Directus pages; only non-transactional support copy should be considered |
| Directus visual preview | Isolated `portada-directus.html` + `portada-directus.jsx` for Home/About/Contact/FAQ/Shipping | Does not edit customer account, cart or checkout. Must validate server CSP, allowed iframe origin, CMS account permissions, media picker and `onSaved` refresh in deployed environment |

## Changes on this branch during the audit
- `Terms` and `Privacy` can display safe text-only headings/paragraphs from existing Directus `pages`, preserving the hardcoded copy if the CMS page lacks valid sections.
- `FAQ` displays H2/H3 questions with following P/LI answers from existing Directus page content, and falls back to existing Q&A when no complete question exists.
- Added deterministic tests for FAQ heading/answer grouping and empty CMS content fallback.

## Validation checklist — not marked complete
- [ ] Rebase or merge draft PR #2 against the current `master` after reconciling all concurrent checkout and UX changes; rerun CI.
- [ ] Confirm frontend build and frontend tests for **this** commit; investigate backend integration failure separately.
- [ ] Verify public `pages` read access and appropriate restrictions on private commerce collections.
- [ ] Edit FAQ, Terms and Privacy with an authorized *test* Directus user; check the resulting live text, ordering and rollback.
- [ ] Review and approve legal/return/payment/delivery wording with business owner before publication.
- [ ] Verify Directus preview iframe and file picker, and test role-scoped permissions for Nelsy.
- [ ] Compare every available product/photo/logo against real inventory; test missing assets and deleted items.
- [ ] Use a development/test environment to verify cart and stock per variant, checkout, zones, payments and email before advertising working live payments.
- [ ] Update the Spanish owner manual with dated **real** screenshots after successful testing.

Evidence: GitHub PR #2 and the current `master`; Figma design `xppnx0lhz0TIiDAmfkPone`; Drive `UNISTYLES_RESEARCH`. This is a technical checkpoint and not user research findings.

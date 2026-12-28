// Bra styles by manufacturer reference.
//
// The catalogue has no value in `style` for any bra, so these come from the
// product title / tags / description of the same reference on leonisa.co
// (checked 26 Dec 2026). References that could not be found there (011654,
// 091007, 091044, 091060, 091089, 71222, 71341) are left out on purpose:
// do not guess them. A style filled in on the product always wins over this map.
const STYLES_BY_REF = {
  '011473': ['Wireless'],
  '011715': ['Full Coverage'],
  '011841': ['Strapless', 'Push-Up', 'Wireless'],
  '011911': ['Strapless', 'Push-Up'],
  '011968': ['Strapless', 'Push-Up'],
  '011970': ['Full Coverage'],
  '011977': ['Wireless'],
  '011986': ['Strapless'],
  '71318': ['Strapless', 'Balconette'],
  '71332': ['Push-Up'],
  '71339': ['Full Coverage'],
  '091001': ['Lace'],
  '091026': ['Full Coverage', 'Lace'],
  '091054': ['Full Coverage', 'Wireless'],
  '091058': ['Push-Up', 'Wireless'],
  '091151': ['Strapless'],
  '091174': ['Full Coverage', 'Wireless']
}

// "REF 011970 C" is reference 011970 in cup C. Comma-separated, like the CMS field.
export function braStyle(product) {
  const base = String(product?.ref ?? '').match(/\d+/)?.[0]
  return product?.style || STYLES_BY_REF[base]?.join(', ') || null
}

// Bra styles by manufacturer reference.
//
// The catalogue has no value in `style` for any bra, so these come from the
// product title / tags / description of the same reference on leonisa.co
// (checked 26 Dec 2026). References that could not be found there (011654,
// 091007, 091044, 091060, 091089, 71222, 71341) are left out on purpose:
// do not guess them. A style filled in on the product always wins over this map.
export const BRA_STYLES = [
  { id: 'strapless', label: 'Strapless' },
  { id: 'push-up', label: 'Push-up' },
  { id: 'wireless', label: 'Wireless' },
  { id: 'full-coverage', label: 'Full coverage' },
  { id: 'lace', label: 'Lace' },
  { id: 'balconette', label: 'Balconette' },
  { id: 'sports', label: 'Sports' }
]

export const STYLES_BY_REF = {
  '011473': ['wireless'],
  '011715': ['full-coverage'],
  '011841': ['strapless', 'push-up', 'wireless'],
  '011911': ['strapless', 'push-up'],
  '011968': ['strapless', 'push-up'],
  '011970': ['full-coverage'],
  '011977': ['wireless'],
  '011986': ['strapless'],
  '71318': ['strapless', 'balconette'],
  '71332': ['push-up'],
  '71339': ['full-coverage'],
  '091001': ['lace'],
  '091026': ['full-coverage', 'lace'],
  '091054': ['full-coverage', 'wireless'],
  '091058': ['push-up', 'wireless'],
  '091151': ['strapless'],
  '091174': ['full-coverage', 'wireless']
}

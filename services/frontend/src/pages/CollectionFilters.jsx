import { choices, fieldLabel, matchesItem } from './collectionModel'

export const filterLabels = {
  gender: 'For', type: 'Product type', brand: 'Brand', family: 'Scent family', intensity: 'Intensity',
  concentration: 'Concentration', occasion: 'Occasion', price: 'Price range', category: 'Category',
  material: 'Material', concern: 'Skin concern', skin: 'Skin type', spf: 'Protection factor',
  step: 'Routine step', q: 'Search', min: 'Min. XCG', max: 'Max. XCG', stock: 'In stock'
}

export function filterGroups(items, fields, filters, ranges) {
  return fields.map(field => ({
    field, options: choices(items, field, filters, ranges),
    total: items.filter(item => matchesItem(item, filters, ranges, field)).length
  })).filter(group => {
    const { field, options } = group
    if (filters[field]) return true
    if (field === 'gender' && options.length === 1 && options[0].value === 'unisex') return false
    return options.length > 0
  })
}

export function ActiveFilters({ filters, groups, update, clear }) {
  const keys = Object.keys(filters)
  if (!keys.length) return null
  return (
    <div className="uc-chips">
      {keys.flatMap(field => [].concat(filters[field]).map(value => {
        const option = groups.find(group => group.field === field)?.options.find(item => item.value === value)
        const caption = field === 'stock' ? filterLabels.stock :
          filterLabels[field] + ' · ' + (option?.label || fieldLabel(value))
        const next = Array.isArray(filters[field]) ? filters[field].filter(entry => entry !== value) : ''
        return <button key={field + value} onClick={() => update({ [field]: next })}
          aria-label={'Remove ' + caption}>{caption} <span aria-hidden="true">×</span></button>
      }))}
      <button onClick={clear}>Clear all</button>
    </div>
  )
}

export function CollectionTabs({ group, filters, update, allLabel }) {
  if (!group || !group.options.length) return null
  const { field, options, total } = group
  return (
    <nav className="uc-tabs" aria-label={filterLabels[field]}>
      {[{ value: '', label: allLabel || 'All', count: total }, ...options].map(option =>
        <button type="button" key={option.value} aria-pressed={(filters[field] || '') === option.value}
          disabled={!option.count && !!option.value && filters[field] !== option.value}
          onClick={() => update({ [field]: option.value })}>
          {option.label} <span>({option.count})</span>
        </button>
      )}
    </nav>
  )
}

export default function CollectionFilters({ groups, filters, update, clear, help, onFind,
  quizTitle, minMax, bounds, invalidRange, count, onDone, tabField, category }) {
  const active = Object.values(filters).flat().length
  const mobile = !!onDone
  const multiselect = (field, value) => {
    const selected = filters[field] || []
    return selected.includes(value) ? selected.filter(entry => entry !== value) : [...selected, value]
  }
  const sets = groups.find(group => group.field === 'type')?.options.find(option => option.value === 'sets')
  return (
    <div className="uc-filters">
      <h2>Filters</h2>
      {active > 0 && <button className="uc-clear" type="button" onClick={clear}>Clear All Filters ({active})</button>}
      <label className="uc-search">
        <span>Search</span>
        <input type="search" value={filters.q || ''} placeholder="Name, brand or reference"
          onChange={event => update({ q: event.target.value })} />
      </label>
      <label className="uc-choice">
        <input type="checkbox" checked={!!filters.stock} onChange={event => update({ stock: event.target.checked ? '1' : '' })} />
        In stock only
      </label>
      {groups.filter(group => group.field !== tabField || mobile).map(({ field, options, total }) => {
        if (!options.length) return null
        const multiple = field === 'material'
        const selected = filters[field]
        return (
          <fieldset key={field}>
            <legend>{category === 'cremas' && field === 'type' ? 'Application area' : filterLabels[field]}</legend>
            {!multiple && <label className="uc-choice">
              <input type="radio" name={(mobile ? 'mobile-' : 'desktop-') + field} checked={!selected}
                onChange={() => update({ [field]: '' })} />
              All <span>({total})</span>
            </label>}
            {options.map(({ value, label, count: amount }) => {
              const checked = multiple ? !!selected?.includes(value) : selected === value
              return (
                <label key={value} className="uc-choice">
                  <input type={multiple ? 'checkbox' : 'radio'} value={value}
                    name={(mobile ? 'mobile-' : 'desktop-') + field} checked={checked} disabled={!amount && !checked}
                    onChange={() => update({ [field]: multiple ? multiselect(field, value) : value })} />
                  {label} <span>({amount})</span>
                </label>
              )
            })}
          </fieldset>
        )
      })}
      {minMax && <fieldset>
        <legend>Custom price (XCG)</legend>
        <div className="uc-range">
          {['min', 'max'].map(key => (
            <input key={key} type="number" min="0" step="0.01" inputMode="decimal" aria-label={filterLabels[key]}
              placeholder={key === 'min' ? 'Min' : 'Max'} value={filters[key] ?? ''}
              aria-invalid={invalidRange} onChange={event => update({ [key]: event.target.value, price: '' })} />
          ))}
        </div>
        {bounds && bounds[0] < bounds[1] && <div className="uc-sliders">
          {['min', 'max'].map((key, index) => {
            const position = Math.min(bounds[1], Math.max(bounds[0], Number(filters[key] ?? bounds[index])))
            return <label key={key}>
              {index === 0 ? 'From' : 'To'} XCG {position.toFixed(2)}
              <input type="range" min={bounds[0]} max={bounds[1]} step="0.01" value={position}
                onChange={event => {
                  const value = Number(event.target.value)
                  const changes = { [key]: value, price: '' }
                  if (index === 0 && filters.max && value > Number(filters.max)) changes.max = value
                  if (index === 1 && filters.min && value < Number(filters.min)) changes.min = value
                  update(changes)
                }} />
            </label>
          })}
        </div>}
        {invalidRange && <p role="alert">Minimum price must not exceed maximum price.</p>}
      </fieldset>}
      {sets && <button className="uc-find" onClick={() => { update({ type: 'sets' }, true); onDone?.() }}>
        Shop Sets
      </button>}
      {onFind && <button className="uc-find" onClick={onFind}>{quizTitle}</button>}
      {help && <a className="uc-help" href={help} target="_blank" rel="noopener noreferrer">
        <i className="fab fa-whatsapp" aria-hidden="true" /> Ask us on WhatsApp
      </a>}
      {mobile && <button type="button" className="uc-primary uc-apply" onClick={onDone}>
        Show {count} {count === 1 ? 'product' : 'products'}
      </button>}
    </div>
  )
}

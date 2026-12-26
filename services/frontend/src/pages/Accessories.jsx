import Collection from './Collection'

export default function Accessories() {
  return <Collection category="accesorios" tag="Accessories Collection" title="Elegant Jewelry"
    description="Explore necklaces, earrings, bracelets, rings and matching sets."
    fields={['type', 'material', 'occasion', 'brand', 'price']} tabField="type"
    metadata={['type', 'material']} minMax />
}

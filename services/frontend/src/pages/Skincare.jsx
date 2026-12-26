import Collection from './Collection'

export default function Skincare() {
  return <Collection category="cremas" tag="Premium Skincare" title="Nourish Your Skin"
    description="Browse creams and lotions by application area, brand or ingredient."
    fields={['concern', 'type', 'skin', 'brand', 'price', 'step']} tabField="concern"
    quizTitle="Find Your Perfect Routine"
    quizFields={['type', 'skin', 'concern', 'brand', 'price']} routine
    metadata={['type', 'ingredients']} />
}

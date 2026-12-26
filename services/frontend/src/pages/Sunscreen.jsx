import Collection from './Collection'

export default function Sunscreen() {
  return <Collection category="bloqueador" tag="Sun Protection" title="Premium Sun Protection"
    description="Compare sunscreen formats and check each product’s protection factor."
    fields={['spf', 'type', 'skin', 'brand', 'price', 'step']} tabField="spf" high={35}
    quizTitle="Find Your Perfect Sunscreen"
    quizFields={['spf', 'type', 'skin', 'brand', 'price']} routine
    metadata={['spf', 'type']} />
}

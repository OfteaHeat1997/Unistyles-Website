import Collection from './Collection'

export default function Perfume() {
  return <Collection category="perfume" tag="Premium Collection" title="Luxury Fragrances"
    description="Explore fragrances by brand, reference and price."
    fields={['gender', 'brand', 'price', 'concentration', 'family', 'intensity', 'occasion']}
    tabField="gender" allLabel="All Fragrances" low={30} high={60}
    quizTitle="Find Your Signature Scent"
    quizFields={['gender', 'occasion', 'family', 'intensity', 'concentration', 'brand', 'price']}
    metadata={['concentration', 'family', 'intensity']} />
}

import Collection from './Collection'

export default function FacialCleansing() {
  return <Collection category="limpieza-facial" tag="Facial Cleansing" title="Radiant Clean Skin"
    description="Explore facial cleansers, toners and exfoliators."
    fields={['type', 'brand', 'skin', 'concern', 'price', 'step']} tabField="type" high={35}
    quizTitle="Find Your Perfect Cleanser"
    quizFields={['type', 'skin', 'concern', 'brand', 'price']} routine
    metadata={['type', 'skin']} />
}

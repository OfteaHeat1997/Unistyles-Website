import Collection from './Collection'

export default function PersonalCare() {
  return <Collection category="desodorantes" tag="Daily Essentials" title="Personal Care"
    description="Deodorants, talc and everyday personal care."
    fields={['type', 'gender', 'brand', 'price']}
    metadata={['type', 'gender']} />
}

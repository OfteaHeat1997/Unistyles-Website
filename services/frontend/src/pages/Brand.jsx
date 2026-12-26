import { Link, useParams } from 'react-router-dom'
import { useBrands, useProducts } from '../hooks/useProducts'
import { CollectionView } from './Collection'
import { brandKey, brandName } from './collectionModel'

export default function Brand() {
  const { brandId } = useParams()
  const brands = useBrands()
  const key = brandKey(brandId)
  const brand = brands.data?.find(entry => brandKey(entry.slug) === key) ||
    brands.data?.find(entry => brandKey(entry.name) === key)
  const query = useProducts({ brand: brand?.slug, enabled: !!brand })

  if (brands.isLoading) return <p className="uc-message" role="status">Loading brand…</p>
  if (brands.isError) return <div className="uc-message" role="alert">
    <p>Unable to load brands.</p>
    <button className="uc-primary" onClick={() => brands.refetch()}>Try again</button>
  </div>
  if (!brand) return <div className="uc-message">
    <h1>Brand not found</h1>
    <Link to="/">Return to Home</Link>
  </div>

  // The local fallback returns the complete collection, even for a brand query.
  const products = query.data?.products?.filter(product => product.brand?.slug && brand.slug
    ? product.brand.slug === brand.slug
    : brandKey(brandName(product)) === brandKey(brand.name))
  return <CollectionView key={brand.slug || brand.id} category="brand" tag="Shop by brand"
    title={brand.name} description={brand.description} fields={['category', 'price']}
    metadata={['category']} minMax query={{ ...query, data: { products } }} />
}

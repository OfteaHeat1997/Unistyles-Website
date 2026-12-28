import { lazy, Suspense, useState, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import ErrorBoundary from './components/ErrorBoundary'
import Home from './pages/Home'
import { useHomepage } from './hooks/useProducts'
import './storefront.css'
const AccountLink = lazy(() => import('./pages/AccountLink'))

// Code-split: lazy-load pages that aren't needed on initial render
const Category = lazy(() => import('./pages/Category'))
const Perfume = lazy(() => import('./pages/Perfume'))
const PersonalCare = lazy(() => import('./pages/PersonalCare'))
const Skincare = lazy(() => import('./pages/Skincare'))
const Sunscreen = lazy(() => import('./pages/Sunscreen'))
const FacialCleansing = lazy(() => import('./pages/FacialCleansing'))
const Accessories = lazy(() => import('./pages/Accessories'))
const Product = lazy(() => import('./pages/Product'))
const About = lazy(() => import('./pages/About'))
const Contact = lazy(() => import('./pages/Contact'))
const Checkout = lazy(() => import('./pages/Checkout'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Profile = lazy(() => import('./pages/Profile'))
const PaymentCallback = lazy(() => import('./pages/PaymentCallback'))
const Search = lazy(() => import('./pages/Search'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const Terms = lazy(() => import('./pages/Terms'))
const Privacy = lazy(() => import('./pages/Privacy'))
const FAQ = lazy(() => import('./pages/FAQ'))
const Shipping = lazy(() => import('./pages/Shipping'))
const Wishlist = lazy(() => import('./pages/Wishlist'))
const TrackOrder = lazy(() => import('./pages/TrackOrder'))
const Logistics=lazy(()=>import('./pages/Logistics'))
const Admin = lazy(() => import('./pages/Admin'))
const Brand = lazy(() => import('./pages/Brand'))
const NotFound = lazy(() => import('./pages/NotFound'))

// Loading fallback for lazy-loaded pages
function PageLoader() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '50vh' }}>
      <div className="spinner"></div>
    </div>
  )
}

function FragranceRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: '/perfume', search, hash }} replace />
}

function StoreMessages() {
  const { pathname } = useLocation()
  const { data: homepage } = useHomepage()
  const homeTitle = homepage?.seoTitle?.trim()
  const [message, setMessage] = useState('')
  useEffect(() => {
    const title = () => {
      if (pathname === '/' && homeTitle) { document.title = homeTitle; return }
      const heading = document.querySelector('main h1, .collection-heading, h1')?.textContent?.trim()
      const route = pathname.split('/').filter(Boolean).join(' · ').replace(/-/g, ' ')
      const label = pathname === '/' ? 'Colombian Beauty in Curaçao' : heading || route
      document.title = label.charAt(0).toUpperCase() + label.slice(1) + ' | UniStyles Curaçao'
    }
    title()
    const observer = new MutationObserver(title)
    observer.observe(document.getElementById('root'), { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [pathname, homeTitle])
  useEffect(() => {
    const onError = e => setMessage(e.detail)
    window.addEventListener('cart-error', onError)
    return () => window.removeEventListener('cart-error', onError)
  }, [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 9000)
    return () => clearTimeout(timer)
  }, [message])
  return message ? <div className="cart-feedback" role="alert">{message}
    <button aria-label="Dismiss notification" onClick={() => setMessage('')}>×</button></div> : null
}

function App() {
  return (
    <ErrorBoundary>
    <StoreMessages />
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Main site with header/footer */}
        <Route path="/" element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="bras" element={<Category category="bras" />} />
          <Route path="panties" element={<Category category="panties" />} />
          <Route path="shapewear" element={<Category category="shapewear" />} />
          <Route path="perfume" element={<Perfume />} />
          <Route path="colonias" element={<FragranceRedirect />} />
          <Route path="cremas" element={<Skincare />} />
          <Route path="bloqueador" element={<Sunscreen />} />
          <Route path="desodorantes" element={<PersonalCare />} />
          <Route path="limpieza-facial" element={<FacialCleansing />} />
          <Route path="accesorios" element={<Accessories />} />
          <Route path="product/:id" element={<Product />} />
          <Route path="about" element={<About />} />
          <Route path="contact" element={<Contact />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="payment/callback" element={<PaymentCallback />} />
          <Route path="search" element={<Search />} />
          <Route path="login" element={<Login />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="reset-password" element={<AccountLink key="reset" reset />} />
          <Route path="verify-email" element={<AccountLink key="verify" />} />
          <Route path="register" element={<Register />} />
          <Route path="profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="terms" element={<Terms />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="faq" element={<FAQ />} />
          <Route path="shipping" element={<Shipping />} />
          <Route path="wishlist" element={<Wishlist />} />
          <Route path="track-order" element={<TrackOrder />} />
          <Route path="admin" element={<Admin />} />
          <Route path="admin/delivery" element={<Logistics />} />
          <Route path="brand/:brandId" element={<Brand />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
    </ErrorBoundary>
  )
}

export default App

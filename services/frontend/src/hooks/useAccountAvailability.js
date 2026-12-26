import { useQuery } from '@tanstack/react-query'

export function useAccountAvailability(feature) {
  const { data } = useQuery({
    queryKey: ['account-availability'],
    queryFn: async () => {
      const response = await fetch('/api/auth/availability', { cache: 'no-store', redirect: 'error' })
      if (!response.ok) throw new Error('Could not check availability')
      return response.json()
    },
    staleTime: 30000,
    refetchInterval: 60000,
    retry: false
  })
  // Only an explicit false blocks the form. Transient errors remain retryable.
  return data?.[feature] !== false
}

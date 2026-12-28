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
  // Sign-in works without mail. Only offer email actions once the API is ready.
  return feature === 'signIn' ? data?.signIn !== false : data?.[feature] === true
}

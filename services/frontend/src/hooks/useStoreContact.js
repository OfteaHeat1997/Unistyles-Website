import {useDeliveryZones} from './useDeliveryZones'
import {useBusinessSettings} from './useProducts'
import {BUSINESS} from '../config'
import { profileContent } from '../services/profileContent'

function digits(value,fallback){
  const n=String(value||'').replace(/[^0-9]/g,'')
  if(n.length===7) return '5999'+n
  if(/^0?9\d{7}$/.test(n)) return '5999'+n.slice(-7)
  return /^\d{10,15}$/.test(n)?n:fallback.replace(/\D/g,'')
}

export function useStoreContact(){
  const {policy}=useDeliveryZones()
  const {data}=useBusinessSettings()
  return {
    ...profileContent(data, BUSINESS),
    email: /^[^@\s?#]+@[^@\s?#]+\.[^@\s?#]+$/.test(data?.email || '') ? data.email : BUSINESS.email,
    phone:'+'+digits(policy?.storePhone||data?.phone,BUSINESS.phone),
    chat:digits(policy?.storeChat||data?.whatsappNumber,BUSINESS.whatsapp)
  }
}

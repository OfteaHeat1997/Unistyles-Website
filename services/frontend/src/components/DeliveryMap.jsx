import {useEffect,useState} from 'react'
import coast from '../data/curacaoCoast.json'
import { useMap, MapContainer, TileLayer, CircleMarker, Polygon, Tooltip, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { CURACAO_CENTER, CURACAO_BOUNDS } from '../data/curacaoZones'

function LiveBounds({pin,driver}){
  const map=useMap()
  useEffect(()=>{
    map.fitBounds([pin,[driver.lat,driver.lng]],{padding:[35,35],maxZoom:16,animate:false})
  },[map,driver.lat,driver.lng,pin[0],pin[1]])
  return null
}
function PinPicker({ onPick }) {
  useMapEvents({
    click({ latlng }) {
      if (latlng.lat >= 12 && latlng.lat <= 12.45 && latlng.lng >= -69.25 && latlng.lng <= -68.7)
        onPick(latlng.lat, latlng.lng)
    }
  })
  return null
}

export default function DeliveryMap({ address = {}, onPick, boundary = [], stops = [], driver }) {
  const [unavailable,fail]=useState(false)
  const pin = address.lat && address.lng ? [Number(address.lat), Number(address.lng)] : null
  return <MapContainer center={pin || CURACAO_CENTER} zoom={pin ? 16 : 10}
    maxBounds={CURACAO_BOUNDS} scrollWheelZoom={false}
    style={{ background:'#d6e8ed',height: 280, borderRadius: 10, isolation: 'isolate', marginBlock: 12 }}>
    {unavailable && <div style={{position:'absolute',bottom:20,left:6,zIndex:450,background:'white',color:'#254942',padding:'4px 8px',borderRadius:6}}>Sin calles · mapa aproximado</div>}
    {driver && pin && <LiveBounds pin={pin} driver={driver}/>}
    <TileLayer eventHandlers={{tileerror:()=>fail(true),tileload:()=>fail(false)}} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      url={import.meta.env.VITE_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png"} />
    <Polygon positions={coast} interactive={false} pathOptions={{weight:1,color:'#33757b',fillColor:'#f2f1e2',fillOpacity:unavailable?1:0.05}}/>
    {driver && <CircleMarker center={[driver.lat,driver.lng]} radius={9} pathOptions={{color:'#bb4219',fillOpacity:1}}><Tooltip permanent>Repartidora</Tooltip></CircleMarker>}
    {stops.map((stop,i)=><CircleMarker key={stop.id} center={[stop.shipping_address.lat,stop.shipping_address.lng]} radius={11} pathOptions={{color:'#1b4d4f',fillOpacity:1}}>
      <Tooltip permanent direction="center" className="stop-index">{i+1}</Tooltip>

    </CircleMarker>)}
    {onPick && <PinPicker onPick={onPick} />}
    {boundary.length>0 && <Polygon positions={boundary} interactive={false} />}
    {boundary.map((p,i)=><CircleMarker key={i} center={p} radius={4} interactive={false}/>)}
    {pin && <CircleMarker center={pin} radius={10} pathOptions={{ color: 'white', fillColor: '#00675b', fillOpacity: 1 }} />}
  </MapContainer>
}

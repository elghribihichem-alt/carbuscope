'use client'
import {createContext,useCallback,useEffect,useRef,useState} from 'react'
import {useAppStore} from '@/store/app-store'
import {toast} from 'sonner'
export const NetworkFullscreenContext=createContext({fullScreen:false,toggle:async()=>{}})
export function useNetworkFullscreen(){
 const [fullScreen,setFullScreen]=useState(false),owner=useRef(false),saved=useRef<{collapsed:boolean;scrollY:number}|null>(null)
 const toggle=useCallback(async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else{owner.current=true;try{await document.documentElement.requestFullscreen()}catch(e){owner.current=false;throw e}}}
  catch{toast.error('Plein écran indisponible. Vous pouvez utiliser F11.')}
 },[])
 useEffect(()=>{
  const restore=()=>{document.documentElement.removeAttribute('data-bb-network-fullscreen');if(saved.current){useAppStore.getState().setSidebarCollapsed(saved.current.collapsed);window.scrollTo(0,saved.current.scrollY);saved.current=null}}
  const update=()=>{const active=Boolean(document.fullscreenElement)&&owner.current;setFullScreen(active);if(active){saved.current??={collapsed:useAppStore.getState().sidebarCollapsed,scrollY:window.scrollY};useAppStore.getState().setSidebarCollapsed(true);document.documentElement.setAttribute('data-bb-network-fullscreen','true');window.scrollTo(0,0)}else{restore();owner.current=false}}
  document.addEventListener('fullscreenchange',update)
  return()=>{document.removeEventListener('fullscreenchange',update);restore();if(owner.current&&document.fullscreenElement)void document.exitFullscreen().catch(()=>{});owner.current=false}
 },[])
 return {fullScreen,toggle}
}

import type {Metadata} from 'next'
import {CitizenApp} from '@/components/citizen/citizen-app'
export const metadata:Metadata={title:'BLACK BARIL — Stations et avis citoyens',description:'Explorer le réseau tunisien, trouver les services et partager une expérience de station.'}
export default function Application(){return <CitizenApp/>}

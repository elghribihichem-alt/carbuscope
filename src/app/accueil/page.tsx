import type {Metadata} from 'next'
import {WelcomePage} from '@/components/public/welcome-page'
export const metadata:Metadata={title:'BLACK BARIL — Le terrain, une longueur d’avance',description:'L’intelligence territoriale des réseaux de carburant en Tunisie : réseau, terrain, mobilités et affichage urbain dans une même perspective.'}
export default function Accueil(){return <WelcomePage/>}

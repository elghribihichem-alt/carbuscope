'use client'
import { use } from 'react'
import { ConnexionCode } from '@/components/terrain/connexion-code'

export default function LienRegie({ params }: { params: Promise<{ jeton: string }> }) {
  return <ConnexionCode<{ enseigne: string; minutes: number }> jeton={use(params).jeton} api="/api/regie" vers="/regie" espace="Régies"
    intro={<>Une enseigne vous invite à répondre sur sa campagne d’affichage. Demandez un code, puis appelez votre contact : <b>il vous le dictera</b>.</>}
    attente={i => <>Le code est affiché chez <b>{i.enseigne}</b> : appelez votre contact, il vous le dictera.</>} />
}

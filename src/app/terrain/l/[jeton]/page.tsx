'use client'
/**
 * Connexion de l'intervenant : il a ouvert le lien transmis par son responsable. Il demande un code, son responsable
 * le lui dicte par téléphone (aucun SMS n'est envoyé), il le saisit et son espace s'ouvre.
 */
import { use } from 'react'
import { ConnexionCode } from '@/components/terrain/connexion-code'

type Info = { prenom: string; telephone: string; enseigne: string; minutes: number }
export default function LienPage({ params }: { params: Promise<{ jeton: string }> }) {
  return <ConnexionCode<Info> jeton={use(params).jeton} api="/api/terrain" vers="/terrain" espace="Terrain"
    intro={<>Votre responsable vous a transmis ce lien pour ouvrir votre espace de missions. Pour vérifier que c’est bien vous, demandez un code : <b>votre responsable vous l’annoncera par téléphone</b>.</>}
    attente={i => <>Bonjour {i.prenom}. Votre code a été transmis à votre responsable{i.enseigne ? ` chez ${i.enseigne}` : ''} : il va vous appeler au <b>{i.telephone}</b> pour vous le donner.</>} />
}

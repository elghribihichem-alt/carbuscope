'use client'
import {ModuleHeader} from '@/components/shell/module-page'
import {CitizenApp} from '@/components/citizen/citizen-app'
export function MobileB2CView(){return <section className="bb-mobile-showcase flex min-w-0 flex-1 flex-col"><div className="px-6 pt-5"><ModuleHeader title="Application grand public" category="Parcours citoyen" description="Référentiel public commun, recherche de services et contributions distinctes des contrôles des agents."/></div><CitizenApp embedded/></section>}

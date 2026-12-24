import type {ReactNode} from 'react'
import type {LucideIcon} from 'lucide-react'

/** Visual anatomy shared by tenant and platform pages. No access or navigation logic. */
export function ModuleHeader({title,category,description,actions,icon:Icon,id,headingLevel=1}:{title:string;category?:string;description?:ReactNode;actions?:ReactNode;icon?:LucideIcon;id?:string;headingLevel?:1|2}){
 const Heading=headingLevel===2?'h2':'h1'
 return <header className="bb-module-header"><div className="bb-module-heading"><Heading id={id}>{Icon&&<Icon aria-hidden className="bb-module-heading-icon"/>}<span>{title}</span>{category&&<><span aria-hidden className="bb-module-heading-dot">·</span><small>{category}</small></>}</Heading>{description&&<p className="bb-module-description">{description}</p>}</div>{actions&&<div className="bb-module-actions">{actions}</div>}</header>
}

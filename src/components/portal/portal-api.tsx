import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function PortalApi({ brandName }: { brandName: string }) {
  return <Card>
    <CardHeader><CardTitle className="text-base">Accès API de {brandName}</CardTitle></CardHeader>
    <CardContent className="text-sm text-muted-foreground">
      La gestion des clés, des quotas et de l’usage API depuis cet espace enseigne est indisponible.
    </CardContent>
  </Card>
}

'use client'

/** Initial state while the server session is being restored. */
export function AuthSplash(){
 return <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background" role="status" aria-live="polite">
  <img src="/images/black-baril-mark.svg" width={44} height={44} alt=""/>
  <p className="text-sm text-muted-foreground">Chargement de BLACK BARIL…</p>
 </div>
}

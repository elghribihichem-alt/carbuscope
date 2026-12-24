/** The developer launcher must bind to loopback when opting out. */
export function allowLocalPlatformWrites() {
  return process.env.NODE_ENV === 'development' && process.env.BLACK_BARIL_LOCAL_ROOT_NO_2FA === '1'
}

export function canWritePlatform(mfa: boolean | undefined, url: string) {
  if (mfa) return true
  const { hostname } = new URL(url)
  return allowLocalPlatformWrites() && ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
}

interface PasswordCredentialCtor {
  new (data: { id: string; name?: string; password: string }): Credential
}

/**
 * Pide al navegador que ofrezca guardar la contraseña (Credential Management API, Chromium).
 * En una SPA que cambia la clave con fetch, la detección automática del formulario no siempre
 * se dispara; esto lo hace explícito. Si el navegador no lo soporta, no pasa nada.
 */
export function offerToSavePassword(id: string, password: string): void {
  try {
    const Ctor = (window as unknown as { PasswordCredential?: PasswordCredentialCtor }).PasswordCredential
    if (!Ctor || !navigator.credentials?.store) return
    void navigator.credentials.store(new Ctor({ id, name: id, password })).catch(() => {})
  } catch {
    /* el guardado es opcional */
  }
}

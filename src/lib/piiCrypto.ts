export interface EncryptedPiiBundle {
  dniEnc: string;
  emailEnc: string;
  phoneEnc: string;
  birthDateEnc: string;
  dniMasked: string;
  emailMasked: string;
  phoneMasked: string;
  birthDateMasked: string;
  dniHash: string;
  emailHash: string;
  phoneHash: string;
  algorithm: string;
}

export interface DecryptedPiiItem {
  id: string;
  dni: string;
  email: string;
  phone: string;
  birthDate: string;
}

export function maskDniLocal(dni: string): string {
  const clean = String(dni || '').trim();
  if (clean.length <= 3) return '•••';
  return `${'•'.repeat(Math.max(4, clean.length - 3))}${clean.slice(-3)}`;
}

export function maskPhoneLocal(phone: string): string {
  const clean = String(phone || '').replace(/\s+/g, '');
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function maskEmailLocal(email: string): string {
  const clean = String(email || '').trim().toLowerCase();
  const [user, domain] = clean.split('@');
  if (!domain) return '•••@•••';
  const visible = user.slice(0, 2);
  return `${visible}${'•'.repeat(Math.max(3, user.length - 2))}@${domain}`;
}

export function maskBirthDateLocal(birthDate: string): string {
  const clean = String(birthDate || '').trim();
  if (!clean) return '—';
  const yearMatch = clean.match(/(\d{4})$/);
  return yearMatch ? `••/••/${yearMatch[1]}` : '••/••/••••';
}

export async function encryptPiiBatch(
  items: Array<{ dni: string; email: string; phone: string; birthDate: string }>
): Promise<EncryptedPiiBundle[] | null> {
  if (items.length === 0) return [];
  try {
    const res = await fetch('/api/crypto/encrypt-pii', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { items?: EncryptedPiiBundle[] };
    return Array.isArray(data.items) ? data.items : null;
  } catch {
    return null;
  }
}

export async function decryptPiiBatch(
  items: Array<{
    id: string;
    dniEnc?: string;
    emailEnc?: string;
    phoneEnc?: string;
    birthDateEnc?: string;
  }>,
  actorRole: 'PLATFORM_OWNER' | 'ADMIN_MAESTRO' | 'ADMIN_RRHH'
): Promise<DecryptedPiiItem[]> {
  const res = await fetch('/api/crypto/decrypt-pii', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, actorRole }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: 'No autorizado.' }));
    throw new Error(errBody.error || 'No se pudo descifrar la información.');
  }
  const data = (await res.json()) as { items?: DecryptedPiiItem[] };
  return Array.isArray(data.items) ? data.items : [];
}

export async function lookupIdentifierHash(identifier: string): Promise<string | null> {
  try {
    const res = await fetch('/api/crypto/lookup-hash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { hash?: string };
    return data.hash || null;
  } catch {
    return null;
  }
}

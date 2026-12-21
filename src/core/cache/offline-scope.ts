const OFFLINE_PREFIX = 'beruang:offline:';

export function offlineSessionKey(userId: string, workspaceId: string | null, kind: string): string {
  return `${OFFLINE_PREFIX}${userId}:${workspaceId ?? '_account'}:${kind}`;
}

export function clearOfflineWorkspace(userId: string, workspaceId: string): void {
  if (typeof window === 'undefined') return;
  const prefix = `${OFFLINE_PREFIX}${userId}:${workspaceId}:`;
  const keys: string[] = [];
  for (let index = 0; index < window.sessionStorage.length; index += 1) {
    const key = window.sessionStorage.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  keys.forEach((key) => window.sessionStorage.removeItem(key));
}

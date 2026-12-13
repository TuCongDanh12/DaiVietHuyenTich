export function getServerUrl(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SERVER_URL;
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/+$/, '');
  // In dev/Vite proxy, empty string connects to same origin and proxies /socket.io & /api to 3001
  return '';
}

export function getSavedGuestName(): string {
  return (
    localStorage.getItem('dvht_display_name') ||
    sessionStorage.getItem('dvht_display_name') ||
    'Kỳ Thủ Đại Việt'
  );
}

export function saveGuestName(name: string): string {
  const clean = name.trim().slice(0, 24) || 'Kỳ Thủ Đại Việt';
  localStorage.setItem('dvht_display_name', clean);
  sessionStorage.setItem('dvht_display_name', clean);
  return clean;
}

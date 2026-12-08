// Форматы для блоков рассылок (s323/s326): дата-время по Праге и кроны.
export const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('cs-CZ', {
        timeZone: 'Europe/Prague',
        weekday: 'short',
        day: 'numeric',
        month: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso))
    : '—'

export const czk = (n: number) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`

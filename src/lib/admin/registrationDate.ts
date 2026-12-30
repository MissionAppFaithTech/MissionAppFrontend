const TIME_ZONE = 'America/Sao_Paulo';
const day = new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE });
const hour = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** "29/12/2026 às 22:30", in the time of Brasília wherever the administrator is. */
export function registrationDate(value: string): string {
  const date = new Date(value);
  return `${day.format(date)} às ${hour.format(date)}`;
}

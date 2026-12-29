// Fecha local 'YYYY-MM-DD' (no toISOString: de noche en Paraguay ya sería mañana en UTC)
export const localToday = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

import { parseAgendaQuery, type AgendaQuery } from "./agenda/agenda-range";

export type CalendarSearchParams = Record<string, string | string[] | undefined>;

function one(params: CalendarSearchParams, key: string): string | undefined {
  return typeof params[key] === "string" ? params[key] : undefined;
}

function validDay(value: string | undefined): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? undefined : value;
}

/** Student pages keep booking parameters separate from this calendar's own view and date. */
export function parsePersonalCalendarQuery(
  params: CalendarSearchParams,
  todayKey: string,
  viewKey = "vue",
  dateKey = "date",
): AgendaQuery {
  return parseAgendaQuery({ vue: one(params, viewKey), date: validDay(one(params, dateKey)) }, todayKey);
}

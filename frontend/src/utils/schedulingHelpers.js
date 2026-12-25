const MAX_SCHEDULE_DAYS_AHEAD = 14;
const MIN_SCHEDULE_LEAD_MINUTES = 30;
function toLocalDateInputValue(dateObj) {
  const d = new Date(dateObj);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function parseLocalDateInput(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, month, day, 0, 0, 0, 0);
  if (dt.getFullYear() !== year || dt.getMonth() !== month || dt.getDate() !== day) {
    return null;
  }
  return dt;
}
function formatTime12h(hours24, mins) {
  const period = hours24 >= 12 ? "PM" : "AM";
  const h12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${h12}:${String(mins).padStart(2, "0")} ${period}`;
}
function toTimeInputValue(hours24, mins) {
  return `${String(hours24).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}
function formatScheduleDateHeading(dateStr, nowMs = Date.now()) {
  const todayStr = toLocalDateInputValue(nowMs);
  const tomorrowMs = new Date(nowMs);
  tomorrowMs.setDate(tomorrowMs.getDate() + 1);
  const tomorrowStr = toLocalDateInputValue(tomorrowMs);
  if (dateStr === todayStr) return "Today";
  if (dateStr === tomorrowStr) return "Tomorrow";
  const dt = parseLocalDateInput(dateStr);
  if (!dt) return dateStr;
  return dt.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short"
  });
}
function getSchedulableDateBounds(nowMs = Date.now()) {
  const todayBase = new Date(nowMs);
  todayBase.setHours(0, 0, 0, 0);
  const maxDate = new Date(todayBase);
  maxDate.setDate(maxDate.getDate() + MAX_SCHEDULE_DAYS_AHEAD);
  const quickDates = [];
  for (let offset = 0; offset <= 4; offset += 1) {
    const dt = new Date(todayBase);
    dt.setDate(dt.getDate() + offset);
    const dateStr = toLocalDateInputValue(dt);
    quickDates.push({
      dateStr,
      label: offset === 0
        ? "Today"
        : offset === 1
          ? "Tomorrow"
          : dt.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
    });
  }
  return {
    todayStr: toLocalDateInputValue(todayBase),
    tomorrowStr: quickDates[1].dateStr,
    minDateStr: toLocalDateInputValue(todayBase),
    maxDateStr: toLocalDateInputValue(maxDate),
    quickDates
  };
}
function buildSlotsForDate(dateStr, nowMs = Date.now()) {
  const baseDate = parseLocalDateInput(dateStr);
  if (!baseDate) return [];
  const todayStr = toLocalDateInputValue(nowMs);
  const isToday = dateStr === todayStr;
  const minTodayMs = nowMs + MIN_SCHEDULE_LEAD_MINUTES * 60 * 1e3;
  const dayText = formatScheduleDateHeading(dateStr, nowMs);
  const slots = [];
  for (let hour = 8; hour <= 22; hour += 1) {
    for (const minute of [0, 30]) {
      if (hour === 22 && minute > 30) continue;
      const start = new Date(baseDate);
      start.setHours(hour, minute, 0, 0);
      if (isToday && start.getTime() < minTodayMs) continue;
      const end = new Date(start.getTime() + 30 * 60 * 1e3);
      const timeValue = toTimeInputValue(hour, minute);
      const startText = formatTime12h(start.getHours(), start.getMinutes());
      const endText = formatTime12h(end.getHours(), end.getMinutes());
      slots.push({
        id: `${dateStr}_${timeValue}`,
        dateStr,
        timeValue,
        iso: start.toISOString(),
        shortLabel: `${dayText}, ${startText}`.slice(0, 80),
        windowText: `${startText} - ${endText}`,
        fullLabel: `${dayText}, ${startText} - ${endText}`.slice(0, 80)
      });
    }
  }
  return slots;
}
function resolveScheduledDelivery({ dateStr, timeValue, nowMs = Date.now() }) {
  const baseDate = parseLocalDateInput(dateStr);
  if (!baseDate) {
    return {
      iso: "",
      shortLabel: "",
      fullLabel: "",
      error: "Please select a valid future delivery date."
    };
  }
  const todayBase = new Date(nowMs);
  todayBase.setHours(0, 0, 0, 0);
  const maxDate = new Date(todayBase);
  maxDate.setDate(maxDate.getDate() + MAX_SCHEDULE_DAYS_AHEAD);
  maxDate.setHours(23, 59, 59, 999);
  if (baseDate.getTime() < todayBase.getTime()) {
    return {
      iso: "",
      shortLabel: "",
      fullLabel: "",
      error: "Scheduled delivery date cannot be in the past."
    };
  }
  if (baseDate.getTime() > maxDate.getTime()) {
    return {
      iso: "",
      shortLabel: "",
      fullLabel: "",
      error: `Orders can be scheduled up to ${MAX_SCHEDULE_DAYS_AHEAD} days in advance.`
    };
  }
  const match = /^(\d{2}):(\d{2})$/.exec(String(timeValue || "").trim());
  if (!match) {
    return {
      iso: "",
      shortLabel: "",
      fullLabel: "",
      error: "Please choose a valid delivery start time."
    };
  }
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) {
    return {
      iso: "",
      shortLabel: "",
      fullLabel: "",
      error: "Please choose a valid delivery start time."
    };
  }
  const target = new Date(baseDate);
  target.setHours(hours, mins, 0, 0);
  const minAllowedMs = nowMs + MIN_SCHEDULE_LEAD_MINUTES * 60 * 1e3;
  if (target.getTime() < minAllowedMs) {
    return {
      iso: "",
      shortLabel: "",
      fullLabel: "",
      error: `Scheduled delivery time must be at least ${MIN_SCHEDULE_LEAD_MINUTES} minutes from now.`
    };
  }
  const end = new Date(target.getTime() + 30 * 60 * 1e3);
  const dayText = formatScheduleDateHeading(dateStr, nowMs);
  const startText = formatTime12h(target.getHours(), target.getMinutes());
  const endText = formatTime12h(end.getHours(), end.getMinutes());
  return {
    iso: target.toISOString(),
    shortLabel: `${dayText}, ${startText}`.slice(0, 80),
    fullLabel: `${dayText}, ${startText} - ${endText}`.slice(0, 80),
    error: null
  };
}
export {
  MAX_SCHEDULE_DAYS_AHEAD,
  MIN_SCHEDULE_LEAD_MINUTES,
  buildSlotsForDate,
  formatScheduleDateHeading,
  formatTime12h,
  getSchedulableDateBounds,
  parseLocalDateInput,
  resolveScheduledDelivery,
  toLocalDateInputValue,
  toTimeInputValue
};

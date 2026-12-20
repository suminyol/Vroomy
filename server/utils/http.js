// Small helpers so every error goes out with a real HTTP status code
// (the JSON body keeps the { success, message } shape the client already reads).
export const fail = (res, status, message) => res.status(status).json({ success: false, message });

// Turns a "YYYY-MM-DD" (or any date string) into a Date, or null if it is not a valid date.
export const parseDate = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Start of today in UTC, matching how <input type="date"> values are parsed.
export const startOfTodayUTC = () => {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return today;
};

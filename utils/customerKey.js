// One stable identity per person, so unpaid amounts add up across visits.
const digits = phone => String(phone || "").replace(/\D/g, "").slice(-10);

export const hasPhone = phone => digits(phone).length === 10;

export const customerKeyFor = (name, phone) =>
  hasPhone(phone)
    ? `p:${digits(phone)}`
    : `n:${String(name || "").trim().toLowerCase().replace(/\s+/g, " ")}`;

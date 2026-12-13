import type { MovementType, OrderStatus, UserRole } from "../types/api";

export function formatCurrency(amount: string | number): string {
  const numeric = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (Number.isNaN(numeric)) return "$0.00";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function getOrderStatusBadge(status: OrderStatus): string {
  switch (status) {
    case "pending":
      return "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20";
    case "confirmed":
      return "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20";
    case "shipped":
      return "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20";
    case "delivered":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20";
    case "cancelled":
      return "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20";
  }
}

export function getMovementBadge(type: MovementType): string {
  switch (type) {
    case "restock":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20";
    case "return":
      return "bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-600/20";
    case "cancellation":
      return "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20";
    case "sale":
      return "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20";
    case "adjustment":
      return "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20";
  }
}

export function getRoleBadge(role: UserRole): string {
  switch (role) {
    case "admin":
      return "bg-purple-50 text-purple-700 ring-1 ring-inset ring-purple-600/20";
    case "staff":
      return "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20";
    case "customer":
      return "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-600/20";
  }
}

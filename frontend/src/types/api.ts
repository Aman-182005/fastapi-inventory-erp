export type UserRole = "admin" | "staff" | "customer";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  unit_price: string;
  stock_quantity: number;
  reorder_level: number;
  is_active: boolean;
  category_id: number | null;
  is_low_stock: boolean;
  created_at: string;
  updated_at: string;
}

export type MovementType = "restock" | "sale" | "cancellation" | "adjustment" | "return";

export interface StockMovement {
  id: number;
  product_id: number;
  movement_type: MovementType;
  quantity_change: number;
  stock_before: number;
  stock_after: number;
  reference_id: string | null;
  notes: string | null;
  created_by_id: number | null;
  created_at: string;
}

export type OrderStatus = "pending" | "confirmed" | "shipped" | "delivered" | "cancelled";

export interface OrderItem {
  id: number;
  product_id: number;
  quantity: number;
  unit_price: string;
  subtotal: string;
}

export interface Order {
  id: number;
  order_number: string;
  customer_id: number;
  status: OrderStatus;
  total_amount: string;
  shipping_address: string | null;
  notes: string | null;
  items: OrderItem[];
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

import { apiClient } from "./client";
import type {
  Category,
  MovementType,
  Order,
  OrderStatus,
  PaginatedResponse,
  Product,
  StockMovement,
  TokenResponse,
  User,
  UserRole,
} from "../types/api";

const V1 = "/api/v1";

export async function fetchAllPages<T>(
  fetchPage: (limit: number, offset: number) => Promise<PaginatedResponse<T>>,
  pageSize = 100
): Promise<T[]> {
  const first = await fetchPage(pageSize, 0);
  const all = [...first.items];
  let offset = pageSize;
  while (offset < first.total) {
    const next = await fetchPage(pageSize, offset);
    all.push(...next.items);
    if (next.items.length === 0) break;
    offset += pageSize;
  }
  return all;
}

export const healthApi = {
  check: async (): Promise<{ status: string; database: string }> => {
    const { data } = await apiClient.get("/health");
    return data;
  },
};

export const authApi = {
  login: async (email: string, password: string): Promise<TokenResponse> => {
    const { data } = await apiClient.post<TokenResponse>(`${V1}/auth/login`, { email, password });
    return data;
  },
  register: async (payload: {
    email: string;
    full_name: string;
    password: string;
  }): Promise<User> => {
    const { data } = await apiClient.post<User>(`${V1}/auth/register`, payload);
    return data;
  },
  me: async (): Promise<User> => {
    const { data } = await apiClient.get<User>(`${V1}/auth/me`);
    return data;
  },
  listUsers: async (limit = 20, offset = 0): Promise<PaginatedResponse<User>> => {
    const { data } = await apiClient.get<PaginatedResponse<User>>(`${V1}/auth/users`, {
      params: { limit, offset },
    });
    return data;
  },
  getUser: async (userId: number): Promise<User> => {
    const { data } = await apiClient.get<User>(`${V1}/auth/users/${userId}`);
    return data;
  },
  updateUser: async (
    userId: number,
    payload: { role?: UserRole; is_active?: boolean }
  ): Promise<User> => {
    const { data } = await apiClient.patch<User>(`${V1}/auth/users/${userId}`, payload);
    return data;
  },
};

export const categoriesApi = {
  list: async (limit = 50, offset = 0): Promise<PaginatedResponse<Category>> => {
    const { data } = await apiClient.get<PaginatedResponse<Category>>(`${V1}/categories`, {
      params: { limit, offset },
    });
    return data;
  },
  get: async (id: number): Promise<Category> => {
    const { data } = await apiClient.get<Category>(`${V1}/categories/${id}`);
    return data;
  },
  create: async (payload: { name: string; description?: string | null }): Promise<Category> => {
    const { data } = await apiClient.post<Category>(`${V1}/categories`, payload);
    return data;
  },
  update: async (
    id: number,
    payload: { name?: string; description?: string | null }
  ): Promise<Category> => {
    const { data } = await apiClient.patch<Category>(`${V1}/categories/${id}`, payload);
    return data;
  },
  remove: async (id: number): Promise<void> => {
    await apiClient.delete(`${V1}/categories/${id}`);
  },
};

export interface ProductFilters {
  search?: string;
  category_id?: number | null;
  is_active?: boolean | null;
  low_stock_only?: boolean;
  limit?: number;
  offset?: number;
}

export const productsApi = {
  list: async (filters: ProductFilters = {}): Promise<PaginatedResponse<Product>> => {
    const params: Record<string, unknown> = {
      limit: filters.limit ?? 20,
      offset: filters.offset ?? 0,
    };
    if (filters.search) params.search = filters.search;
    if (filters.category_id !== undefined && filters.category_id !== null) {
      params.category_id = filters.category_id;
    }
    if (filters.is_active !== undefined && filters.is_active !== null) {
      params.is_active = filters.is_active;
    }
    if (filters.low_stock_only) params.low_stock_only = true;

    const { data } = await apiClient.get<PaginatedResponse<Product>>(`${V1}/products`, { params });
    return data;
  },
  get: async (id: number): Promise<Product> => {
    const { data } = await apiClient.get<Product>(`${V1}/products/${id}`);
    return data;
  },
  create: async (payload: {
    sku: string;
    name: string;
    description?: string | null;
    unit_price: string | number;
    stock_quantity: number;
    reorder_level: number;
    is_active: boolean;
    category_id?: number | null;
  }): Promise<Product> => {
    const { data } = await apiClient.post<Product>(`${V1}/products`, payload);
    return data;
  },
  update: async (
    id: number,
    payload: {
      sku?: string;
      name?: string;
      description?: string | null;
      unit_price?: string | number;
      reorder_level?: number;
      is_active?: boolean;
      category_id?: number | null;
    }
  ): Promise<Product> => {
    const { data } = await apiClient.patch<Product>(`${V1}/products/${id}`, payload);
    return data;
  },
  remove: async (id: number): Promise<void> => {
    await apiClient.delete(`${V1}/products/${id}`);
  },
};

export const inventoryApi = {
  listMovements: async (params: {
    product_id?: number | null;
    movement_type?: MovementType | null;
    limit?: number;
    offset?: number;
  } = {}): Promise<PaginatedResponse<StockMovement>> => {
    const query: Record<string, unknown> = {
      limit: params.limit ?? 50,
      offset: params.offset ?? 0,
    };
    if (params.product_id) query.product_id = params.product_id;
    if (params.movement_type) query.movement_type = params.movement_type;

    const { data } = await apiClient.get<PaginatedResponse<StockMovement>>(
      `${V1}/inventory/movements`,
      { params: query }
    );
    return data;
  },
  recordMovement: async (payload: {
    product_id: number;
    movement_type: MovementType;
    quantity_change: number;
    reference_id?: string | null;
    notes?: string | null;
  }): Promise<StockMovement> => {
    const { data } = await apiClient.post<StockMovement>(`${V1}/inventory/movements`, payload);
    return data;
  },
};

export const ordersApi = {
  list: async (params: {
    status?: OrderStatus | null;
    limit?: number;
    offset?: number;
  } = {}): Promise<PaginatedResponse<Order>> => {
    const query: Record<string, unknown> = {
      limit: params.limit ?? 20,
      offset: params.offset ?? 0,
    };
    if (params.status) query.status = params.status;

    const { data } = await apiClient.get<PaginatedResponse<Order>>(`${V1}/orders`, { params: query });
    return data;
  },
  get: async (id: number): Promise<Order> => {
    const { data } = await apiClient.get<Order>(`${V1}/orders/${id}`);
    return data;
  },
  create: async (payload: {
    items: { product_id: number; quantity: number }[];
    shipping_address?: string | null;
    notes?: string | null;
  }): Promise<Order> => {
    const { data } = await apiClient.post<Order>(`${V1}/orders`, payload);
    return data;
  },
  updateStatus: async (
    id: number,
    payload: { status: OrderStatus; notes?: string | null }
  ): Promise<Order> => {
    const { data } = await apiClient.patch<Order>(`${V1}/orders/${id}/status`, payload);
    return data;
  },
};

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  DollarSign,
  FolderTree,
  Package,
  RefreshCw,
  ShoppingCart,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getApiErrorMessage } from "../api/client";
import { categoriesApi, fetchAllPages, ordersApi, productsApi } from "../api/services";
import { EmptyState, ErrorAlert, LoadingSpinner } from "../components/StateViews";
import { useAuth } from "../context/AuthContext";
import type { Category, Order, OrderStatus, Product } from "../types/api";
import { formatCurrency, formatDateTime, getOrderStatusBadge } from "../utils/format";

const STATUS_COLORS: Record<OrderStatus, string> = {
  pending: "#f59e0b",
  confirmed: "#0ea5e9",
  shipped: "#6366f1",
  delivered: "#10b981",
  cancelled: "#f43f5e",
};

export function DashboardPage() {
  const { isStaffOrAdmin } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allProducts, allCategories, allOrders] = await Promise.all([
        fetchAllPages((limit, offset) => productsApi.list({ limit, offset })),
        fetchAllPages((limit, offset) => categoriesApi.list(limit, offset)),
        fetchAllPages((limit, offset) => ordersApi.list({ limit, offset })),
      ]);
      setProducts(allProducts);
      setCategories(allCategories);
      setOrders(allOrders);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load dashboard metrics"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const metrics = useMemo(() => {
    const totalInventoryUnits = products.reduce((sum, p) => sum + p.stock_quantity, 0);
    const lowStockProducts = products.filter((p) => p.is_low_stock);
    const activeOrders = orders.filter((o) => o.status !== "cancelled");
    const totalSales = activeOrders.reduce(
      (sum, o) => sum + Number.parseFloat(o.total_amount || "0"),
      0
    );

    const categoryMap = new Map<number, string>();
    categories.forEach((c) => categoryMap.set(c.id, c.name));

    const stockByCategoryMap = new Map<string, number>();
    products.forEach((p) => {
      const catName = p.category_id ? (categoryMap.get(p.category_id) ?? "Other") : "Uncategorized";
      stockByCategoryMap.set(catName, (stockByCategoryMap.get(catName) ?? 0) + p.stock_quantity);
    });

    const stockByCategory = Array.from(stockByCategoryMap.entries()).map(([name, units]) => ({
      name,
      units,
    }));

    const statuses: OrderStatus[] = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
    const ordersByStatus = statuses.map((status) => {
      const matching = orders.filter((o) => o.status === status);
      return {
        status,
        label: status.charAt(0).toUpperCase() + status.slice(1),
        count: matching.length,
        revenue: matching.reduce((s, o) => s + Number.parseFloat(o.total_amount || "0"), 0),
      };
    });

    return {
      totalProducts: products.length,
      totalCategories: categories.length,
      totalInventoryUnits,
      lowStockProducts,
      totalOrders: orders.length,
      totalSales,
      stockByCategory,
      ordersByStatus,
    };
  }, [products, categories, orders]);

  if (loading) return <LoadingSpinner label="Loading live dashboard data..." />;
  if (error) return <ErrorAlert message={error} onRetry={loadDashboard} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-slate-600">
            Real-time overview connected directly to PostgreSQL inventory &amp; order data.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          title="Total Products"
          value={metrics.totalProducts.toLocaleString()}
          subtitle={`${products.filter((p) => p.is_active).length} active in catalog`}
          icon={Package}
          accent="bg-indigo-50 text-indigo-600"
        />
        <KpiCard
          title="Total Categories"
          value={metrics.totalCategories.toLocaleString()}
          subtitle="Catalog classifications"
          icon={FolderTree}
          accent="bg-sky-50 text-sky-600"
        />
        <KpiCard
          title="Total Inventory Quantity"
          value={metrics.totalInventoryUnits.toLocaleString()}
          subtitle="Units currently in stock"
          icon={Boxes}
          accent="bg-emerald-50 text-emerald-600"
        />
        <KpiCard
          title="Low-Stock Products"
          value={metrics.lowStockProducts.length.toLocaleString()}
          subtitle="At or below reorder level"
          icon={AlertTriangle}
          accent={
            metrics.lowStockProducts.length > 0
              ? "bg-amber-50 text-amber-600"
              : "bg-slate-100 text-slate-600"
          }
        />
        <KpiCard
          title={isStaffOrAdmin ? "Total Orders" : "My Orders"}
          value={metrics.totalOrders.toLocaleString()}
          subtitle={`${orders.filter((o) => o.status === "pending").length} pending fulfillment`}
          icon={ShoppingCart}
          accent="bg-violet-50 text-violet-600"
        />
        <KpiCard
          title={isStaffOrAdmin ? "Gross Order Sales" : "My Order Spend"}
          value={formatCurrency(metrics.totalSales)}
          subtitle="Excludes cancelled orders"
          icon={DollarSign}
          accent="bg-teal-50 text-teal-600"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Inventory Units by Category</h2>
          <p className="mt-0.5 text-xs text-slate-500">Live stock distribution across categories</p>
          <div className="mt-4 h-72">
            {metrics.stockByCategory.length === 0 ? (
              <EmptyState
                title="No inventory data"
                description="Add categories and products to visualize inventory distribution."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.stockByCategory} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 12, fill: "#475569" }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      borderColor: "#e2e8f0",
                      fontSize: "13px",
                    }}
                  />
                  <Legend />
                  <Bar dataKey="units" name="Stock Units" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Orders by Status</h2>
          <p className="mt-0.5 text-xs text-slate-500">Order pipeline count across lifecycle stages</p>
          <div className="mt-4 h-72">
            {orders.length === 0 ? (
              <EmptyState
                title="No orders placed yet"
                description="Create an order to see live order pipeline analytics."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.ordersByStatus} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 12, fill: "#475569" }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      borderColor: "#e2e8f0",
                      fontSize: "13px",
                    }}
                  />
                  <Bar dataKey="count" name="Orders" radius={[6, 6, 0, 0]}>
                    {metrics.ordersByStatus.map((entry) => (
                      <Cell key={entry.status} fill={STATUS_COLORS[entry.status]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Low Stock Alert Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Low-Stock Alerts</h2>
              <p className="text-xs text-slate-500">Products at or below reorder threshold</p>
            </div>
            <Link
              to={isStaffOrAdmin ? "/inventory" : "/products"}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Manage <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {metrics.lowStockProducts.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              All products are sufficiently stocked above their reorder thresholds.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Product</th>
                    <th className="px-5 py-3">SKU</th>
                    <th className="px-5 py-3 text-right">Stock</th>
                    <th className="px-5 py-3 text-right">Reorder At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.lowStockProducts.slice(0, 6).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{p.name}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">{p.sku}</td>
                      <td className="px-5 py-3 text-right font-semibold text-amber-700">
                        {p.stock_quantity}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-500">{p.reorder_level}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Orders Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Orders</h2>
              <p className="text-xs text-slate-500">Latest order activity</p>
            </div>
            <Link
              to="/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {orders.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">No orders found yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Order #</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.slice(0, 6).map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900">
                        {o.order_number}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${getOrderStatusBadge(o.status)}`}
                        >
                          {o.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">
                        {formatCurrency(o.total_amount)}
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-slate-500">
                        {formatDateTime(o.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
        </div>
        <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${accent}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

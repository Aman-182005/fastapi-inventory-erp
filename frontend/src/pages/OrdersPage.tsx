import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, Plus, Trash2, XCircle } from "lucide-react";
import { getApiErrorMessage } from "../api/client";
import { fetchAllPages, ordersApi, productsApi } from "../api/services";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { EmptyState, ErrorAlert, LoadingSpinner } from "../components/StateViews";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { Order, OrderStatus, Product } from "../types/api";
import { formatCurrency, formatDateTime, getOrderStatusBadge } from "../utils/format";

const PAGE_SIZE = 15;

interface DraftLine {
  product_id: number;
  quantity: number;
}

const NEXT_STAFF_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function OrdersPage() {
  const { isStaffOrAdmin } = useAuth();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create order modal
  const [createOpen, setCreateOpen] = useState(false);
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [shippingAddress, setShippingAddress] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Details modal
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Cancel confirm dialog
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);

  const productMap = useMemo(() => {
    const map = new Map<number, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.is_active),
    [products]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [orderPage, allProducts] = await Promise.all([
        ordersApi.list({
          status: statusFilter ? (statusFilter as OrderStatus) : null,
          limit: PAGE_SIZE,
          offset,
        }),
        fetchAllPages((limit, off) => productsApi.list({ limit, offset: off })),
      ]);
      setOrders(orderPage.items);
      setTotal(orderPage.total);
      setProducts(allProducts);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load orders"));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, offset]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateModal = () => {
    const firstActive = activeProducts[0];
    setDraftLines(firstActive ? [{ product_id: firstActive.id, quantity: 1 }] : []);
    setShippingAddress("");
    setOrderNotes("");
    setCreateError(null);
    setCreateOpen(true);
  };

  const addLine = () => {
    if (activeProducts.length === 0) return;
    setDraftLines((prev) => [...prev, { product_id: activeProducts[0].id, quantity: 1 }]);
  };

  const updateLine = (index: number, patch: Partial<DraftLine>) => {
    setDraftLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, ...patch } : line))
    );
  };

  const removeLine = (index: number) => {
    setDraftLines((prev) => prev.filter((_, i) => i !== index));
  };

  const estimatedTotal = useMemo(() => {
    return draftLines.reduce((sum, line) => {
      const prod = productMap.get(line.product_id);
      if (!prod) return sum;
      return sum + Number.parseFloat(prod.unit_price) * Math.max(0, line.quantity);
    }, 0);
  }, [draftLines, productMap]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (draftLines.length === 0) {
      setCreateError("Please add at least one product line item.");
      return;
    }
    if (draftLines.some((l) => l.quantity <= 0 || Number.isNaN(l.quantity))) {
      setCreateError("All item quantities must be greater than 0.");
      return;
    }

    setCreating(true);
    try {
      const created = await ordersApi.create({
        items: draftLines,
        shipping_address: shippingAddress.trim() || null,
        notes: orderNotes.trim() || null,
      });
      showToast(`Order ${created.order_number} placed successfully`, "success");
      setCreateOpen(false);
      setOffset(0);
      await loadData();
    } catch (err) {
      setCreateError(getApiErrorMessage(err, "Failed to place order"));
    } finally {
      setCreating(false);
    }
  };

  const handleTransitionStatus = async (order: Order, nextStatus: OrderStatus) => {
    setUpdatingStatus(true);
    try {
      const updated = await ordersApi.updateStatus(order.id, { status: nextStatus });
      showToast(`Order ${updated.order_number} updated to ${updated.status}`, "success");
      setSelectedOrder(updated);
      setCancellingOrder(null);
      await loadData();
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to update order status"), "error");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const canCancelOrder = (order: Order): boolean => {
    if (isStaffOrAdmin) {
      return order.status === "pending" || order.status === "confirmed";
    }
    return order.status === "pending";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <label className="text-sm font-medium text-slate-700">Status:</label>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setOffset(0);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <button
          type="button"
          disabled={activeProducts.length === 0}
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          New Order
        </button>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading orders..." />
      ) : error ? (
        <ErrorAlert message={error} onRetry={loadData} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders found"
          description={
            activeProducts.length === 0
              ? "Add active products first before placing an order."
              : "Place a new order to deduct stock and track fulfillment."
          }
          action={
            activeProducts.length > 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Place Order
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Order #</th>
                  <th className="px-5 py-3.5">Customer ID</th>
                  <th className="px-5 py-3.5">Items</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Total</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                      {order.order_number}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">#{order.customer_id}</td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {order.items.reduce((s, item) => s + item.quantity, 0)} units ({order.items.length}{" "}
                      {order.items.length === 1 ? "line" : "lines"})
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${getOrderStatusBadge(order.status)}`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                      {formatCurrency(order.total_amount)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                      {formatDateTime(order.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        {canCancelOrder(order) && (
                          <button
                            type="button"
                            onClick={() => setCancellingOrder(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={total} limit={PAGE_SIZE} offset={offset} onPageChange={setOffset} />
        </div>
      )}

      {/* Create Order Modal */}
      <Modal
        open={createOpen}
        title="Create New Order"
        subtitle="Stock is locked and deducted atomically when the order is placed."
        onClose={() => setCreateOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        {createError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
            {createError}
          </div>
        )}
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-800">Order Items *</label>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>

            {draftLines.map((line, index) => {
              const selectedProd = productMap.get(line.product_id);
              const lineSubtotal = selectedProd
                ? Number.parseFloat(selectedProd.unit_price) * Math.max(0, line.quantity)
                : 0;
              return (
                <div
                  key={index}
                  className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                >
                  <div className="col-span-12 sm:col-span-6">
                    <select
                      value={line.product_id}
                      onChange={(e) => updateLine(index, { product_id: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                    >
                      {activeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} ({formatCurrency(p.unit_price)}, Stock: {p.stock_quantity})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(index, { quantity: Number.parseInt(e.target.value, 10) || 1 })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="col-span-5 text-right text-sm font-semibold text-slate-900 sm:col-span-3">
                    {formatCurrency(lineSubtotal)}
                  </div>
                  <div className="col-span-2 text-right sm:col-span-1">
                    <button
                      type="button"
                      disabled={draftLines.length === 1}
                      onClick={() => removeLine(index)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Shipping Address</label>
            <input
              type="text"
              maxLength={500}
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="123 Warehouse Way, Suite 100"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Order Notes</label>
            <textarea
              rows={2}
              maxLength={1000}
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Delivery instructions..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-100 px-4 py-3">
            <span className="text-sm font-medium text-slate-700">Estimated Total</span>
            <span className="text-lg font-bold text-slate-900">
              {formatCurrency(estimatedTotal)}
            </span>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {creating ? "Placing Order..." : "Place Order"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Details Modal */}
      <Modal
        open={Boolean(selectedOrder)}
        title={selectedOrder ? `Order ${selectedOrder.order_number}` : "Order Details"}
        subtitle={selectedOrder ? `Placed ${formatDateTime(selectedOrder.created_at)}` : undefined}
        onClose={() => setSelectedOrder(null)}
        maxWidthClass="max-w-2xl"
      >
        {selectedOrder && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <span
                  className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${getOrderStatusBadge(selectedOrder.status)}`}
                >
                  {selectedOrder.status}
                </span>
              </div>
              <div>
                <p className="text-xs text-slate-500">Customer ID</p>
                <p className="mt-1 font-semibold text-slate-900">#{selectedOrder.customer_id}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Order Total</p>
                <p className="mt-1 font-bold text-slate-900">
                  {formatCurrency(selectedOrder.total_amount)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <p className="text-xs text-slate-500">Shipping Address</p>
                <p className="mt-0.5 text-slate-800">
                  {selectedOrder.shipping_address || "Not specified"}
                </p>
              </div>
              {selectedOrder.notes && (
                <div className="col-span-2 sm:col-span-3">
                  <p className="text-xs text-slate-500">Notes</p>
                  <p className="mt-0.5 text-slate-800">{selectedOrder.notes}</p>
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Unit Price</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedOrder.items.map((item) => {
                    const prod = productMap.get(item.product_id);
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {prod ? prod.name : `Product #${item.product_id}`}
                          </p>
                          {prod && (
                            <p className="font-mono text-xs text-slate-500">{prod.sku}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {formatCurrency(item.unit_price)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          {formatCurrency(item.subtotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Status Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap gap-2">
                {isStaffOrAdmin &&
                  NEXT_STAFF_TRANSITIONS[selectedOrder.status].map((nextStatus) =>
                    nextStatus === "cancelled" ? (
                      <button
                        key={nextStatus}
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => setCancellingOrder(selectedOrder)}
                        className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        Cancel Order
                      </button>
                    ) : (
                      <button
                        key={nextStatus}
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => void handleTransitionStatus(selectedOrder, nextStatus)}
                        className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold capitalize text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        Mark as {nextStatus}
                      </button>
                    )
                  )}
                {!isStaffOrAdmin && canCancelOrder(selectedOrder) && (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => setCancellingOrder(selectedOrder)}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    Cancel Order
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cancel Order Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(cancellingOrder)}
        title="Cancel Order"
        message={`Cancel order ${cancellingOrder?.order_number}? All reserved inventory quantities for this order will be automatically restored to stock.`}
        confirmLabel="Yes, Cancel Order"
        loading={updatingStatus}
        onConfirm={() =>
          cancellingOrder && void handleTransitionStatus(cancellingOrder, "cancelled")
        }
        onCancel={() => setCancellingOrder(null)}
      />
    </div>
  );
}

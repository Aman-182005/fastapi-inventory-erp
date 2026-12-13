import { useCallback, useEffect, useState } from "react";
import { Eye, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { getApiErrorMessage } from "../api/client";
import { authApi } from "../api/services";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { EmptyState, ErrorAlert, LoadingSpinner } from "../components/StateViews";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { User, UserRole } from "../types/api";
import { formatDateTime, getRoleBadge } from "../utils/format";

const PAGE_SIZE = 20;

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailUser, setDetailUser] = useState<User | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<User | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await authApi.listUsers(PAGE_SIZE, offset);
      setUsers(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load users"));
    } finally {
      setLoading(false);
    }
  }, [offset]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleViewDetails = async (userId: number) => {
    setDetailLoading(true);
    try {
      const fresh = await authApi.getUser(userId);
      setDetailUser(fresh);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to fetch user details"), "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleRoleChange = async (target: User, newRole: UserRole) => {
    if (target.role === newRole) return;
    setUpdatingId(target.id);
    try {
      const updated = await authApi.updateUser(target.id, { role: newRole });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (detailUser?.id === updated.id) setDetailUser(updated);
      showToast(`Updated ${updated.email} role to ${updated.role}`, "success");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to update role"), "error");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    setUpdatingId(toggleTarget.id);
    try {
      const updated = await authApi.updateUser(toggleTarget.id, {
        is_active: !toggleTarget.is_active,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (detailUser?.id === updated.id) setDetailUser(updated);
      showToast(
        `${updated.email} has been ${updated.is_active ? "activated" : "deactivated"}`,
        "success"
      );
      setToggleTarget(null);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to update user status"), "error");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">
          Administrator console for managing user roles and account access.
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3 py-1 text-xs font-semibold text-purple-700 ring-1 ring-inset ring-purple-600/20">
          <ShieldCheck className="h-3.5 w-3.5" />
          Admin Access Only
        </span>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading users..." />
      ) : error ? (
        <ErrorAlert message={error} onRetry={loadUsers} />
      ) : users.length === 0 ? (
        <EmptyState title="No users found" description="Registered users will appear here." />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">ID</th>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Role</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Joined</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  const busy = updatingId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-500">#{u.id}</td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {u.full_name}
                          {isSelf && (
                            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                              You
                            </span>
                          )}
                        </p>
                        <p className="max-w-xs truncate text-xs text-slate-500" title={u.email}>
                          {u.email}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <select
                          aria-label={`Role for ${u.email}`}
                          disabled={isSelf || busy}
                          value={u.role}
                          onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold capitalize text-slate-800 outline-none focus:border-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-100"
                        >
                          <option value="customer">Customer</option>
                          <option value="staff">Staff</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                              : "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20"
                          }`}
                        >
                          {u.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                        {formatDateTime(u.created_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={detailLoading}
                            onClick={() => void handleViewDetails(u.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Details
                          </button>
                          <button
                            type="button"
                            disabled={isSelf || busy}
                            onClick={() => setToggleTarget(u)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                              u.is_active
                                ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                          >
                            {u.is_active ? (
                              <>
                                <UserX className="h-3.5 w-3.5" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                Activate
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination total={total} limit={PAGE_SIZE} offset={offset} onPageChange={setOffset} />
        </div>
      )}

      {/* User Details Modal */}
      <Modal
        open={Boolean(detailUser)}
        title="User Account Details"
        onClose={() => setDetailUser(null)}
      >
        {detailUser && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4">
              <div>
                <p className="text-xs text-slate-500">User ID</p>
                <p className="mt-0.5 font-mono font-semibold text-slate-900">#{detailUser.id}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Role</p>
                <span
                  className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${getRoleBadge(detailUser.role)}`}
                >
                  {detailUser.role}
                </span>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-slate-500">Full Name</p>
                <p className="mt-0.5 font-semibold text-slate-900">{detailUser.full_name}</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-slate-500">Email Address</p>
                <p className="mt-0.5 break-all text-slate-800">{detailUser.email}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {detailUser.is_active ? "Active" : "Inactive"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Created At</p>
                <p className="mt-0.5 text-xs text-slate-700">
                  {formatDateTime(detailUser.created_at)}
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDetailUser(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.is_active ? "Deactivate User" : "Activate User"}
        message={
          toggleTarget?.is_active
            ? `Deactivate "${toggleTarget.email}"? They will immediately lose API access and cannot log in until reactivated.`
            : `Reactivate "${toggleTarget?.email}" and restore their account access?`
        }
        confirmLabel={toggleTarget?.is_active ? "Deactivate" : "Activate"}
        variant={toggleTarget?.is_active ? "danger" : "warning"}
        loading={updatingId !== null}
        onConfirm={() => void handleToggleActive()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}

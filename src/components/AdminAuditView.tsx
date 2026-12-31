import React, { useEffect, useState } from 'react';
import { Database, RefreshCw, Shield, Users } from 'lucide-react';
import { AuditEvent, UserProfile, UserRole } from '../types/lab';
import {
  listAllUsers,
  listAuditEvents,
  seedInitialLabData,
  updateUserRole,
} from '../lib/firestoreService';

interface AdminAuditViewProps {
  user: UserProfile;
  isAdmin: boolean;
  canViewAudit: boolean;
  onCatalogSeeded: () => Promise<void>;
}

const ROLES: UserRole[] = [
  'Requester',
  'Lab Receiver',
  'Lab Technician',
  'Lab Reviewer',
  'Lab Admin',
];

export const AdminAuditView: React.FC<AdminAuditViewProps> = ({
  user,
  isAdmin,
  canViewAudit,
  onCatalogSeeded,
}) => {
  const [subTab, setSubTab] = useState<'audit' | 'users' | 'matrix'>('audit');
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      if (canViewAudit) {
        const ev = await listAuditEvents(80);
        setEvents(ev);
      }
      if (isAdmin) {
        const u = await listAllUsers();
        setUsers(u);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to load admin records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewAudit, isAdmin]);

  const handleRoleUpdate = async (target: UserProfile, nextRole: UserRole) => {
    try {
      await updateUserRole(
        target.uid,
        nextRole,
        target.department,
        target.site,
        target.active,
        user
      );
      setMessage(`Updated ${target.displayName} role to ${nextRole}.`);
      await loadData();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setMessage(null);
    try {
      await seedInitialLabData(user);
      await onCatalogSeeded();
      await loadData();
      setMessage(
        "Sample catalog synchronized: 18 garment test templates, G1/G2/G3 packages, and 3 requisitions including Levi's KPLAB1-2611451892."
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Seeding failed.');
    } finally {
      setSeeding(false);
    }
  };

  const formatTimestamp = (ts: unknown): string => {
    if (!ts) return '—';
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      return (ts as { toDate: () => Date }).toDate().toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return String(ts);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold font-display text-slate-900">
            Administration, RBAC &amp; Audit Trail
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Append-only laboratory activity log, user role governance, and master catalog initialization.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isAdmin && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F3557] bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Loading Catalog...' : 'Seed / Reset Sample Lab Catalog'}
            </button>
          )}
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {message && (
        <div className="bg-sky-50 border border-sky-200 text-sky-900 px-4 py-2.5 rounded-md text-xs">
          {message}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('audit')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
            subTab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Append-Only Audit Log ({events.length})
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subTab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            User Roles ({users.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('matrix')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
            subTab === 'matrix' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          RBAC Permission Matrix
        </button>
      </div>

      {/* TAB 1: AUDIT TRAIL */}
      {subTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          {!canViewAudit ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Audit trail access is restricted to Lab Reviewers and Lab Admins.
            </div>
          ) : loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading audit events...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Actor &amp; Role</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Entity</th>
                    <th className="py-2.5 px-4">Summary &amp; Transition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {events.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/60 align-top">
                      <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {formatTimestamp(ev.createdAt)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{ev.actorName}</div>
                        <div className="text-[11px] text-slate-500">{ev.actorRole}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#0F3557] whitespace-nowrap">
                        {ev.action}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-800">
                          {ev.entityLabel || ev.entityId}
                        </div>
                        <div className="text-[11px] text-slate-400">{ev.entityType}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 max-w-md">
                        <div>{ev.summary}</div>
                        {(ev.beforeState || ev.afterState) && (
                          <div className="mt-1 font-mono text-[11px] text-slate-500">
                            {ev.beforeState ? `${ev.beforeState} → ` : ''}
                            {ev.afterState}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {events.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: USER ROLE ASSIGNMENTS */}
      {subTab === 'users' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Users className="w-4 h-4 text-[#0F3557]" />
            Registered Application Users
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/50">
                  <th className="py-2.5 px-4">Name</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Site</th>
                  <th className="py-2.5 px-4">Assigned Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{u.displayName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{u.email}</td>
                    <td className="py-2.5 px-4 text-slate-700">{u.department}</td>
                    <td className="py-2.5 px-4 text-slate-700">{u.site}</td>
                    <td className="py-2.5 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleUpdate(u, e.target.value as UserRole)}
                        className="px-2.5 py-1 border border-slate-300 rounded bg-white text-xs font-medium"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: RBAC MATRIX */}
      {subTab === 'matrix' && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Shield className="w-4 h-4 text-[#0F3557]" />
            Roles &amp; Access Control Matrix (Enforced by Firestore Security Rules)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/50">
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Create Request</th>
                  <th className="py-2.5 px-4">Acknowledge Sample</th>
                  <th className="py-2.5 px-4">Enter Results</th>
                  <th className="py-2.5 px-4">Approve / Issue Report</th>
                  <th className="py-2.5 px-4">Configure Masters</th>
                  <th className="py-2.5 px-4">Reports &amp; Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700">
                <tr>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">Requester</td>
                  <td className="py-2.5 px-4">Yes (Own scope)</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4">Own requests &amp; PDF</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">Lab Receiver</td>
                  <td className="py-2.5 px-4">View</td>
                  <td className="py-2.5 px-4 font-medium text-emerald-700">Yes</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4">Operational reports</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">Lab Technician</td>
                  <td className="py-2.5 px-4">View</td>
                  <td className="py-2.5 px-4">View</td>
                  <td className="py-2.5 px-4 font-medium text-emerald-700">Yes (Save &amp; Submit)</td>
                  <td className="py-2.5 px-4 text-red-700">No (403 Blocked)</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4">Operational reports</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">Lab Reviewer</td>
                  <td className="py-2.5 px-4">View</td>
                  <td className="py-2.5 px-4">View</td>
                  <td className="py-2.5 px-4">Review / Return</td>
                  <td className="py-2.5 px-4 font-medium text-emerald-700">Yes (Segregated)</td>
                  <td className="py-2.5 px-4 text-slate-400">No</td>
                  <td className="py-2.5 px-4">All reports + Audit</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">Lab Admin</td>
                  <td className="py-2.5 px-4">Controlled</td>
                  <td className="py-2.5 px-4 font-medium text-emerald-700">Yes</td>
                  <td className="py-2.5 px-4">Controlled</td>
                  <td className="py-2.5 px-4">Controlled</td>
                  <td className="py-2.5 px-4 font-medium text-emerald-700">Yes (Full Studio)</td>
                  <td className="py-2.5 px-4">All + Role Mgmt</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

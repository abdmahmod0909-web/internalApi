import React, { useEffect, useState } from 'react';
import { useAppStore } from '../../store/useAppStore.js';
import { Inbox, X, Check, AlertCircle, CheckCircle2, Users } from 'lucide-react';
import type { AccessRequest, TeamLimitRequest, UserPermissions, PermissionKey } from '@internalapi/shared';
import { PERMISSION_CATALOG } from '@internalapi/shared';

type AdminTab = 'pending' | 'rejected' | 'teams';

const ALL_ON = Object.fromEntries(PERMISSION_CATALOG.map((p) => [p.key, true])) as unknown as UserPermissions;

const inputClass =
  'w-full px-2.5 py-1.5 text-xs bg-gray-950 border border-gray-800 rounded text-gray-200 placeholder-gray-600 focus:outline-none focus:border-orange-500';

const StatusPill: React.FC<{ status: string }> = ({ status }) => (
  <span
    className={`ia-pill text-[10px] capitalize ${
      status === 'approved' ? 'ia-pill-success' : status === 'rejected' ? 'ia-pill-danger' : 'ia-pill-warning'
    }`}
  >
    {status}
  </span>
);

/** "john.smith@x.com" -> "John Smith" */
function nameFromEmail(email: string): string {
  return email
    .split('@')[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Admin: turn an account request into a sub admin account, workspace and team limit. */
const ApprovalForm: React.FC<{
  request: AccessRequest;
  onDone: (message: string) => void;
  onCancel: () => void;
}> = ({ request, onDone, onCancel }) => {
  const approveAccessRequestAction = useAppStore((s) => s.approveAccessRequestAction);
  const [name, setName] = useState(nameFromEmail(request.email));
  const [workspaceName, setWorkspaceName] = useState(request.workspaceName);
  const [teamLimit, setTeamLimit] = useState(String(request.teamCount));
  const [perms, setPerms] = useState<UserPermissions>(ALL_ON);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const limit = Number(teamLimit);
    if (!Number.isInteger(limit) || limit < 0) {
      setError('Team limit must be a whole number');
      return;
    }
    setError(null);
    setIsSaving(true);
    const res = await approveAccessRequestAction(request.id, {
      name: name.trim(),
      workspaceName: workspaceName.trim(),
      teamLimit: limit,
      permissions: perms,
    });
    setIsSaving(false);
    if (res.success) {
      onDone(`"${request.email}" is now a Sub Admin of the new workspace "${workspaceName.trim()}".`);
    } else {
      setError(res.error || 'Failed to approve request');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 bg-gray-950/80 border border-emerald-500/30 rounded-xl space-y-3.5">
      <div className="text-xs font-semibold text-emerald-400">
        {request.status === 'rejected' ? 'Re-approve' : 'Approve'} request: create Sub Admin account
      </div>

      {error && (
        <div className="flex items-start space-x-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-gray-400">Full Name</label>
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-gray-400">Email Address</label>
          <input type="email" readOnly value={request.email} className={`${inputClass} opacity-60 font-mono`} />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-gray-400">New Workspace (created and assigned)</label>
          <input
            type="text"
            required
            maxLength={80}
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-gray-400">Team Limit (requested {request.teamCount})</label>
          <input type="number" required min={0} value={teamLimit} onChange={(e) => setTeamLimit(e.target.value)} className={inputClass} />
        </div>
      </div>

      <div className="space-y-1.5 pt-2 border-t border-gray-800/80">
        <div className="text-[11px] font-medium text-gray-300">Permissions</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {PERMISSION_CATALOG.map((p) => {
            const on = perms[p.key as PermissionKey];
            return (
              <label
                key={p.key}
                onClick={() => setPerms({ ...perms, [p.key]: !on })}
                className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
                  on
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                    : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                }`}
                title={p.description}
              >
                <div
                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                    on ? 'bg-emerald-500 border-emerald-500 text-gray-950' : 'border-gray-700 bg-gray-950'
                  }`}
                >
                  {on && <Check className="w-3 h-3 stroke-[3]" />}
                </div>
                <span className="text-xs font-semibold text-gray-200 truncate">{p.label}</span>
              </label>
            );
          })}
        </div>
        <p className="text-[10px] text-gray-500">The account uses the password chosen in the request.</p>
      </div>

      <div className="flex items-center justify-end space-x-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3.5 py-1.5 text-xs text-gray-300 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSaving}
          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          {isSaving ? 'Creating…' : 'Approve & Create Sub Admin'}
        </button>
      </div>
    </form>
  );
};

/** Sub admin: ask for a larger team limit and follow earlier requests. */
const TeamLimitRequestForm: React.FC<{ onMessage: (ok: boolean, text: string) => void }> = ({ onMessage }) => {
  const { currentUser, teamUsers, teamLimitRequests, submitTeamLimitRequestAction } = useAppStore();
  const limit = currentUser?.teamLimit;
  const used = teamUsers.filter((u) => u.createdBy === currentUser?.id).length;
  const hasPending = teamLimitRequests.some((r) => r.status === 'pending');
  const [requested, setRequested] = useState('');
  const [note, setNote] = useState('');
  const [isSending, setIsSending] = useState(false);

  if (limit == null) {
    return <div className="text-xs text-gray-400 py-6 text-center">Your account has no team limit, so there is nothing to request.</div>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Number(requested);
    if (!Number.isInteger(count) || count <= limit) {
      onMessage(false, `Enter a whole number above your current limit (${limit})`);
      return;
    }
    setIsSending(true);
    const res = await submitTeamLimitRequestAction({ requestedLimit: count, note: note.trim() || undefined });
    setIsSending(false);
    if (res.success) {
      setRequested('');
      setNote('');
      onMessage(true, 'Request sent. An administrator will review it.');
    } else {
      onMessage(false, res.error || 'Failed to send request');
    }
  };

  return (
    <div className="space-y-4">
      <div className="text-xs text-gray-400">
        Your team: <span className="text-gray-200 font-medium">{used}</span> of{' '}
        <span className="text-gray-200 font-medium">{limit}</span> users
      </div>

      <form onSubmit={handleSubmit} className="p-4 bg-gray-950/80 border border-gray-800 rounded-xl space-y-3">
        <div className="text-xs font-semibold text-orange-400">Request a larger team</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-gray-400">New Team Count</label>
            <input
              type="number"
              required
              min={limit + 1}
              value={requested}
              onChange={(e) => setRequested(e.target.value)}
              placeholder={`More than ${limit}`}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[11px] font-medium text-gray-400">Reason (optional)</label>
            <input
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Two new engineers joining next month"
              className={inputClass}
            />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-gray-500">
            {hasPending ? 'You already have a request waiting for review.' : 'An administrator reviews every request.'}
          </span>
          <button
            type="submit"
            disabled={isSending || hasPending}
            className="px-4 py-1.5 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            {isSending ? 'Sending…' : 'Send Request'}
          </button>
        </div>
      </form>

      {teamLimitRequests.length > 0 && (
        <div className="border border-gray-800 rounded-xl divide-y divide-gray-800/60">
          {teamLimitRequests.map((r) => (
            <div key={r.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="text-gray-200">
                  {r.currentLimit ?? '–'} → <span className="font-semibold">{r.requestedLimit}</span> users
                </div>
                <div className="text-[11px] text-gray-500 truncate">
                  {new Date(r.createdAt).toLocaleDateString()}
                  {r.note ? ` · ${r.note}` : ''}
                </div>
              </div>
              <StatusPill status={r.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const RequestsModal: React.FC = () => {
  const {
    isRequestsModalOpen,
    setRequestsModalOpen,
    currentUser,
    accessRequests,
    teamLimitRequests,
    fetchRequestsAction,
    fetchTeamUsersAction,
    rejectAccessRequestAction,
    approveTeamLimitRequestAction,
    rejectTeamLimitRequestAction,
  } = useAppStore();

  const [tab, setTab] = useState<AdminTab>('pending');
  const [approving, setApproving] = useState<AccessRequest | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const isAdmin = currentUser?.role === 'admin';
  const isSubAdmin = currentUser?.role === 'sub_admin';

  useEffect(() => {
    if (!isRequestsModalOpen) return;
    setMessage(null);
    setApproving(null);
    fetchRequestsAction();
    if (isSubAdmin) fetchTeamUsersAction();
  }, [isRequestsModalOpen]);

  if (!isRequestsModalOpen || (!isAdmin && !isSubAdmin)) return null;

  const pending = accessRequests.filter((r) => r.status === 'pending');
  const rejected = accessRequests.filter((r) => r.status === 'rejected');
  const teamOpen = teamLimitRequests.filter((r) => r.status !== 'approved');
  const teamPendingCount = teamLimitRequests.filter((r) => r.status === 'pending').length;

  const run = async (action: Promise<{ success: boolean; error?: string }>, okText: string) => {
    setMessage(null);
    const res = await action;
    setMessage(res.success ? { ok: true, text: okText } : { ok: false, text: res.error || 'Something went wrong' });
  };

  const handleRejectAccount = (r: AccessRequest) => {
    if (!confirm(`Reject the sub admin request from "${r.email}"?`)) return;
    run(rejectAccessRequestAction(r.id), `Request from "${r.email}" rejected.`);
  };

  const handleApproveTeam = (r: TeamLimitRequest) =>
    run(approveTeamLimitRequestAction(r.id), `Team limit for "${r.userEmail || 'user'}" raised to ${r.requestedLimit}.`);

  const handleRejectTeam = (r: TeamLimitRequest) => {
    if (!confirm(`Reject the team count request from "${r.userEmail || 'this user'}"?`)) return;
    run(rejectTeamLimitRequestAction(r.id), 'Team count request rejected.');
  };

  const tabs: Array<{ id: AdminTab; label: string; count: number }> = [
    { id: 'pending', label: 'Pending', count: pending.length },
    { id: 'rejected', label: 'Rejected', count: rejected.length },
    { id: 'teams', label: 'New Count Teams Request', count: teamPendingCount },
  ];

  const accountRows = (list: AccessRequest[], emptyText: string) =>
    list.length === 0 ? (
      <div className="py-10 text-center text-xs text-gray-500">{emptyText}</div>
    ) : (
      <div className="border border-gray-800 rounded-xl divide-y divide-gray-800/60">
        {list.map((r) => (
          <div key={r.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-mono text-gray-200 truncate">{r.email}</div>
              <div className="text-[11px] text-gray-400">
                Workspace: <span className="text-gray-200">{r.workspaceName}</span> · Team of{' '}
                <span className="text-gray-200">{r.teamCount}</span> · {new Date(r.createdAt).toLocaleDateString()}
              </div>
            </div>
            <div className="flex items-center space-x-1.5 shrink-0">
              <button
                onClick={() => {
                  setMessage(null);
                  setApproving(r);
                }}
                className="px-2.5 py-1 text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded transition-colors"
              >
                {r.status === 'rejected' ? 'Re-approve…' : 'Approve…'}
              </button>
              {r.status === 'pending' && (
                <button
                  onClick={() => handleRejectAccount(r)}
                  className="px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/10 border border-rose-500/30 rounded transition-colors"
                >
                  Reject
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl bg-gray-900 border border-gray-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 bg-gray-950/70 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
              {isAdmin ? <Inbox className="w-5 h-5" /> : <Users className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{isAdmin ? 'Requests' : 'Team Count Request'}</h2>
              <p className="text-xs text-gray-400">
                {isAdmin
                  ? 'Review sub admin account requests and team count requests'
                  : 'Ask an administrator to raise your team limit'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setRequestsModalOpen(false)}
            className="text-gray-400 hover:text-white p-1 rounded-md hover:bg-gray-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs (admin) */}
        {isAdmin && !approving && (
          <div className="flex border-b border-gray-800 text-xs font-medium shrink-0 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center space-x-1.5 px-4 py-2.5 border-b-2 whitespace-nowrap transition-colors ${
                  tab === t.id ? 'border-orange-500 text-orange-400' : 'border-transparent text-gray-400 hover:text-gray-200'
                }`}
              >
                <span>{t.label}</span>
                {t.count > 0 && (
                  <span
                    className={`px-1.5 rounded-full text-[10px] font-semibold ${
                      t.id === 'rejected' ? 'bg-gray-700 text-gray-200' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {message && (
            <div
              className={`flex items-start space-x-2 p-3 rounded-lg border text-xs ${
                message.ok
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
              }`}
            >
              {message.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
              <span>{message.text}</span>
            </div>
          )}

          {!isAdmin ? (
            <TeamLimitRequestForm onMessage={(ok, text) => setMessage({ ok, text })} />
          ) : approving ? (
            <ApprovalForm
              key={approving.id}
              request={approving}
              onCancel={() => setApproving(null)}
              onDone={(text) => {
                setApproving(null);
                setMessage({ ok: true, text });
              }}
            />
          ) : tab === 'pending' ? (
            accountRows(pending, 'No account requests are waiting for review.')
          ) : tab === 'rejected' ? (
            accountRows(rejected, 'No rejected account requests.')
          ) : teamOpen.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-500">No team count requests.</div>
          ) : (
            <div className="border border-gray-800 rounded-xl divide-y divide-gray-800/60">
              {teamOpen.map((r) => (
                <div key={r.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="text-gray-200 truncate">
                      {r.userName || 'Unknown user'} <span className="font-mono text-gray-400">{r.userEmail}</span>
                    </div>
                    <div className="text-[11px] text-gray-400 truncate">
                      Team count {r.currentLimit ?? '–'} → <span className="text-gray-200 font-semibold">{r.requestedLimit}</span> ·{' '}
                      {new Date(r.createdAt).toLocaleDateString()}
                      {r.note ? ` · ${r.note}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    {r.status === 'rejected' && <StatusPill status={r.status} />}
                    <button
                      onClick={() => handleApproveTeam(r)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded transition-colors"
                    >
                      {r.status === 'rejected' ? 'Re-approve' : 'Approve'}
                    </button>
                    {r.status === 'pending' && (
                      <button
                        onClick={() => handleRejectTeam(r)}
                        className="px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/10 border border-rose-500/30 rounded transition-colors"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

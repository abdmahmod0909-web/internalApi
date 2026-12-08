import React, { useState, useEffect } from 'react';
import { useAppStore } from '../../store/useAppStore.js';
import {
  Users,
  UserPlus,
  Trash2,
  Shield,
  User as UserIcon,
  X,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Key,
  Search,
  Lock,
  Briefcase,
  Pencil,
  Check,
} from 'lucide-react';
import type { User, UserRole, UserPermissions, AccessRequest } from '@internalapi/shared';
import { resolveUserPermissions, canManageUsers } from '@internalapi/shared';

type ManagementPerms = Pick<UserPermissions, 'canAddUsers' | 'canDeleteUsers' | 'canCreateWorkspaces'>;

const ALL_MANAGEMENT: ManagementPerms = { canAddUsers: true, canDeleteUsers: true, canCreateWorkspaces: true };

const MANAGEMENT_TOGGLES: Array<{ key: keyof ManagementPerms; label: string; hint: string }> = [
  { key: 'canAddUsers', label: 'Add Users', hint: 'Create & manage own users' },
  { key: 'canDeleteUsers', label: 'Delete Users', hint: 'Remove users they added' },
  { key: 'canCreateWorkspaces', label: 'Add Workspaces', hint: 'Create team workspaces' },
];

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  sub_admin: 'Sub Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

/** Extra rights an admin can grant to a sub admin, on top of Add / Edit / Delete. */
const ManagementPermissions: React.FC<{ value: ManagementPerms; onChange: (v: ManagementPerms) => void }> = ({
  value,
  onChange,
}) => (
  <div className="space-y-1.5 pt-2">
    <div className="text-[11px] font-medium text-gray-300">Sub Admin Permissions</div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {MANAGEMENT_TOGGLES.map((t) => {
        const on = value[t.key];
        return (
          <label
            key={t.key}
            onClick={() => onChange({ ...value, [t.key]: !on })}
            className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
              on
                ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
            }`}
          >
            <div
              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                on ? 'bg-amber-500 border-amber-500 text-gray-950' : 'border-gray-700 bg-gray-950'
              }`}
            >
              {on && <Check className="w-3 h-3 stroke-[3]" />}
            </div>
            <div className="truncate text-xs">
              <div className="font-semibold text-gray-200">{t.label}</div>
              <div className="text-[10px] text-gray-400">{t.hint}</div>
            </div>
          </label>
        );
      })}
    </div>
    <p className="text-[10px] text-gray-500">
      A sub admin only sees their linked workspaces and the users they add. Workspaces they create stay private to them and their team.
    </p>
  </div>
);

export const TeamModal: React.FC = () => {
  const {
    isTeamModalOpen,
    setTeamModalOpen,
    currentUser,
    teamUsers,
    workspaces,
    fetchTeamUsersAction,
    createTeamUserAction,
    updateTeamUserAction,
    deleteTeamUserAction,
    adminResetPasswordAction,
    accessRequests,
    fetchAccessRequestsAction,
    approveAccessRequestAction,
    rejectAccessRequestAction,
  } = useAppStore();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('editor');
  const [selectedWorkspaceIds, setSelectedWorkspaceIds] = useState<string[]>([]);
  const [canAdd, setCanAdd] = useState(true);
  const [canEdit, setCanEdit] = useState(true);
  const [canDelete, setCanDelete] = useState(true);
  const [mgmt, setMgmt] = useState<ManagementPerms>(ALL_MANAGEMENT);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Password reset state for a specific user
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetUserEmail, setResetUserEmail] = useState<string>('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Edit user state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('editor');
  const [editWorkspaceIds, setEditWorkspaceIds] = useState<string[]>([]);
  const [editCanAdd, setEditCanAdd] = useState(true);
  const [editCanEdit, setEditCanEdit] = useState(true);
  const [editCanDelete, setEditCanDelete] = useState(true);
  const [editMgmt, setEditMgmt] = useState<ManagementPerms>(ALL_MANAGEMENT);
  // Team size cap for a sub admin (blank = no limit)
  const [editTeamLimit, setEditTeamLimit] = useState('');

  // Approving a sub admin account request reuses the create form, prefilled
  const [approving, setApproving] = useState<AccessRequest | null>(null);
  const [approveWorkspaceName, setApproveWorkspaceName] = useState('');
  const [approveTeamLimit, setApproveTeamLimit] = useState('');

  // Admins manage everyone; sub admins manage only the users they added
  const isAdmin = currentUser?.role === 'admin';
  const myPerms = resolveUserPermissions(currentUser);
  const canAddUsersHere = isAdmin || (currentUser?.role === 'sub_admin' && myPerms.canAddUsers);
  const canDeleteUsersHere = isAdmin || (currentUser?.role === 'sub_admin' && myPerms.canDeleteUsers);
  const [isUpdating, setIsUpdating] = useState(false);

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    if (newRole === 'sub_admin') {
      setCanAdd(true);
      setCanEdit(true);
      setCanDelete(true);
      setMgmt(ALL_MANAGEMENT);
    } else if (newRole === 'admin') {
      setCanAdd(true);
      setCanEdit(true);
      setCanDelete(true);
    } else if (newRole === 'editor') {
      setCanAdd(true);
      setCanEdit(true);
      setCanDelete(true);
    } else if (newRole === 'viewer') {
      setCanAdd(false);
      setCanEdit(false);
      setCanDelete(false);
    }
  };

  const handleEditRoleChange = (newRole: UserRole) => {
    setEditRole(newRole);
    if (newRole === 'sub_admin') {
      setEditCanAdd(true);
      setEditCanEdit(true);
      setEditCanDelete(true);
      setEditMgmt(ALL_MANAGEMENT);
    } else if (newRole === 'admin') {
      setEditCanAdd(true);
      setEditCanEdit(true);
      setEditCanDelete(true);
    } else if (newRole === 'editor') {
      setEditCanAdd(true);
      setEditCanEdit(true);
      setEditCanDelete(true);
    } else if (newRole === 'viewer') {
      setEditCanAdd(false);
      setEditCanEdit(false);
      setEditCanDelete(false);
    }
  };

  useEffect(() => {
    if (isTeamModalOpen && canManageUsers(currentUser)) {
      fetchTeamUsersAction();
      if (currentUser?.role === 'admin') fetchAccessRequestsAction();
    }
  }, [isTeamModalOpen, currentUser]);

  useEffect(() => {
    if (workspaces.length > 0 && selectedWorkspaceIds.length === 0) {
      setSelectedWorkspaceIds([workspaces[0].id]);
    }
  }, [workspaces]);

  if (!isTeamModalOpen) return null;

  // Only admins and sub admins with user permissions get in
  if (!canManageUsers(currentUser)) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 animate-in fade-in duration-150">
        <div className="relative w-full max-w-md bg-gray-900 border border-gray-800 rounded-xl shadow-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Administrator Access Required</h3>
            <p className="text-xs text-gray-400 mt-1">
              User management is restricted to administrators and sub admins. Your current role is <span className="font-semibold text-gray-200 uppercase">{currentUser?.role || 'Guest'}</span>.
            </p>
          </div>
          <button
            onClick={() => setTeamModalOpen(false)}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white text-xs font-medium rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      if (approving) {
        const limit = Number(approveTeamLimit);
        if (!Number.isInteger(limit) || limit < 0) {
          setError('Team limit must be a whole number');
          return;
        }
        const res = await approveAccessRequestAction(approving.id, {
          name,
          workspaceName: approveWorkspaceName.trim(),
          teamLimit: limit,
          permissions: { canAdd, canEdit, canDelete, ...mgmt },
        });
        if (res.success) {
          setSuccess(
            `Request approved: "${approving.email}" is now a Sub Admin of the new workspace "${approveWorkspaceName.trim()}".`
          );
          closeAddForm();
        } else {
          setError(res.error || 'Failed to approve request');
        }
        return;
      }

      const res = await createTeamUserAction({
        name,
        email,
        password,
        role,
        workspaceIds: role === 'admin' ? workspaces.map((w) => w.id) : selectedWorkspaceIds,
        permissions:
          role === 'admin'
            ? { canAdd: true, canEdit: true, canDelete: true }
            : { canAdd, canEdit, canDelete, ...(role === 'sub_admin' ? mgmt : {}) },
      });

      if (res.success) {
        setSuccess(`User account "${email}" created successfully!`);
        setName('');
        setEmail('');
        setPassword('');
        setSelectedWorkspaceIds(workspaces.length > 0 ? [workspaces[0].id] : []);
        setCanAdd(true);
        setCanEdit(true);
        setCanDelete(true);
        setIsAddFormOpen(false);
      } else {
        setError(res.error || 'Failed to create user account');
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeAddForm = () => {
    setIsAddFormOpen(false);
    setApproving(null);
    setName('');
    setEmail('');
    setPassword('');
    handleRoleChange('editor');
  };

  const startApproval = (request: AccessRequest) => {
    // "john.smith@x.com" -> "John Smith"
    const guessedName = request.email
      .split('@')[0]
      .split(/[._-]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    setApproving(request);
    setName(guessedName);
    setEmail(request.email);
    setPassword('');
    handleRoleChange('sub_admin');
    setApproveWorkspaceName(request.workspaceName);
    setApproveTeamLimit(String(request.teamCount));
    setEditingUser(null);
    setResetUserId(null);
    setError(null);
    setSuccess(null);
    setIsAddFormOpen(true);
  };

  const handleReject = async (request: AccessRequest) => {
    if (!confirm(`Reject the sub admin request from "${request.email}"?`)) return;
    setError(null);
    setSuccess(null);
    const res = await rejectAccessRequestAction(request.id);
    if (res.success) {
      if (approving?.id === request.id) closeAddForm();
      setSuccess(`Request from "${request.email}" rejected.`);
    } else {
      setError(res.error || 'Failed to reject request');
    }
  };

  const handleDelete = async (id: string, userEmail: string) => {
    if (!confirm(`Are you sure you want to permanently delete user "${userEmail}"?`)) return;
    setError(null);
    setSuccess(null);
    const res = await deleteTeamUserAction(id);
    if (res.success) {
      setSuccess(`User "${userEmail}" deleted successfully.`);
    } else {
      setError(res.error || 'Failed to delete user');
    }
  };

  const openResetDialog = (userId: string, userEmail: string) => {
    setResetUserId(userId);
    setResetUserEmail(userEmail);
    setResetNewPassword('');
    setShowResetPassword(false);
    setEditingUser(null);
    setError(null);
    setSuccess(null);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUserId) return;
    if (resetNewPassword.length < 6) {
      setError('New password must be at least 6 characters long');
      return;
    }

    setIsResetting(true);
    setError(null);
    setSuccess(null);

    const res = await adminResetPasswordAction(resetUserId, resetNewPassword);
    setIsResetting(false);

    if (res.success) {
      setSuccess(`Password for "${resetUserEmail}" reset successfully!`);
      setResetUserId(null);
      setResetNewPassword('');
    } else {
      setError(res.error || 'Failed to reset password');
    }
  };

  const openEditDialog = (user: User) => {
    setEditingUser(user);
    setEditName(user.name);
    setEditRole(user.role);
    setEditWorkspaceIds(user.workspaceIds || (user.role === 'admin' ? workspaces.map((w) => w.id) : [workspaces[0]?.id].filter(Boolean)));
    const perms = resolveUserPermissions(user);
    setEditCanAdd(perms.canAdd);
    setEditCanEdit(perms.canEdit);
    setEditCanDelete(perms.canDelete);
    setEditTeamLimit(user.teamLimit != null ? String(user.teamLimit) : '');
    setEditMgmt({
      canAddUsers: perms.canAddUsers,
      canDeleteUsers: perms.canDeleteUsers,
      canCreateWorkspaces: perms.canCreateWorkspaces,
    });
    setResetUserId(null);
    setError(null);
    setSuccess(null);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsUpdating(true);
    setError(null);
    setSuccess(null);

    let teamLimit: number | null | undefined = undefined;
    if (isAdmin && editRole === 'sub_admin') {
      teamLimit = editTeamLimit.trim() === '' ? null : Number(editTeamLimit);
      if (teamLimit !== null && (!Number.isInteger(teamLimit) || teamLimit < 0)) {
        setIsUpdating(false);
        setError('Team limit must be a whole number, or blank for no limit');
        return;
      }
    }

    const res = await updateTeamUserAction(editingUser.id, {
      teamLimit,
      name: editName.trim(),
      role: editRole,
      workspaceIds: editRole === 'admin' ? workspaces.map((w) => w.id) : editWorkspaceIds,
      permissions:
        editRole === 'admin'
          ? { canAdd: true, canEdit: true, canDelete: true }
          : {
              canAdd: editCanAdd,
              canEdit: editCanEdit,
              canDelete: editCanDelete,
              ...(editRole === 'sub_admin' ? editMgmt : {}),
            },
    });
    setIsUpdating(false);

    if (res.success) {
      setSuccess(`User "${editingUser.email}" updated successfully!`);
      setEditingUser(null);
    } else {
      setError(res.error || 'Failed to update user');
    }
  };

  const toggleCreateWorkspace = (wsId: string) => {
    setSelectedWorkspaceIds((prev) =>
      prev.includes(wsId) ? prev.filter((id) => id !== wsId) : [...prev, wsId]
    );
  };

  const toggleEditWorkspace = (wsId: string) => {
    setEditWorkspaceIds((prev) =>
      prev.includes(wsId) ? prev.filter((id) => id !== wsId) : [...prev, wsId]
    );
  };

  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');

  const filteredUsers = teamUsers.filter(
    (u) =>
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.role.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-4xl bg-gray-900 border border-gray-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 bg-gray-950/70 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm font-semibold text-white">User & Workspace Access Management</h2>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-500/20 text-purple-300 font-mono font-medium">
                  {isAdmin ? 'Admin Only' : 'Your Team'}
                </span>
              </div>
              <p className="text-xs text-gray-400">
                {isAdmin
                  ? 'Manage user accounts, assign roles, link workspaces, and reset passwords'
                  : 'Manage the users you added to your workspaces'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setTeamModalOpen(false)}
            className="text-gray-400 hover:text-white p-1 rounded-md hover:bg-gray-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="flex items-start space-x-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center space-x-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* Edit User Dialog (Inline Overlay) */}
          {editingUser && (
            <div className="p-4 bg-gray-950 border border-amber-500/40 rounded-xl space-y-3.5 animate-in slide-in-from-top-2 duration-150">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-semibold text-amber-400">
                  <Pencil className="w-4 h-4" />
                  <span>Edit User Account & Workspaces: <strong className="text-white font-mono">{editingUser.email}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="text-gray-500 hover:text-gray-300 text-xs"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <form onSubmit={handleUpdateUser} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-gray-400">Full Name</label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                      className="w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 placeholder-gray-600 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-gray-400">Role & Permissions</label>
                    <select
                      value={editRole}
                      disabled={editingUser.id === currentUser?.id}
                      onChange={(e) => handleEditRoleChange(e.target.value as UserRole)}
                      className="w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 focus:outline-none focus:border-amber-500 cursor-pointer disabled:opacity-50"
                    >
                      <option value="editor">Editor (Send requests, edit collections in linked workspaces)</option>
                      {isAdmin && <option value="sub_admin">Sub Admin (Manages own workspaces + the users they add)</option>}
                      {isAdmin && <option value="admin">Admin (Full access to all workspaces + user management)</option>}
                      <option value="viewer">Viewer (Read-only access in linked workspaces)</option>
                    </select>
                    {editingUser.id === currentUser?.id && (
                      <span className="text-[10px] text-gray-500">You cannot demote your own admin account.</span>
                    )}
                  </div>
                </div>

                {/* Workspace Assignment in Edit Mode */}
                <div className="space-y-1.5 pt-1 border-t border-gray-800/80">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-gray-300 flex items-center space-x-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-amber-400" />
                      <span>Linked Workspaces</span>
                    </label>
                    {editRole !== 'admin' && (
                      <span className="text-[10px] text-gray-400">
                        {editWorkspaceIds.length} of {workspaces.length} linked
                      </span>
                    )}
                  </div>

                  {editRole === 'admin' ? (
                    <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs">
                      Admin role automatically has full access to all existing and future workspaces.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1 bg-gray-900/60 rounded-lg border border-gray-800">
                      {workspaces.map((ws) => {
                        const isChecked = editWorkspaceIds.includes(ws.id);
                        return (
                          <label
                            key={ws.id}
                            onClick={() => toggleEditWorkspace(ws.id)}
                            className={`flex items-start space-x-2 p-2 rounded cursor-pointer border transition-colors ${
                              isChecked
                                ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                                : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                            }`}
                          >
                            <div
                              className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center shrink-0 border ${
                                isChecked
                                  ? 'bg-amber-500 border-amber-500 text-gray-950'
                                  : 'border-gray-700 bg-gray-950'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <div className="truncate text-xs">
                              <div className="font-medium text-gray-200 truncate">{ws.name}</div>
                              {ws.description && (
                                <div className="text-[10px] text-gray-500 truncate">{ws.description}</div>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Granular Permissions Section in Edit Mode */}
                <div className="space-y-1.5 pt-2 border-t border-gray-800/80">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-gray-300 flex items-center space-x-1.5">
                      <Shield className="w-3.5 h-3.5 text-amber-400" />
                      <span>Action Permissions</span>
                    </label>
                    {editRole !== 'admin' && (
                      <span className="text-[10px] text-gray-400">
                        Configure allowed operations
                      </span>
                    )}
                  </div>

                  {editRole === 'admin' ? (
                    <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs">
                      Admin accounts automatically have all permissions: Add, Edit, and Delete across all workspaces.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label
                        onClick={() => setEditCanAdd(!editCanAdd)}
                        className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
                          editCanAdd
                            ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                            : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                            editCanAdd ? 'bg-emerald-500 border-emerald-500 text-gray-950' : 'border-gray-700 bg-gray-950'
                          }`}
                        >
                          {editCanAdd && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <div className="truncate text-xs">
                          <div className="font-semibold text-gray-200">Add</div>
                          <div className="text-[10px] text-gray-400">Create items</div>
                        </div>
                      </label>

                      <label
                        onClick={() => setEditCanEdit(!editCanEdit)}
                        className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
                          editCanEdit
                            ? 'bg-blue-500/10 border-blue-500/40 text-blue-200'
                            : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                            editCanEdit ? 'bg-blue-500 border-blue-500 text-gray-950' : 'border-gray-700 bg-gray-950'
                          }`}
                        >
                          {editCanEdit && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <div className="truncate text-xs">
                          <div className="font-semibold text-gray-200">Edit</div>
                          <div className="text-[10px] text-gray-400">Modify items</div>
                        </div>
                      </label>

                      <label
                        onClick={() => setEditCanDelete(!editCanDelete)}
                        className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
                          editCanDelete
                            ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                            : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                            editCanDelete ? 'bg-rose-500 border-rose-500 text-gray-950' : 'border-gray-700 bg-gray-950'
                          }`}
                        >
                          {editCanDelete && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <div className="truncate text-xs">
                          <div className="font-semibold text-gray-200">Delete</div>
                          <div className="text-[10px] text-gray-400">Remove items</div>
                        </div>
                      </label>
                    </div>
                  )}
                  {isAdmin && editRole === 'sub_admin' && (
                    <>
                      <ManagementPermissions value={editMgmt} onChange={setEditMgmt} />
                      <div className="space-y-1 pt-1 max-w-[220px]">
                        <label className="text-[11px] font-medium text-gray-400">Team Limit (users they can add)</label>
                        <input
                          type="number"
                          min={0}
                          value={editTeamLimit}
                          onChange={(e) => setEditTeamLimit(e.target.value)}
                          placeholder="No limit"
                          className="w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 placeholder-gray-600 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-3 py-1.5 text-xs text-gray-400 hover:text-gray-200 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdating || !editName.trim()}
                    className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg shadow transition-colors flex items-center space-x-1.5"
                  >
                    {isUpdating ? (
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Reset Password Dialog (Inline overlay) */}
          {resetUserId && (
            <div className="p-4 bg-gray-950 border border-indigo-500/40 rounded-xl space-y-3 animate-in slide-in-from-top-2 duration-150">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-semibold text-indigo-400">
                  <Key className="w-4 h-4" />
                  <span>Admin Password Reset for: <strong className="text-white font-mono">{resetUserEmail}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => setResetUserId(null)}
                  className="text-gray-500 hover:text-gray-300 text-xs"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-gray-400">Enter New Password for User</label>
                  <div className="relative">
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      required
                      minLength={6}
                      autoFocus
                      className="w-full px-3 py-2 pr-9 text-xs bg-gray-900 border border-gray-800 rounded-lg text-gray-200 placeholder-gray-600 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword(!showResetPassword)}
                      className="absolute right-2.5 top-2.5 text-gray-500 hover:text-gray-300"
                    >
                      {showResetPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-end space-x-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setResetUserId(null)}
                    className="px-3 py-1.5 text-xs text-gray-400 hover:text-gray-200 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isResetting || resetNewPassword.length < 6}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg shadow transition-colors flex items-center space-x-1.5"
                  >
                    {isResetting ? (
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <Key className="w-3.5 h-3.5" />
                        <span>Confirm Reset Password</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Sub admin account requests waiting for review (admins only) */}
          {isAdmin && pendingRequests.length > 0 && (
            <div className="border border-amber-500/30 rounded-xl bg-amber-500/5 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-amber-500/20 flex items-center space-x-2 text-xs font-semibold text-amber-400">
                <UserPlus className="w-4 h-4" />
                <span>Sub Admin Account Requests ({pendingRequests.length})</span>
              </div>
              <div className="divide-y divide-gray-800/60 max-h-56 overflow-y-auto">
                {pendingRequests.map((request) => (
                  <div key={request.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono text-gray-200 truncate">{request.email}</div>
                      <div className="text-[11px] text-gray-400">
                        Workspace: <span className="text-gray-200">{request.workspaceName}</span> · Team of{' '}
                        <span className="text-gray-200">{request.teamCount}</span> ·{' '}
                        {new Date(request.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center space-x-1.5 shrink-0">
                      <button
                        onClick={() => startApproval(request)}
                        className="px-2.5 py-1 text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded transition-colors"
                      >
                        Approve…
                      </button>
                      <button
                        onClick={() => handleReject(request)}
                        className="px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/10 border border-rose-500/30 rounded transition-colors"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* A sub admin's own team size against their limit */}
          {!isAdmin && currentUser?.teamLimit != null && (
            <div className="text-[11px] text-gray-400">
              Team size: <span className="text-gray-200 font-medium">{teamUsers.filter((u) => u.createdBy === currentUser.id).length}</span> of{' '}
              <span className="text-gray-200 font-medium">{currentUser.teamLimit}</span> users
            </div>
          )}

          {/* Action bar: Search + Add user toggle */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search users by name, email, or role..."
                className="w-full bg-gray-950 border border-gray-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-orange-500"
              />
            </div>

            {canAddUsersHere && (
              <button
                onClick={() => (isAddFormOpen ? closeAddForm() : setIsAddFormOpen(true))}
                className="flex items-center justify-center space-x-1.5 px-3.5 py-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-medium rounded-lg shadow transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{isAddFormOpen ? 'Close Form' : 'Add New User'}</span>
              </button>
            )}
          </div>

          {/* Add User Collapsible Form */}
          {isAddFormOpen && canAddUsersHere && (
            <form onSubmit={handleCreate} className="p-4 bg-gray-950/80 border border-orange-500/30 rounded-xl space-y-3.5 animate-in slide-in-from-top-2 duration-150">
              <div className="flex items-center space-x-2 text-xs font-semibold text-orange-400">
                <UserPlus className="w-4 h-4" />
                <span>
                  {approving
                    ? `Approve Request: Create Sub Admin Account for ${approving.email}`
                    : 'Create New User Account & Assign Workspaces'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-gray-400">Full Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sarah Connor"
                    required
                    className="w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 placeholder-gray-600 focus:outline-none focus:border-orange-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-gray-400">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. sarah@company.com"
                    required
                    readOnly={Boolean(approving)}
                    className="read-only:opacity-60 w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 placeholder-gray-600 focus:outline-none focus:border-orange-500"
                  />
                </div>

                {approving ? (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-gray-400">Password</label>
                    <div className="px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-400">
                      Uses the password chosen in the request
                    </div>
                  </div>
                ) : (
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-gray-400">Initial Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      required
                      minLength={6}
                      className="w-full px-2.5 py-1.5 pr-8 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 placeholder-gray-600 focus:outline-none focus:border-orange-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1.5 text-gray-500 hover:text-gray-300"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-gray-400">Role & Permissions</label>
                  <select
                    value={role}
                    disabled={Boolean(approving)}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="disabled:opacity-60 w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 focus:outline-none focus:border-orange-500 cursor-pointer"
                  >
                    <option value="editor">Editor (Send requests, edit collections in linked workspace)</option>
                    {isAdmin && <option value="sub_admin">Sub Admin (Manages own workspaces + the users they add)</option>}
                    {isAdmin && <option value="admin">Admin (Full access to all workspaces + manage users)</option>}
                    <option value="viewer">Viewer (Read-only access in linked workspace)</option>
                  </select>
                </div>
              </div>

              {/* Approval: a new workspace is created for the sub admin, with a team limit */}
              {approving && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-gray-800/80">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[11px] font-medium text-gray-400">New Workspace (created and assigned on approval)</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={approveWorkspaceName}
                      onChange={(e) => setApproveWorkspaceName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-gray-400">Team Limit (requested {approving.teamCount})</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={approveTeamLimit}
                      onChange={(e) => setApproveTeamLimit(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-800 rounded text-gray-200 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
              )}

              {/* Workspace Linking Selector */}
              <div className={`space-y-1.5 pt-1 border-t border-gray-800/80 ${approving ? 'hidden' : ''}`}>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-gray-300 flex items-center space-x-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-orange-400" />
                    <span>Assign Workspaces (User can only view selected workspaces)</span>
                  </label>
                  {role !== 'admin' && (
                    <span className="text-[10px] text-gray-400">
                      {selectedWorkspaceIds.length} selected
                    </span>
                  )}
                </div>

                {role === 'admin' ? (
                  <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs">
                    Admin accounts automatically receive access to all workspaces across the system.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1 bg-gray-900/60 rounded-lg border border-gray-800">
                    {workspaces.map((ws) => {
                      const isChecked = selectedWorkspaceIds.includes(ws.id);
                      return (
                        <label
                          key={ws.id}
                          onClick={() => toggleCreateWorkspace(ws.id)}
                          className={`flex items-start space-x-2 p-2 rounded cursor-pointer border transition-colors ${
                            isChecked
                              ? 'bg-orange-500/10 border-orange-500/40 text-orange-200'
                              : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center shrink-0 border ${
                              isChecked
                                ? 'bg-orange-500 border-orange-500 text-white'
                                : 'border-gray-700 bg-gray-950'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <div className="truncate text-xs">
                            <div className="font-medium text-gray-200 truncate">{ws.name}</div>
                            {ws.description && (
                              <div className="text-[10px] text-gray-500 truncate">{ws.description}</div>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Action Permissions Section */}
              <div className="space-y-1.5 pt-2 border-t border-gray-800/80">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-gray-300 flex items-center space-x-1.5">
                    <Shield className="w-3.5 h-3.5 text-orange-400" />
                    <span>Action Permissions</span>
                  </label>
                  {role !== 'admin' && (
                    <span className="text-[10px] text-gray-400">
                      Configure allowed operations
                    </span>
                  )}
                </div>

                {role === 'admin' ? (
                  <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs">
                    Admin accounts automatically receive all permissions: Add, Edit, and Delete across all workspaces.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label
                      onClick={() => setCanAdd(!canAdd)}
                      className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
                        canAdd
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                          : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          canAdd ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-gray-700 bg-gray-950'
                        }`}
                      >
                        {canAdd && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="truncate text-xs">
                        <div className="font-semibold text-gray-200">Add</div>
                        <div className="text-[10px] text-gray-400">Create items</div>
                      </div>
                    </label>

                    <label
                      onClick={() => setCanEdit(!canEdit)}
                      className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
                        canEdit
                          ? 'bg-blue-500/10 border-blue-500/40 text-blue-200'
                          : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          canEdit ? 'bg-blue-500 border-blue-500 text-white' : 'border-gray-700 bg-gray-950'
                        }`}
                      >
                        {canEdit && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="truncate text-xs">
                        <div className="font-semibold text-gray-200">Edit</div>
                        <div className="text-[10px] text-gray-400">Modify items</div>
                      </div>
                    </label>

                    <label
                      onClick={() => setCanDelete(!canDelete)}
                      className={`flex items-center space-x-2 p-2 rounded-lg cursor-pointer border transition-colors ${
                        canDelete
                          ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                          : 'bg-gray-900/80 border-gray-800 text-gray-400 hover:bg-gray-800/50'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          canDelete ? 'bg-rose-500 border-rose-500 text-white' : 'border-gray-700 bg-gray-950'
                        }`}
                      >
                        {canDelete && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="truncate text-xs">
                        <div className="font-semibold text-gray-200">Delete</div>
                        <div className="text-[10px] text-gray-400">Remove items</div>
                      </div>
                    </label>
                  </div>
                )}
                {isAdmin && role === 'sub_admin' && <ManagementPermissions value={mgmt} onChange={setMgmt} />}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-semibold rounded shadow transition-colors flex items-center space-x-1.5"
                >
                  {isSubmitting ? (
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <Key className="w-3.5 h-3.5" />
                      <span>{approving ? 'Approve & Create Sub Admin' : 'Create Account'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Members Table */}
          <div className="border border-gray-800 rounded-xl overflow-x-auto bg-gray-950/40">
            <table className="w-full min-w-[920px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-800 bg-gray-950/80 text-[11px] font-medium text-gray-400">
                  <th className="py-2.5 px-3">User</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Permissions</th>
                  <th className="py-2.5 px-3">Linked Workspaces</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Created</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-gray-500">
                      No users match your search query.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => {
                    const isSelf = user.id === currentUser?.id;
                    const initials = user.name
                        ? user.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')
                          .toUpperCase()
                          .slice(0, 2)
                      : 'U';

                    const userWsIds = user.workspaceIds || [];
                    const assignedWorkspaces = workspaces.filter((w) => userWsIds.includes(w.id));

                    return (
                      <tr key={user.id} className="hover:bg-gray-800/30 transition-colors">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center space-x-2.5">
                            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
                              {initials}
                            </div>
                            <div>
                              <div className="font-medium text-gray-200 flex items-center space-x-1.5">
                                <span>{user.name}</span>
                                {isSelf && (
                                  <span className="px-1.5 py-0.2 text-[9px] bg-orange-500/20 text-orange-400 rounded-full font-mono">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-gray-500 font-mono">{user.email}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${
                              user.role === 'admin'
                                ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                                : user.role === 'sub_admin'
                                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                : 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                            } whitespace-nowrap`}
                          >
                            {user.role === 'admin' || user.role === 'sub_admin' ? (
                              <Shield className="w-2.5 h-2.5" />
                            ) : (
                              <UserIcon className="w-2.5 h-2.5" />
                            )}
                            <span>{ROLE_LABELS[user.role] || user.role}</span>
                          </span>
                        </td>

                        <td className="py-2.5 px-3">
                          {(() => {
                            const perms = resolveUserPermissions(user);
                            return (
                              <div className="flex flex-wrap items-center gap-1 max-w-[220px]">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                    perms.canAdd
                                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                      : 'bg-gray-800 text-gray-500 border-gray-700/50 line-through opacity-50'
                                  }`}
                                  title={perms.canAdd ? 'Can Add (Create)' : 'Cannot Add'}
                                >
                                  Add
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                    perms.canEdit
                                      ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                                      : 'bg-gray-800 text-gray-500 border-gray-700/50 line-through opacity-50'
                                  }`}
                                  title={perms.canEdit ? 'Can Edit' : 'Cannot Edit'}
                                >
                                  Edit
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                    perms.canDelete
                                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                      : 'bg-gray-800 text-gray-500 border-gray-700/50 line-through opacity-50'
                                  }`}
                                  title={perms.canDelete ? 'Can Delete' : 'Cannot Delete'}
                                >
                                  Delete
                                </span>
                                {user.role === 'sub_admin' &&
                                  MANAGEMENT_TOGGLES.map((t) => (
                                    <span
                                      key={t.key}
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap ${
                                        perms[t.key]
                                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                                          : 'bg-gray-800 text-gray-500 border-gray-700/50 line-through opacity-50'
                                      }`}
                                      title={`${perms[t.key] ? 'Can' : 'Cannot'}: ${t.label}`}
                                    >
                                      {t.label}
                                    </span>
                                  ))}
                              </div>
                            );
                          })()}
                        </td>

                        <td className="py-2.5 px-3">
                          {user.role === 'admin' ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-medium bg-purple-500/10 text-purple-300 border border-purple-500/20">
                              <Briefcase className="w-2.5 h-2.5 text-purple-400" />
                              <span>All Workspaces (Admin)</span>
                            </span>
                          ) : assignedWorkspaces.length > 0 ? (
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {assignedWorkspaces.map((ws) => (
                                <span
                                  key={ws.id}
                                  className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] bg-orange-500/10 text-orange-300 border border-orange-500/20 font-medium truncate max-w-[130px]"
                                  title={ws.name}
                                >
                                  <Briefcase className="w-2.5 h-2.5 text-orange-400 shrink-0" />
                                  <span className="truncate">{ws.name}</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-gray-500 italic">No workspace linked</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center space-x-1 text-emerald-400 text-[11px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <span>Active</span>
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-gray-400 text-[11px]">
                          {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '-'}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end space-x-1">
                            {/* Edit User Button */}
                            {canAddUsersHere && (isAdmin || !isSelf) && (
                            <button
                              onClick={() => openEditDialog(user)}
                              className="px-2 py-1 text-[11px] text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 rounded transition-colors flex items-center space-x-1"
                              title="Edit user details, role, and workspace access"
                            >
                              <Pencil className="w-3 h-3" />
                              <span className="hidden sm:inline">Edit</span>
                            </button>
                            )}

                            {/* Reset Password Button */}
                            {canAddUsersHere && (isAdmin || !isSelf) && (
                            <button
                              onClick={() => openResetDialog(user.id, user.email)}
                              className="px-2 py-1 text-[11px] text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10 rounded transition-colors flex items-center space-x-1"
                              title="Reset this user's password"
                            >
                              <Key className="w-3 h-3" />
                              <span className="hidden sm:inline">Reset</span>
                            </button>
                            )}

                            {/* Delete User Button (Disabled for self) */}
                            {!isSelf && canDeleteUsersHere && (
                              <button
                                onClick={() => handleDelete(user.id, user.email)}
                                className="p-1 text-gray-500 hover:text-rose-400 hover:bg-rose-500/10 rounded transition-colors"
                                title="Delete user account"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

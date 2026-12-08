import React, { useState, useRef, useEffect } from 'react';
import { useAppStore, isCloudLinked, canDeleteWorkspace } from '../store/useAppStore.js';
import { canManageUsers } from '@internalapi/shared';
import {
  Layers,
  Settings,
  Eye,
  Search,
  Play,
  Save,
  Upload,
  Palette,
  Briefcase,
  ChevronDown,
  Plus,
  Trash2,
  Check,
  Workflow,
  Radio,
  Globe,
  Sparkles,
  LogIn,
  LogOut,
  Inbox,
  Cloud,
  CloudOff,
  Users,
  Shield,
  User as UserIcon,
  Download,
  Sun,
  Moon,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    workspaces,
    activeWorkspaceId,
    switchWorkspace,
    deleteWorkspace,
    setWorkspaceModalOpen,
    activeView,
    setActiveView,
    environments,
    activeEnvironmentId,
    setActiveEnvironmentId,
    setEnvModalOpen,
    setCommandPaletteOpen,
    setImportModalOpen,
    setExportModalOpen,
    theme,
    setTheme,
    sendRequest,
    saveCurrentRequest,
    tabs,
    activeTabId,
    flows,
    otaInfo,
    setOtaModalOpen,
    currentUser,
    getUserPermissions,
    serverUrl,
    setLoginModalOpen,
    setRequestsModalOpen,
    accessRequests,
    teamLimitRequests,
    setTeamModalOpen,
    setProfileModalOpen,
    setCloudSettingsOpen,
    logoutAction,
  } = useAppStore();

  const [isWsDropdownOpen, setIsWsDropdownOpen] = useState(false);
  const [wsSearch, setWsSearch] = useState('');
  const wsDropdownRef = useRef<HTMLDivElement>(null);

  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Notification count: requests still waiting for an admin (rejected ones don't count)
  const pendingRequestCount =
    currentUser?.role === 'admin'
      ? accessRequests.filter((r) => r.status === 'pending').length +
        teamLimitRequests.filter((r) => r.status === 'pending').length
      : 0;

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const currentWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || {
    id: activeWorkspaceId,
    name: workspaces.length === 0 ? 'No Workspace' : 'Company Internal APIs',
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wsDropdownRef.current && !wsDropdownRef.current.contains(e.target as Node)) {
        setIsWsDropdownOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    if (isWsDropdownOpen || isUserMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isWsDropdownOpen, isUserMenuOpen]);

  const filteredWorkspaces = workspaces.filter((w) =>
    w.name.toLowerCase().includes(wsSearch.toLowerCase())
  );

  return (
    <header className="h-12 bg-gray-950 border-b border-gray-800 flex items-center justify-between px-3 select-none z-20">
      {/* Brand & Workspace Switcher */}
      <div className="flex items-center space-x-3">
        <div className="flex items-center space-x-2 font-bold text-base text-orange-500 tracking-wide cursor-pointer" onClick={() => setActiveView('requests')}>
          <Layers className="w-5 h-5 text-orange-500" />
          <span className="text-white">Internal<span className="text-orange-500">API</span></span>
        </div>
        <span className="text-gray-700 text-sm">|</span>

        {/* Postman-style Workspaces Dropdown */}
        <div className="relative" ref={wsDropdownRef}>
          <button
            onClick={() => {
              setIsWsDropdownOpen(!isWsDropdownOpen);
              setWsSearch('');
            }}
            className="flex items-center space-x-2 text-xs text-gray-200 bg-gray-900 hover:bg-gray-850 border border-gray-800 hover:border-gray-700 px-2.5 py-1.5 rounded transition-all shadow-xs"
            title="Switch or manage workspaces"
          >
            <Briefcase className="w-3.5 h-3.5 text-orange-400" />
            <span className="max-w-[140px] truncate font-medium">{currentWorkspace.name}</span>
            <ChevronDown className={`w-3 h-3 text-gray-400 transition-transform ${isWsDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {isWsDropdownOpen && (
            <div className="absolute left-0 mt-1.5 w-64 bg-gray-900 border border-gray-800 rounded-md shadow-2xl py-1.5 z-50 text-xs text-gray-200">
              <div className="px-2.5 pb-2 pt-1 border-b border-gray-800/80">
                <div className="flex items-center justify-between text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  <span>Workspaces</span>
                  <span className="text-orange-400">{workspaces.length} total</span>
                </div>
                <div className="relative">
                  <Search className="w-3 h-3 text-gray-500 absolute left-2 top-2" />
                  <input
                    type="text"
                    value={wsSearch}
                    onChange={(e) => setWsSearch(e.target.value)}
                    placeholder="Filter workspaces..."
                    className="w-full bg-gray-950 border border-gray-800 rounded px-2 py-1 pl-7 text-[11px] text-gray-200 placeholder-gray-500 focus:outline-none focus:border-orange-500"
                    autoFocus
                  />
                </div>
              </div>

              {/* Workspaces List */}
              <div className="max-h-52 overflow-y-auto py-1">
                {filteredWorkspaces.length === 0 ? (
                  <div className="px-3 py-2 text-[11px] text-gray-500 text-center">No workspaces found</div>
                ) : (
                  filteredWorkspaces.map((ws) => {
                    const isActive = ws.id === activeWorkspaceId;
                    return (
                      <div
                        key={ws.id}
                        onClick={() => {
                          switchWorkspace(ws.id);
                          setIsWsDropdownOpen(false);
                        }}
                        className={`group flex items-center justify-between px-2.5 py-1.5 cursor-pointer hover:bg-gray-800 transition-colors ${
                          isActive ? 'bg-orange-500/10 text-orange-400 font-medium' : 'text-gray-300'
                        }`}
                      >
                        <div className="flex items-center space-x-2 truncate">
                          {isActive ? (
                            <Check className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                          ) : (
                            <div className="w-3.5 h-3.5 rounded-full border border-gray-700 shrink-0" />
                          )}
                          <div className="truncate">
                            <div className="truncate text-xs">{ws.name}</div>
                            {ws.parentId && workspaces.some((w) => w.id === ws.parentId) && (
                              <div className="text-[10px] text-gray-500 truncate max-w-[170px]">
                                ↳ under {workspaces.find((w) => w.id === ws.parentId)?.name}
                              </div>
                            )}
                            {ws.description && (
                              <div className="text-[10px] text-gray-500 truncate max-w-[170px]">{ws.description}</div>
                            )}
                          </div>
                        </div>

                        {canDeleteWorkspace(currentUser, ws) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Delete workspace "${ws.name}"?`)) {
                                deleteWorkspace(ws.id);
                              }
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 hover:text-rose-400 text-gray-500 rounded transition-all"
                            title="Delete workspace"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Create Workspace Action (admins and sub admins) */}
              {getUserPermissions().canCreateWorkspaces && (
              <div className="border-t border-gray-800/80 pt-1 px-1">
                <button
                  onClick={() => {
                    setIsWsDropdownOpen(false);
                    setWorkspaceModalOpen(true);
                  }}
                  className="w-full flex items-center space-x-1.5 px-2.5 py-1.5 text-left rounded text-orange-400 hover:bg-orange-500/10 hover:text-orange-300 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="font-medium text-xs">Add Workspace</span>
                </button>
              </div>
              )}
            </div>
          )}
        </div>

        {/* View Switcher: Requests vs Flows */}
        <div className="flex items-center bg-gray-900 border border-gray-800 rounded p-0.5 ml-2">
          <button
            onClick={() => setActiveView('requests')}
            className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs transition-colors ${
              activeView === 'requests'
                ? 'bg-gray-800 text-white font-medium shadow-xs'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <Radio className="w-3 h-3 text-orange-400" />
            <span>API</span>
          </button>
          <button
            onClick={() => setActiveView('flows')}
            className={`flex items-center space-x-1.5 px-2.5 py-1 rounded text-xs transition-colors ${
              activeView === 'flows'
                ? 'bg-orange-600 text-white font-medium shadow-xs'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <Workflow className="w-3 h-3" />
            <span>Flows</span>
            {flows.length > 0 && (
              <span className="px-1 text-[10px] bg-black/40 rounded-full font-mono">
                {flows.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Global Command Search */}
      <button
        onClick={() => setCommandPaletteOpen(true)}
        className="flex items-center space-x-2 px-3 py-1 text-xs text-gray-400 bg-gray-900 border border-gray-800 rounded-md hover:bg-gray-850 hover:text-gray-200 transition-colors w-48 sm:w-60 lg:w-72 justify-between"
      >
        <span className="flex items-center space-x-1.5 truncate">
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Search or jump to...</span>
        </span>
        <kbd className="px-1.5 py-0.5 text-[10px] bg-gray-800 text-gray-400 rounded border border-gray-700 shrink-0 hidden sm:inline-block">
          Ctrl + K
        </kbd>
      </button>

      {/* Right Controls: Quick Actions, Environments, Settings */}
      <div className="flex items-center space-x-2">
        {/* OTA Hot Update Notification (ONLY visible when an update is available!) */}
        {otaInfo?.hasUpdate && (
          <button
            onClick={() => setOtaModalOpen(true)}
            className="flex items-center space-x-1.5 px-2.5 py-1 text-xs font-semibold bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-400 text-white rounded shadow-sm transition-all animate-pulse"
            title={`New UI Hot Update v${otaInfo.latestVersion} available! Click to install.`}
          >
            <Sparkles className="w-3.5 h-3.5 text-yellow-200" />
            <span>Update v{otaInfo.latestVersion}</span>
          </button>
        )}

        {/* Environment Picker */}
        <div className="flex items-center bg-gray-900 border border-gray-800 rounded-md p-0.5">
          <select
            value={activeEnvironmentId || ''}
            onChange={(e) => setActiveEnvironmentId(e.target.value || null)}
            className="bg-transparent text-xs text-gray-300 px-2 py-1 outline-none cursor-pointer max-w-[130px] truncate"
          >
            <option value="" className="bg-gray-900 text-gray-400">
              No Environment
            </option>
            {environments.map((env) => (
              <option key={env.id} value={env.id} className="bg-gray-900 text-gray-200">
                {env.name}
              </option>
            ))}
          </select>
          <button
            title="Manage Environments & Variables"
            onClick={() => setEnvModalOpen(true)}
            className="p-1 hover:text-orange-400 text-gray-400 rounded transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Grouped Import & Export Actions */}
        <div className="flex items-center bg-gray-900 border border-gray-800 rounded-md p-0.5 shadow-xs">
          <button
            onClick={() => setImportModalOpen(true)}
            className="flex items-center space-x-1 px-2 py-1 text-xs text-gray-300 hover:text-white hover:bg-gray-800 rounded transition-colors"
            title="Import Postman Collection v2.1 or cURL"
          >
            <Upload className="w-3.5 h-3.5 text-orange-400" />
            <span className="hidden xl:inline">Import</span>
          </button>
          <div className="w-[1px] h-3 bg-gray-800 my-auto" />
          <button
            onClick={() => setExportModalOpen(true)}
            className="flex items-center space-x-1 px-2 py-1 text-xs text-gray-300 hover:text-white hover:bg-gray-800 rounded transition-colors"
            title="Export Collections to Postman v2.1 JSON"
          >
            <Download className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden xl:inline">Export</span>
          </button>
        </div>

        {/* 1-Click Sleek Theme Toggle */}
        <button
          onClick={() => {
            const nextTheme = theme === 'dark' ? 'midnight' : theme === 'midnight' ? 'light' : 'dark';
            setTheme(nextTheme);
          }}
          className="p-1.5 text-gray-400 hover:text-white bg-gray-900 border border-gray-800 hover:border-gray-700 rounded-md transition-colors"
          title={`Theme: ${theme.toUpperCase()} (Click to toggle Dark / Midnight / Light)`}
        >
          {theme === 'light' ? (
            <Sun className="w-3.5 h-3.5 text-amber-500" />
          ) : theme === 'midnight' ? (
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-blue-400" />
          )}
        </button>

        {/* Open in Web Browser Button */}
        <a
          href={typeof window !== 'undefined' && window.location.hostname !== '127.0.0.1' && window.location.hostname !== 'localhost' ? window.location.origin : 'http://127.0.0.1:39281/'}
          target="_blank"
          rel="noopener noreferrer"
          className="p-1.5 text-gray-400 hover:text-white bg-gray-900 border border-gray-800 hover:border-gray-700 rounded-md transition-colors"
          title="Open InternalAPI in your web browser (Chrome, Safari, Edge, Firefox)"
        >
          <Globe className="w-3.5 h-3.5 text-orange-400" />
        </a>

        {/* Cloud Sync & Remote Server Status Button */}
        <button
          onClick={() => setCloudSettingsOpen(true)}
          className={`p-1.5 rounded-md border transition-colors ${
            serverUrl
              ? 'bg-blue-500/10 border-blue-500/30 text-blue-400 hover:bg-blue-500/20'
              : 'bg-gray-900 border-gray-800 text-gray-400 hover:text-gray-200'
          }`}
          title={serverUrl ? `Linked to cloud: ${serverUrl}` : 'Running on local server. Click to configure cloud sync.'}
        >
          <Cloud className="w-3.5 h-3.5" />
        </button>

        {/* User Account / Sign In Pill & Dropdown */}
        {currentUser ? (
          <div className="relative" ref={userMenuRef}>
            <button
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className="flex items-center space-x-2 pl-1 pr-2.5 py-1 text-xs bg-gray-900 hover:bg-gray-850 border border-gray-800 rounded-md transition-colors"
              title={`Logged in as ${currentUser.name} (${currentUser.role})`}
            >
              <div className="w-5 h-5 rounded-full bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center font-bold text-[9px]">
                {currentUser.name
                  ? currentUser.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
                  : 'U'}
              </div>
              <span className="max-w-[100px] truncate text-gray-200 font-medium">
                {currentUser.name}
              </span>
              <span
                className={`text-[9px] px-1.5 py-0.2 rounded-full uppercase font-mono font-semibold ${
                  currentUser.role === 'admin'
                    ? 'bg-purple-500/20 text-purple-300'
                    : currentUser.role === 'sub_admin'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-blue-500/20 text-blue-300'
                } whitespace-nowrap`}
              >
                {currentUser.role.replace('_', ' ')}
              </span>
              {pendingRequestCount > 0 && (
                <span
                  className="min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center"
                  title={`${pendingRequestCount} request${pendingRequestCount === 1 ? '' : 's'} waiting for review`}
                >
                  {pendingRequestCount}
                </span>
              )}
              <ChevronDown className="w-3 h-3 text-gray-500" />
            </button>

            {isUserMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-56 bg-gray-900 border border-gray-800 rounded-lg shadow-2xl py-1 z-50 text-xs text-gray-200 animate-in fade-in duration-100">
                <div className="px-3 py-2 border-b border-gray-800">
                  <div className="font-semibold text-white truncate">{currentUser.name}</div>
                  <div className="text-[11px] text-gray-400 font-mono truncate">{currentUser.email}</div>
                  <div className="mt-1 flex items-center space-x-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="text-[10px] text-emerald-400 font-medium capitalize">
                      {currentUser.role.replace('_', ' ')} Account
                    </span>
                  </div>
                </div>

                {/* Profile Settings (All users) */}
                <button
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setProfileModalOpen(true);
                  }}
                  className="w-full flex items-center space-x-2 px-3 py-2 text-left hover:bg-gray-800 text-gray-300 hover:text-white transition-colors"
                >
                  <UserIcon className="w-3.5 h-3.5 text-orange-400" />
                  <span>Profile Settings</span>
                </button>

                {/* User Management (admins, and sub admins for their own team) */}
                {canManageUsers(currentUser) && (
                  <button
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      setTeamModalOpen(true);
                    }}
                    className="w-full flex items-center space-x-2 px-3 py-2 text-left hover:bg-gray-800 text-purple-400 hover:text-purple-300 transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{currentUser.role === 'admin' ? 'User Management (Admin)' : 'My Team Users'}</span>
                  </button>
                )}

                {/* Requests: admins review them; sub admins ask for a larger team */}
                {(currentUser.role === 'admin' || (currentUser.role === 'sub_admin' && currentUser.teamLimit != null)) && (
                  <button
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      setRequestsModalOpen(true);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-gray-800 text-gray-300 hover:text-white transition-colors"
                  >
                    <span className="flex items-center space-x-2">
                      <Inbox className="w-3.5 h-3.5 text-amber-400" />
                      <span>{currentUser.role === 'admin' ? 'Requests' : 'Request Larger Team'}</span>
                    </span>
                    {pendingRequestCount > 0 && (
                      <span className="min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                        {pendingRequestCount}
                      </span>
                    )}
                  </button>
                )}

                <button
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setCloudSettingsOpen(true);
                  }}
                  className="w-full flex items-center space-x-2 px-3 py-2 text-left hover:bg-gray-800 text-gray-300 hover:text-white transition-colors"
                >
                  <Cloud className="w-3.5 h-3.5 text-blue-400" />
                  <span>Cloud Server Settings</span>
                </button>

                <div className="border-t border-gray-800 my-1" />

                <button
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    logoutAction();
                  }}
                  className="w-full flex items-center space-x-2 px-3 py-2 text-left hover:bg-rose-500/10 text-rose-400 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        ) : !isCloudLinked() ? null : (
          <button
            onClick={() => setLoginModalOpen(true)}
            className="flex items-center space-x-1.5 px-3 py-1 text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white rounded transition-colors shadow-xs"
            title="Sign in with your team credentials"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
};
export default Navbar;

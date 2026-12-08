import React, { useState, useRef, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore } from '../../store/useAppStore.js';
import { KeyValueEditor } from './KeyValueEditor.js';
import { FormDataEditor } from './FormDataEditor.js';
import { JsonEditor } from './JsonEditor.js';
import { Play, Save, Loader2, Sparkles, Key, Terminal, Check, Copy, X, Eye, EyeOff, Clock, Folder, Code, Globe } from 'lucide-react';
import { isCurlCommand, parseCurlCommand, generateCurlCommand } from '@internalapi/shared';
import type { HttpMethod, BodyType, AuthType } from '@internalapi/shared';
import { VariableHighlightedInput } from '../common/VariableHighlightedInput.js';

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'QUERY'];

export const RequestBuilder: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<'params' | 'auth' | 'headers' | 'body' | 'prereq' | 'tests' | 'settings'>('params');
  const [isFetchingToken, setIsFetchingToken] = useState(false);
  const [curlImportNotice, setCurlImportNotice] = useState<string | null>(null);
  const [isCurlCopied, setIsCurlCopied] = useState(false);

  const {
    tabs,
    activeTabId,
    updateActiveRequest,
    sendRequest,
    cancelRequest,
    saveCurrentRequest,
    history,
    collections,
    environments,
    activeEnvironmentId,
  } = useAppStore();
  const currentTab = tabs.find((t) => t.id === activeTabId);

  // URL Auto-suggestions state
  const [isUrlSuggestionsOpen, setIsUrlSuggestionsOpen] = useState(false);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(-1);
  const urlContainerRef = useRef<HTMLDivElement>(null);

  // Password / Token visibility toggles
  const [showBearerToken, setShowBearerToken] = useState(false);
  const [showBasicPassword, setShowBasicPassword] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showClientSecret, setShowClientSecret] = useState(false);
  const [isCopiedResolvedUrl, setIsCopiedResolvedUrl] = useState(false);

  const req = currentTab?.request;

  // Close URL suggestions on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (urlContainerRef.current && !urlContainerRef.current.contains(e.target as Node)) {
        setIsUrlSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Memoized available variables across active environment and active collection
  const allAvailableVariables = useMemo(() => {
    const list: Array<{ key: string; value: string; scope: string }> = [];

    // 1. Environment variables
    const currentEnv = environments.find((e) => e.id === activeEnvironmentId);
    if (currentEnv) {
      for (const v of currentEnv.variables) {
        if (v.isEnabled !== false && v.key) {
          list.push({ key: v.key, value: v.value, scope: `Env (${currentEnv.name})` });
        }
      }
    }

    // 2. Collection variables
    const parentCol = collections.find(
      (c) => c.requests?.some((r) => r.id === req?.id) || c.id === req?.collectionId
    );
    if (parentCol) {
      if (Array.isArray(parentCol.collectionVariables)) {
        for (const cv of parentCol.collectionVariables) {
          if (cv.isEnabled !== false && cv.key) {
            list.push({
              key: cv.key,
              value: cv.currentValue || cv.value,
              scope: `Collection (${parentCol.name})`,
            });
          }
        }
      } else if (parentCol.variables) {
        for (const [k, v] of Object.entries(parentCol.variables)) {
          list.push({ key: k, value: String(v), scope: `Collection (${parentCol.name})` });
        }
      }
    }

    return list;
  }, [environments, activeEnvironmentId, collections, req?.id, req?.collectionId]);

  // Compute resolved URL preview info when URL has {{...}}
  const resolvedUrlInfo = useMemo(() => {
    if (!req?.url || !req.url.includes('{{')) return null;

    const matches = req.url.match(/\{\{([a-zA-Z0-9_.\-]+)\}\}/g);
    if (!matches || matches.length === 0) return null;

    let interpolated = req.url;
    const detectedVars: Array<{
      key: string;
      value: string;
      isResolved: boolean;
      scope?: string;
    }> = [];

    const seen = new Set<string>();
    for (const m of matches) {
      const varName = m.slice(2, -2);
      if (seen.has(varName)) continue;
      seen.add(varName);

      const matchedVar = allAvailableVariables.find((v) => v.key === varName);
      if (matchedVar) {
        detectedVars.push({
          key: varName,
          value: matchedVar.value,
          isResolved: true,
          scope: matchedVar.scope,
        });
        interpolated = interpolated.split(`{{${varName}}}`).join(matchedVar.value);
      } else {
        detectedVars.push({
          key: varName,
          value: '',
          isResolved: false,
        });
      }
    }

    return {
      url: interpolated,
      variables: detectedVars,
    };
  }, [req?.url, allAvailableVariables]);

  // Compute suggestions (History, Collections, Environment variables, Starter presets)
  const urlSuggestions = useMemo(() => {
    const query = req?.url?.trim().toLowerCase() || '';
    const list: {
      type: 'env' | 'history' | 'collection' | 'preset';
      text: string;
      label?: string;
      method?: string;
      value?: string;
    }[] = [];
    const seenUrls = new Set<string>();

    // 1. Environment & Collection variables
    for (const v of allAvailableVariables) {
      const token = `{{${v.key}}}`;
      if (!query || token.toLowerCase().includes(query) || v.key.toLowerCase().includes(query)) {
        list.push({
          type: 'env',
          text: token,
          label: v.scope ? `${v.key} (${v.scope})` : v.key,
          value: v.value,
        });
      }
    }

    // 2. Collection requests
    for (const col of collections) {
      const inspect = (reqs: any[]) => {
        for (const r of reqs) {
          if (r.url && r.url.trim() && !seenUrls.has(r.url.trim())) {
            seenUrls.add(r.url.trim());
            if (!query || r.url.toLowerCase().includes(query) || (r.name && r.name.toLowerCase().includes(query))) {
              list.push({
                type: 'collection',
                text: r.url.trim(),
                label: r.name || r.url.trim(),
                method: r.method || 'GET',
              });
            }
          }
        }
      };
      inspect(col.requests || []);
      for (const f of col.folders || []) {
        inspect(f.requests || []);
      }
    }

    // 3. History URLs
    for (const h of history) {
      if (h.request?.url && h.request.url.trim() && !seenUrls.has(h.request.url.trim())) {
        seenUrls.add(h.request.url.trim());
        if (!query || h.request.url.toLowerCase().includes(query)) {
          list.push({
            type: 'history',
            text: h.request.url.trim(),
            label: h.request.url.trim(),
            method: h.request.method || 'GET',
          });
        }
      }
    }

    // 4. Starter presets if list is small
    if (list.length < 5) {
      const presets = [
        'https://jsonplaceholder.typicode.com/todos/1',
        'http://localhost:3000/api/',
        'http://localhost:8000/api/',
        'https://httpbin.org/get',
      ];
      for (const p of presets) {
        if (!seenUrls.has(p) && (!query || p.toLowerCase().includes(query))) {
          seenUrls.add(p);
          list.push({
            type: 'preset',
            text: p,
            label: p,
          });
        }
      }
    }

    return list.slice(0, 8);
  }, [req?.url, history, collections, allAvailableVariables]);

  // Handle cURL import
  const applyCurlImport = (curlText: string) => {
    try {
      const parsed = parseCurlCommand(curlText);
      updateActiveRequest((prev) => ({
        ...prev,
        ...parsed,
        id: prev.id,
        collectionId: prev.collectionId,
        folderId: prev.folderId,
      }));
      setCurlImportNotice(`cURL imported: ${parsed.method} with ${parsed.headers?.length || 0} headers`);
      setTimeout(() => setCurlImportNotice(null), 4000);
    } catch (e: any) {
      console.error('Failed to parse cURL:', e);
    }
  };

  const handleUrlPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (isCurlCommand(pasted)) {
      e.preventDefault();
      applyCurlImport(pasted);
    }
  };

  const handleUrlChange = (value: string) => {
    if (isCurlCommand(value)) {
      applyCurlImport(value);
      return;
    }
    updateActiveRequest((prev) => ({ ...prev, url: value }));
  };

  const selectSuggestion = (s: { text: string; method?: string; type: string }) => {
    if (s.type === 'env') {
      if (req?.url?.includes('{{')) {
        const updated = req.url.replace(/\{\{[^}]*$/, s.text);
        handleUrlChange(updated);
      } else if (!req?.url || req.url.trim() === '') {
        handleUrlChange(s.text);
      } else {
        handleUrlChange(req.url + s.text);
      }
    } else {
      handleUrlChange(s.text);
      if (s.method) {
        updateActiveRequest((prev) => ({ ...prev, method: s.method as HttpMethod }));
      }
    }
    setIsUrlSuggestionsOpen(false);
    setSelectedSuggestionIndex(-1);
  };

  if (!currentTab || !req) {
    return <div className="p-8 text-center text-gray-500">No active request tab.</div>;
  }

  // Auto-sync query params into URL string
  const handleQueryParamsChange = (items: any[]) => {
    updateActiveRequest((prev) => {
      let urlBase = prev.url.split('?')[0];
      const enabled = items.filter((i) => i.isEnabled && i.key);
      let newUrl = urlBase;
      if (enabled.length > 0) {
        const search = enabled.map((i) => `${encodeURIComponent(i.key)}=${encodeURIComponent(i.value || '')}`).join('&');
        newUrl = `${urlBase}?${search}`;
      }
      return { ...prev, queryParams: items, url: newUrl };
    });
  };

  // Prettify JSON body
  const handlePrettifyJson = () => {
    try {
      if (req.bodyContent) {
        const parsed = JSON.parse(req.bodyContent);
        updateActiveRequest((prev) => ({
          ...prev,
          bodyContent: JSON.stringify(parsed, null, 2),
        }));
      }
    } catch {
      alert('Invalid JSON content');
    }
  };

  // Fetch OAuth 2.0 Token
  const handleFetchOAuthToken = async () => {
    if (!req.auth?.oauth2?.tokenUrl) {
      alert('Please enter Token URL');
      return;
    }
    setIsFetchingToken(true);
    try {
      const res = await fetch('/api/proxy/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.auth.oauth2),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Token request failed');

      updateActiveRequest((prev) => ({
        ...prev,
        auth: {
          ...prev.auth,
          oauth2: {
            ...prev.auth?.oauth2!,
            accessToken: data.access_token,
          },
        },
      }));
      alert('Access Token acquired successfully!');
    } catch (err: any) {
      alert(err.message || 'Failed to fetch OAuth token');
    } finally {
      setIsFetchingToken(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-gray-950">
      {/* Header Row: Editable Request Title & Save / Copy cURL Actions */}
      <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between gap-2 bg-gray-950/80">
        <div className="flex items-center space-x-2 flex-1 min-w-0">
          <input
            type="text"
            value={req.name ?? ''}
            onChange={(e) => {
              const newName = e.target.value;
              updateActiveRequest((prev) => ({ ...prev, name: newName }));
            }}
            placeholder="Untitled Request"
            className="bg-transparent hover:bg-gray-900 focus:bg-gray-900 border border-transparent hover:border-gray-800 focus:border-orange-500 rounded px-2 py-1 text-sm font-semibold text-gray-100 placeholder-gray-500 outline-none transition-colors w-full max-w-sm truncate"
            title="Click to rename request"
          />
          {currentTab.isDirty && (
            <span
              className="w-2 h-2 rounded-full bg-orange-500 shrink-0"
              title="Unsaved changes (Ctrl+S to save)"
            />
          )}
        </div>

        {/* Action Buttons: Save + Copy cURL */}
        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={() => saveCurrentRequest()}
            className="flex items-center space-x-1 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs px-3 py-1.5 rounded border border-gray-700 transition-colors"
            title="Save Request (Ctrl+S)"
          >
            <Save className="w-3.5 h-3.5 text-orange-400" />
            <span>Save</span>
          </button>

          <button
            onClick={() => {
              const curl = generateCurlCommand(req);
              navigator.clipboard.writeText(curl);
              setIsCurlCopied(true);
              setTimeout(() => setIsCurlCopied(false), 2000);
            }}
            className={`flex items-center space-x-1 text-xs px-3 py-1.5 rounded border transition-colors ${
              isCurlCopied
                ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                : 'bg-gray-800 hover:bg-gray-700 text-gray-200 border-gray-700'
            }`}
            title="Generate and copy as executable cURL command"
          >
            {isCurlCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-gray-400" />}
            <span>{isCurlCopied ? 'Copied!' : 'Copy cURL'}</span>
          </button>
        </div>
      </div>

      {/* URL Execution Bar: Method + URL + Send (Unified Postman-style bar) */}
      <div className="p-3 border-b border-gray-800 flex flex-col gap-2 relative" ref={urlContainerRef}>
        <div className="flex items-center space-x-2">
          <div className="flex flex-1 min-w-0 rounded-lg bg-gray-900 border border-gray-700 focus-within:border-orange-500 transition-colors overflow-visible relative p-1 items-center">
            {/* Postman-Style Method Selector Badge */}
            <select
              value={req.method}
              onChange={(e) =>
                updateActiveRequest((prev) => ({ ...prev, method: e.target.value as HttpMethod }))
              }
              className={`bg-gray-800 hover:bg-gray-700 border border-gray-700 font-bold text-xs px-2.5 py-1.5 rounded-md outline-none cursor-pointer shrink-0 transition-colors my-0.5 ml-0.5 ${
                req.method === 'GET'
                  ? 'text-emerald-400'
                  : req.method === 'POST'
                  ? 'text-amber-400'
                  : req.method === 'PUT'
                  ? 'text-blue-400'
                  : req.method === 'DELETE'
                  ? 'text-rose-400'
                  : req.method === 'PATCH'
                  ? 'text-purple-400'
                  : req.method === 'QUERY'
                  ? 'text-cyan-400'
                  : 'text-gray-300'
              }`}
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m} className="bg-gray-900 text-gray-200 font-bold">
                  {m}
                </option>
              ))}
            </select>

            {/* URL Input with Variable Highlighting & Suggestions */}
            <VariableHighlightedInput
              placeholder="Enter request URL or paste cURL command here..."
              value={req.url}
              variables={allAvailableVariables}
              onFocus={() => setIsUrlSuggestionsOpen(true)}
              onChange={(val) => {
                handleUrlChange(val);
                setIsUrlSuggestionsOpen(true);
                setSelectedSuggestionIndex(-1);
              }}
              onPaste={handleUrlPaste}
              onKeyDown={(e) => {
                if (isUrlSuggestionsOpen && urlSuggestions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedSuggestionIndex((prev) => (prev + 1) % urlSuggestions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedSuggestionIndex((prev) => (prev - 1 + urlSuggestions.length) % urlSuggestions.length);
                    return;
                  }
                  if (e.key === 'Enter' && selectedSuggestionIndex >= 0) {
                    e.preventDefault();
                    selectSuggestion(urlSuggestions[selectedSuggestionIndex]);
                    return;
                  }
                  if (e.key === 'Escape') {
                    setIsUrlSuggestionsOpen(false);
                    return;
                  }
                }

                if (e.key === 'Enter' && req.url?.trim()) {
                  setIsUrlSuggestionsOpen(false);
                  sendRequest();
                }
              }}
              containerClassName="flex-1 min-w-0"
              paddingClasses="px-3 py-1.5"
              typographyClasses="font-mono text-xs leading-normal"
            />

            {/* Clean Integrated cURL Button */}
            <button
              onClick={async () => {
                try {
                  const text = await navigator.clipboard.readText();
                  if (text && isCurlCommand(text)) {
                    applyCurlImport(text);
                    return;
                  }
                } catch {}
                const promptCurl = prompt('Paste your cURL command here:');
                if (promptCurl && isCurlCommand(promptCurl)) {
                  applyCurlImport(promptCurl);
                } else if (promptCurl) {
                  alert('Input does not start with curl');
                }
              }}
              className="flex items-center space-x-1 px-2.5 py-1 text-gray-400 hover:text-orange-400 hover:bg-gray-800 rounded transition-colors shrink-0 my-1 mr-1"
              title="Import or paste cURL command"
            >
              <Terminal className="w-3.5 h-3.5 text-orange-400" />
              <span className="text-[11px] font-medium hidden sm:inline">cURL</span>
            </button>
          </div>

          {/* Send / Cancel Button */}
          {currentTab.isLoading ? (
            <button
              onClick={() => cancelRequest(currentTab.id)}
              className="flex items-center justify-center space-x-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold px-4 py-2 rounded-md transition-all shrink-0 shadow-sm min-w-[76px] animate-pulse"
              title="Cancel ongoing request"
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              onClick={() => {
                if (req.url?.trim()) {
                  sendRequest();
                }
              }}
              disabled={!req.url?.trim()}
              className="flex items-center justify-center space-x-1.5 bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-orange-600 text-white text-xs font-semibold px-5 py-2 rounded-md transition-colors shrink-0 shadow-sm min-w-[76px]"
              title={!req.url?.trim() ? 'Enter a URL to send request' : 'Send Request (Ctrl+Enter)'}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Send</span>
            </button>
          )}
        </div>

        {/* Resolved URL Preview Strip (shown when URL contains {{variables}}) */}
        {resolvedUrlInfo && (
          <div className="px-3 py-1.5 bg-gray-900/90 border border-gray-800 rounded-lg flex items-center justify-between text-xs font-mono animate-fadeIn">
            <div className="flex items-center space-x-2 min-w-0 flex-1 mr-2">
              <span className="text-orange-400 font-semibold flex items-center gap-1.5 shrink-0 text-[11px]">
                <Sparkles className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span>Resolved URL:</span>
              </span>
              <span className="text-gray-200 select-all truncate text-[11px]" title={resolvedUrlInfo.url}>
                {resolvedUrlInfo.url}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(resolvedUrlInfo.url);
                  setIsCopiedResolvedUrl(true);
                  setTimeout(() => setIsCopiedResolvedUrl(false), 2000);
                }}
                className="text-gray-400 hover:text-white p-1 rounded hover:bg-gray-800 shrink-0 transition-colors"
                title="Copy resolved URL to clipboard"
              >
                {isCopiedResolvedUrl ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </div>

            <div className="flex items-center space-x-1.5 shrink-0 overflow-x-auto no-scrollbar">
              {resolvedUrlInfo.variables.map((v) => (
                <span
                  key={v.key}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                    v.isResolved
                      ? 'bg-orange-500/10 text-orange-300 border-orange-500/30'
                      : 'bg-rose-500/10 text-rose-300 border-rose-500/30 font-semibold'
                  }`}
                  title={
                    v.isResolved
                      ? `${v.key} = "${v.value}" (${v.scope})`
                      : `Unresolved variable: {{${v.key}}}`
                  }
                >
                  {v.isResolved ? `${v.key}: ${v.value}` : `{{${v.key}}}: unresolved`}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* URL Auto-Suggestions Dropdown (Postman-style) - Rendered as Portal */}
        {isUrlSuggestionsOpen && urlSuggestions.length > 0 && urlContainerRef.current && createPortal(
          <div
            className="fixed bg-gray-900 border border-gray-700 rounded-lg shadow-2xl z-50 overflow-hidden divide-y divide-gray-800 max-h-72 overflow-y-auto animate-fadeIn"
            style={{
              top: `${(urlContainerRef.current?.getBoundingClientRect().bottom || 0) + 8}px`,
              left: `${(urlContainerRef.current?.getBoundingClientRect().left || 0) + 12}px`,
              right: `${(window.innerWidth - (urlContainerRef.current?.getBoundingClientRect().right || 0)) + 12}px`,
              maxWidth: `${(urlContainerRef.current?.getBoundingClientRect().width || 0) - 112}px`,
            }}
          >
            <div className="px-3 py-1.5 bg-gray-950 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-gray-400 select-none">
              <span>Suggestions, History & Environment Variables</span>
              <span className="text-gray-500 font-mono">Use ↑ ↓ and Enter</span>
            </div>
            {urlSuggestions.map((s, idx) => {
              const isSelected = idx === selectedSuggestionIndex;
              return (
                <div
                  key={idx}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectSuggestion(s);
                  }}
                  className={`px-3 py-2 flex items-center justify-between cursor-pointer text-xs transition-colors ${
                    isSelected ? 'bg-orange-600/20 text-orange-300 font-medium' : 'hover:bg-gray-800 text-gray-300'
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    {s.type === 'env' && <Code className="w-3.5 h-3.5 text-purple-400 shrink-0" />}
                    {s.type === 'history' && <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />}
                    {s.type === 'collection' && <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    {s.type === 'preset' && <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}

                    {s.method && (
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded font-mono shrink-0 ${
                          s.method === 'GET'
                            ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60'
                            : s.method === 'POST'
                            ? 'bg-amber-950/80 text-amber-400 border border-amber-800/60'
                            : 'bg-blue-950/80 text-blue-400 border border-blue-800/60'
                        }`}
                      >
                        {s.method}
                      </span>
                    )}

                    <div className="truncate">
                      <span className="font-mono text-gray-200">{s.text}</span>
                      {s.label && s.label !== s.text && (
                        <span className="text-gray-500 text-[11px] ml-2">({s.label})</span>
                      )}
                    </div>
                  </div>

                  {s.value && (
                    <span className="text-[10px] font-mono text-gray-400 max-w-[140px] truncate ml-3 shrink-0">
                      = {s.value}
                    </span>
                  )}
                </div>
              );
            })}
          </div>,
          document.body
        )}

        {/* Send / Cancel Button */}
        {currentTab.isLoading ? (
          <button
            onClick={() => cancelRequest(currentTab.id)}
            className="flex items-center justify-center space-x-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold px-4 py-2 rounded-md transition-all shrink-0 shadow-sm min-w-[76px] animate-pulse"
            title="Cancel ongoing request"
          >
            <X className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Cancel</span>
          </button>
        ) : (
          <button
            onClick={() => {
              if (req.url?.trim()) {
                sendRequest();
              }
            }}
            disabled={!req.url?.trim()}
            className="flex items-center justify-center space-x-1.5 bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-orange-600 text-white text-xs font-semibold px-5 py-2 rounded-md transition-colors shrink-0 shadow-sm min-w-[76px]"
            title={!req.url?.trim() ? 'Enter a URL to send request' : 'Send Request (Ctrl+Enter)'}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Send</span>
          </button>
        )}
      </div>

      {/* Auto-imported cURL Notice Banner */}
      {curlImportNotice && (
        <div className="bg-emerald-950/70 border-b border-emerald-800/80 px-4 py-2 flex items-center space-x-2 text-xs text-emerald-300 animate-fadeIn">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{curlImportNotice}</span>
        </div>
      )}

      {/* Sub Tabs Bar */}
      <div className="flex border-b border-gray-800 text-xs font-medium text-gray-400 px-3 bg-gray-950">
        {[
          { key: 'params', label: `Params ${req.queryParams?.filter((p) => p.isEnabled && p.key).length ? `(${req.queryParams.filter((p) => p.isEnabled && p.key).length})` : ''}` },
          { key: 'auth', label: `Auth ${req.auth?.type !== 'none' ? '•' : ''}` },
          { key: 'headers', label: `Headers ${req.headers?.filter((h) => h.isEnabled && h.key).length ? `(${req.headers.filter((h) => h.isEnabled && h.key).length})` : ''}` },
          { key: 'body', label: `Body ${req.bodyType !== 'none' ? '•' : ''}` },
          { key: 'prereq', label: `Pre-req ${req.preScript ? '•' : ''}` },
          { key: 'tests', label: `Tests ${req.postScript ? '•' : ''}` },
          { key: 'settings', label: 'Settings' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveSubTab(tab.key as any)}
            className={`py-2 px-3 border-b-2 transition-colors ${
              activeSubTab === tab.key
                ? 'border-orange-500 text-orange-500'
                : 'border-transparent hover:text-gray-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sub Tab Content */}
      <div className="flex-1 overflow-y-auto">
        {activeSubTab === 'params' && (
          <div className="p-3">
            <h3 className="text-xs font-semibold text-gray-400 mb-2">Query Parameters</h3>
            <KeyValueEditor
              items={req.queryParams || []}
              onChange={handleQueryParamsChange}
              keyPlaceholder="Parameter"
              valuePlaceholder="Value"
            />
          </div>
        )}

        {activeSubTab === 'auth' && (
          <div className="p-4 space-y-4 max-w-lg text-xs">
            <div>
              <label className="block text-gray-400 mb-1 font-medium">Type</label>
              <select
                value={req.auth?.type || (req.collectionId ? 'inherit' : 'none')}
                onChange={(e) =>
                  updateActiveRequest((prev) => ({
                    ...prev,
                    auth: { ...prev.auth, type: e.target.value as AuthType },
                  }))
                }
                className="bg-gray-900 border border-gray-700 rounded px-2.5 py-1.5 text-gray-200 outline-none w-full"
              >
                <option value="inherit">Inherit auth from parent</option>
                <option value="none">No Auth</option>
                <option value="bearer">Bearer Token</option>
                <option value="basic">Basic Auth</option>
                <option value="apikey">API Key</option>
                <option value="oauth2">OAuth 2.0 (Client Credentials)</option>
                <option value="custom">Custom Header</option>
              </select>
            </div>

            {(!req.auth?.type || req.auth.type === 'inherit') && (
              <div className="p-3 bg-gray-900/80 border border-gray-800 rounded-lg text-gray-300">
                <div className="flex items-center space-x-2 text-orange-400 font-medium mb-1">
                  <Folder className="w-4 h-4 shrink-0" />
                  <span>Inherit Authorization from Parent</span>
                </div>
                {req.collectionId ? (
                  <p className="text-gray-400 leading-relaxed">
                    This request inherits its authorization from collection{' '}
                    <strong className="text-white">
                      {collections.find((c) => c.id === req.collectionId)?.name || 'Parent Collection'}
                    </strong>{' '}
                    ({collections.find((c) => c.id === req.collectionId)?.auth?.type || 'No Auth'}).
                  </p>
                ) : (
                  <p className="text-gray-400 leading-relaxed">
                    This request is not assigned to a collection yet. Assign or save this request to a collection to inherit its authorization.
                  </p>
                )}
              </div>
            )}

            {req.auth?.type === 'bearer' && (
              <div>
                <label className="block text-gray-400 mb-1 text-xs">Token</label>
                <div className="relative flex items-center">
                  <VariableHighlightedInput
                    type={showBearerToken ? 'text' : 'password'}
                    placeholder="Bearer token or {{token}}"
                    value={req.auth.bearer?.token || ''}
                    variables={allAvailableVariables}
                    onChange={(val) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        auth: {
                          ...prev.auth,
                          bearer: { token: val },
                        },
                      }))
                    }
                    containerClassName="w-full"
                    inputClassName="bg-gray-900 border border-gray-700 rounded pr-10 text-gray-100 font-mono outline-none focus:border-orange-500 text-xs"
                    paddingClasses="px-3 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => setShowBearerToken(!showBearerToken)}
                    className="absolute right-2 text-gray-400 hover:text-orange-400 p-1 rounded transition-colors z-10"
                    title={showBearerToken ? 'Hide token' : 'Show token'}
                  >
                    {showBearerToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}

            {req.auth?.type === 'basic' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Username</label>
                  <VariableHighlightedInput
                    placeholder="Username or {{username}}"
                    value={req.auth.basic?.username || ''}
                    variables={allAvailableVariables}
                    onChange={(val) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        auth: {
                          ...prev.auth,
                          basic: { username: val, password: prev.auth.basic?.password || '' },
                        },
                      }))
                    }
                    containerClassName="w-full"
                    inputClassName="bg-gray-900 border border-gray-700 rounded text-gray-100 outline-none text-xs focus:border-orange-500"
                    paddingClasses="px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Password</label>
                  <div className="relative flex items-center">
                    <input
                      type={showBasicPassword ? 'text' : 'password'}
                      value={req.auth.basic?.password || ''}
                      onChange={(e) =>
                        updateActiveRequest((prev) => ({
                          ...prev,
                          auth: {
                            ...prev.auth,
                            basic: { username: prev.auth.basic?.username || '', password: e.target.value },
                          },
                        }))
                      }
                      className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-1.5 pr-10 text-gray-100 outline-none text-xs focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBasicPassword(!showBasicPassword)}
                      className="absolute right-2 text-gray-400 hover:text-orange-400 p-1 rounded transition-colors"
                      title={showBasicPassword ? 'Hide password' : 'Show password'}
                    >
                      {showBasicPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {req.auth?.type === 'apikey' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Key</label>
                  <VariableHighlightedInput
                    placeholder="X-API-Key"
                    value={req.auth.apiKey?.key || ''}
                    variables={allAvailableVariables}
                    onChange={(val) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        auth: {
                          ...prev.auth,
                          apiKey: {
                            key: val,
                            value: prev.auth.apiKey?.value || '',
                            addTo: prev.auth.apiKey?.addTo || 'header',
                          },
                        },
                      }))
                    }
                    containerClassName="w-full"
                    inputClassName="bg-gray-900 border border-gray-700 rounded text-gray-100 outline-none text-xs focus:border-orange-500"
                    paddingClasses="px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Value</label>
                  <div className="relative flex items-center">
                    <VariableHighlightedInput
                      type={showApiKey ? 'text' : 'password'}
                      placeholder="api_key_secret_value or {{api_key}}"
                      value={req.auth.apiKey?.value || ''}
                      variables={allAvailableVariables}
                      onChange={(val) =>
                        updateActiveRequest((prev) => ({
                          ...prev,
                          auth: {
                            ...prev.auth,
                            apiKey: {
                              key: prev.auth.apiKey?.key || '',
                              value: val,
                              addTo: prev.auth.apiKey?.addTo || 'header',
                            },
                          },
                        }))
                      }
                      containerClassName="w-full"
                      inputClassName="bg-gray-900 border border-gray-700 rounded pr-10 text-gray-100 font-mono outline-none text-xs focus:border-orange-500"
                      paddingClasses="px-3 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-2 text-gray-400 hover:text-orange-400 p-1 rounded transition-colors z-10"
                      title={showApiKey ? 'Hide secret value' : 'Show secret value'}
                    >
                      {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Add To</label>
                  <select
                    value={req.auth.apiKey?.addTo || 'header'}
                    onChange={(e) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        auth: {
                          ...prev.auth,
                          apiKey: {
                            key: prev.auth.apiKey?.key || '',
                            value: prev.auth.apiKey?.value || '',
                            addTo: e.target.value as 'header' | 'query',
                          },
                        },
                      }))
                    }
                    className="w-full bg-gray-900 border border-gray-700 rounded px-2.5 py-1.5 text-gray-200 outline-none text-xs"
                  >
                    <option value="header">Header</option>
                    <option value="query">Query Params</option>
                  </select>
                </div>
              </div>
            )}

            {req.auth?.type === 'oauth2' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Token URL</label>
                  <input
                    type="text"
                    placeholder="https://auth.company.com/oauth/token"
                    value={req.auth.oauth2?.tokenUrl || ''}
                    onChange={(e) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        auth: {
                          ...prev.auth,
                          oauth2: {
                            ...prev.auth.oauth2!,
                            tokenUrl: e.target.value,
                            grantType: 'client_credentials',
                          },
                        },
                      }))
                    }
                    className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-1.5 text-gray-100 outline-none text-xs focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Client ID</label>
                  <input
                    type="text"
                    value={req.auth.oauth2?.clientId || ''}
                    onChange={(e) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        auth: {
                          ...prev.auth,
                          oauth2: { ...prev.auth.oauth2!, clientId: e.target.value },
                        },
                      }))
                    }
                    className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-1.5 text-gray-100 outline-none text-xs focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1 text-xs">Client Secret</label>
                  <div className="relative flex items-center">
                    <input
                      type={showClientSecret ? 'text' : 'password'}
                      value={req.auth.oauth2?.clientSecret || ''}
                      onChange={(e) =>
                        updateActiveRequest((prev) => ({
                          ...prev,
                          auth: {
                            ...prev.auth,
                            oauth2: { ...prev.auth.oauth2!, clientSecret: e.target.value },
                          },
                        }))
                      }
                      className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-1.5 pr-10 text-gray-100 outline-none text-xs focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowClientSecret(!showClientSecret)}
                      className="absolute right-2 text-gray-400 hover:text-orange-400 p-1 rounded transition-colors"
                      title={showClientSecret ? 'Hide secret' : 'Show secret'}
                    >
                      {showClientSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Scope (Optional)</label>
                  <input
                    type="text"
                    value={req.auth.oauth2?.scope || ''}
                    onChange={(e) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        auth: {
                          ...prev.auth,
                          oauth2: { ...prev.auth.oauth2!, scope: e.target.value },
                        },
                      }))
                    }
                    className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-1.5 text-gray-100 outline-none"
                  />
                </div>
                <div className="pt-2">
                  <button
                    onClick={handleFetchOAuthToken}
                    disabled={isFetchingToken}
                    className="flex items-center space-x-1.5 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white px-3 py-1.5 rounded font-medium"
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>{isFetchingToken ? 'Acquiring...' : 'Get New Access Token'}</span>
                  </button>
                </div>
                {req.auth.oauth2?.accessToken && (
                  <div className="p-2 bg-emerald-950/40 border border-emerald-800/60 rounded text-[11px] text-emerald-300">
                    Active Access Token available and attached.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeSubTab === 'headers' && (
          <div className="p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-gray-300">Request Headers</h3>
                <p className="text-[11px] text-gray-500">Headers sent with your HTTP request</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const currentHeaders = req.headers || [];
                  const existingKeys = new Set(currentHeaders.map((h) => h.key.trim().toLowerCase()));
                  const toAdd: any[] = [];
                  if (!existingKeys.has('user-agent')) {
                    toAdd.push({ id: `h-${Date.now()}-1`, key: 'User-Agent', value: 'PostmanRuntime/7.39.0', isEnabled: true });
                  }
                  if (!existingKeys.has('accept')) {
                    toAdd.push({ id: `h-${Date.now()}-2`, key: 'Accept', value: '*/*', isEnabled: true });
                  }
                  if (!existingKeys.has('accept-encoding')) {
                    toAdd.push({ id: `h-${Date.now()}-3`, key: 'Accept-Encoding', value: 'gzip, deflate, br', isEnabled: true });
                  }
                  if (!existingKeys.has('connection')) {
                    toAdd.push({ id: `h-${Date.now()}-4`, key: 'Connection', value: 'keep-alive', isEnabled: true });
                  }
                  if (req.bodyType === 'json' && !existingKeys.has('content-type')) {
                    toAdd.push({ id: `h-${Date.now()}-5`, key: 'Content-Type', value: 'application/json', isEnabled: true });
                  }
                  updateActiveRequest((prev) => ({
                    ...prev,
                    headers: [...currentHeaders.filter((h) => h.key || h.value), ...toAdd],
                  }));
                }}
                className="px-2.5 py-1 text-[11px] font-medium text-orange-400 hover:text-orange-300 bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/20 rounded transition-colors"
                title="Add Postman standard default headers (User-Agent, Accept, Accept-Encoding, Connection)"
              >
                + Add Postman Default Headers
              </button>
            </div>
            <KeyValueEditor
              items={req.headers || []}
              onChange={(items) => updateActiveRequest((prev) => ({ ...prev, headers: items }))}
              keyPlaceholder="Header"
              valuePlaceholder="Value"
              isHeaderEditor={true}
            />
          </div>
        )}

        {activeSubTab === 'body' && (
          <div className="p-3 flex flex-col h-full bg-gray-950/40">
            {/* Body Type Segmented Bar */}
            <div className="flex items-center justify-between mb-3 text-xs flex-wrap gap-2">
              <div className="flex items-center space-x-1 p-0.5 bg-gray-900/90 border border-gray-800 rounded-lg shadow-xs">
                {(['none', 'json', 'raw', 'form-data', 'x-www-form-urlencoded', 'graphql'] as BodyType[]).map((type) => {
                  const isSelected = req.bodyType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => updateActiveRequest((prev) => ({ ...prev, bodyType: type }))}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all flex items-center space-x-1.5 ${
                        isSelected
                          ? 'bg-orange-500/15 text-orange-400 border border-orange-500/30 shadow-xs'
                          : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50 border border-transparent'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full transition-all ${
                          isSelected ? 'bg-orange-400 scale-100' : 'bg-transparent border border-gray-600 scale-75'
                        }`}
                      />
                      <span>{type}</span>
                    </button>
                  );
                })}
              </div>

              {req.bodyType === 'json' && (
                <button
                  onClick={handlePrettifyJson}
                  className="flex items-center space-x-1.5 text-orange-400 hover:text-orange-300 text-xs px-2.5 py-1 rounded-md bg-gray-900 hover:bg-gray-850 border border-gray-800 transition-colors shadow-xs"
                  title="Format and prettify JSON payload"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Prettify JSON</span>
                </button>
              )}
            </div>

            {/* Body Editors */}
            {req.bodyType === 'none' && (
              <div className="text-center py-12 text-xs text-gray-500">
                This request does not have a body.
              </div>
            )}

            {req.bodyType === 'json' && (
              <div className="flex-1 min-h-[220px]">
                <JsonEditor
                  value={req.bodyContent || ''}
                  onChange={(val) => updateActiveRequest((prev) => ({ ...prev, bodyContent: val }))}
                  placeholder={'{\n  "key": "value"\n}'}
                  className="min-h-[240px] h-full"
                />
              </div>
            )}

            {req.bodyType === 'raw' && (
              <div className="flex-1 min-h-[220px]">
                <textarea
                  value={req.bodyContent || ''}
                  onChange={(e) => updateActiveRequest((prev) => ({ ...prev, bodyContent: e.target.value }))}
                  placeholder="Raw text content"
                  className="w-full h-full min-h-[220px] bg-gray-900 border border-gray-800 rounded p-3 text-xs text-gray-100 font-mono outline-none focus:border-gray-700 resize-y"
                />
              </div>
            )}

            {req.bodyType === 'form-data' && (
              <div className="flex-1 overflow-y-auto">
                <FormDataEditor
                  items={req.bodyFormData || []}
                  onChange={(items) =>
                    updateActiveRequest((prev) => ({ ...prev, bodyFormData: items }))
                  }
                />
              </div>
            )}

            {req.bodyType === 'x-www-form-urlencoded' && (
              <div className="flex-1 overflow-y-auto">
                <KeyValueEditor
                  items={req.bodyUrlEncoded || []}
                  onChange={(items) =>
                    updateActiveRequest((prev) => ({ ...prev, bodyUrlEncoded: items }))
                  }
                  keyPlaceholder="Parameter"
                  valuePlaceholder="Value"
                />
              </div>
            )}

            {req.bodyType === 'graphql' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-400 mb-1">Query</label>
                  <textarea
                    rows={8}
                    value={req.bodyGraphQL?.query || ''}
                    onChange={(e) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        bodyGraphQL: { ...prev.bodyGraphQL, query: e.target.value },
                      }))
                    }
                    placeholder="query {\n  user {\n    id\n    name\n  }\n}"
                    className="w-full bg-gray-900 border border-gray-800 rounded p-3 text-xs text-gray-100 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-400 mb-1">GraphQL Variables (JSON)</label>
                  <textarea
                    rows={3}
                    value={req.bodyGraphQL?.variables || ''}
                    onChange={(e) =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        bodyGraphQL: { ...prev.bodyGraphQL, query: prev.bodyGraphQL?.query || '', variables: e.target.value },
                      }))
                    }
                    placeholder='{ "limit": 10 }'
                    className="w-full bg-gray-900 border border-gray-800 rounded p-3 text-xs text-gray-100 font-mono outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {activeSubTab === 'prereq' && (
          <div className="flex h-full min-h-[300px]">
            {/* Editor Area */}
            <div className="flex-1 p-3 flex flex-col">
              <div className="text-[11px] text-gray-400 mb-1 flex items-center justify-between">
                <span>Pre-request Script (JavaScript executed before request is sent)</span>
                <span className="text-gray-500 font-mono">pm.environment.*</span>
              </div>
              <textarea
                value={req.preScript || ''}
                onChange={(e) => updateActiveRequest((prev) => ({ ...prev, preScript: e.target.value }))}
                placeholder="// Execute JavaScript before sending the request&#10;pm.environment.set('timestamp', Date.now());"
                className="flex-1 min-h-[250px] bg-gray-900 border border-gray-800 rounded p-3 text-xs text-emerald-300 font-mono outline-none focus:border-gray-700 resize-none leading-relaxed"
              />
            </div>

            {/* Snippets Sidebar */}
            <div className="w-56 border-l border-gray-800/80 p-3 bg-gray-950/50 select-none">
              <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Snippets
              </div>
              <div className="space-y-1 text-xs">
                {[
                  {
                    label: 'Set an environment variable',
                    code: 'pm.environment.set("variable_key", "variable_value");\n',
                  },
                  {
                    label: 'Get an environment variable',
                    code: 'const val = pm.environment.get("variable_key");\n',
                  },
                  {
                    label: 'Clear an environment variable',
                    code: 'pm.environment.unset("variable_key");\n',
                  },
                ].map((snip, i) => (
                  <button
                    key={i}
                    onClick={() =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        preScript: (prev.preScript || '') + (prev.preScript ? '\n' : '') + snip.code,
                      }))
                    }
                    className="w-full text-left p-1.5 rounded hover:bg-gray-800 text-orange-400 hover:text-orange-300 transition-colors text-[11px] truncate block"
                  >
                    {snip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeSubTab === 'tests' && (
          <div className="flex h-full min-h-[300px]">
            {/* Editor Area */}
            <div className="flex-1 p-3 flex flex-col">
              <div className="text-[11px] text-gray-400 mb-1 flex items-center justify-between">
                <span>Post-response Test Script (Assertions & Variable Extraction)</span>
                <span className="text-gray-500 font-mono">pm.test, pm.expect, pm.response</span>
              </div>
              <textarea
                value={req.postScript || ''}
                onChange={(e) => updateActiveRequest((prev) => ({ ...prev, postScript: e.target.value }))}
                placeholder="// Write tests with assertions&#10;pm.test('Status code is 200', function () {&#10;    pm.response.to.have.status(200);&#10;});"
                className="flex-1 min-h-[250px] bg-gray-900 border border-gray-800 rounded p-3 text-xs text-sky-300 font-mono outline-none focus:border-gray-700 resize-none leading-relaxed"
              />
            </div>

            {/* Snippets Sidebar */}
            <div className="w-56 border-l border-gray-800/80 p-3 bg-gray-950/50 select-none">
              <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Snippets
              </div>
              <div className="space-y-1 text-xs">
                {[
                  {
                    label: 'Status code: Code is 200',
                    code: 'pm.test("Status code is 200", function () {\n    pm.response.to.have.status(200);\n});\n',
                  },
                  {
                    label: 'Response body: JSON value check',
                    code: 'pm.test("Response body check", function () {\n    const jsonData = pm.response.json();\n    pm.expect(jsonData).to.have.property("data");\n});\n',
                  },
                  {
                    label: 'Response time is less than 200ms',
                    code: 'pm.test("Response time is less than 200ms", function () {\n    pm.expect(pm.response.responseTime).to.be.below(200);\n});\n',
                  },
                  {
                    label: 'Set env variable from JSON response',
                    code: 'const data = pm.response.json();\npm.environment.set("token", data.token || "value");\n',
                  },
                ].map((snip, i) => (
                  <button
                    key={i}
                    onClick={() =>
                      updateActiveRequest((prev) => ({
                        ...prev,
                        postScript: (prev.postScript || '') + (prev.postScript ? '\n' : '') + snip.code,
                      }))
                    }
                    className="w-full text-left p-1.5 rounded hover:bg-gray-800 text-orange-400 hover:text-orange-300 transition-colors text-[11px] truncate block"
                  >
                    {snip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeSubTab === 'settings' && (
          <div className="p-4 space-y-4 max-w-md text-xs">
            <div>
              <label className="block text-gray-400 mb-1">Request Timeout (ms)</label>
              <input
                type="number"
                value={req.settings?.timeoutMs ?? 30000}
                onChange={(e) =>
                  updateActiveRequest((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, timeoutMs: parseInt(e.target.value, 10) || 30000 },
                  }))
                }
                className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-1.5 text-gray-100 outline-none"
              />
            </div>
            <label className="flex items-center space-x-2 text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={req.settings?.followRedirects ?? true}
                onChange={(e) =>
                  updateActiveRequest((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, followRedirects: e.target.checked },
                  }))
                }
                className="rounded bg-gray-800 border-gray-700 text-orange-500 focus:ring-0"
              />
              <span>Follow HTTP Redirects</span>
            </label>
            <label className="flex items-center space-x-2 text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={req.settings?.verifySsl ?? true}
                onChange={(e) =>
                  updateActiveRequest((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, verifySsl: e.target.checked },
                  }))
                }
                className="rounded bg-gray-800 border-gray-700 text-orange-500 focus:ring-0"
              />
              <span>Verify SSL / TLS Certificates (Turn off for self-signed certs)</span>
            </label>
          </div>
        )}
      </div>
    </div>
  );
};


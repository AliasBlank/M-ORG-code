import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Eye, Pencil, Trash2, UserPlus, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Project, ProjectMember } from '@/Interfaces';
import { getAppBaseUrl } from '@/c3Action';

interface ShareProjectModalProps {
  project: Project;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}

interface SearchUser {
  id: string;
  username: string;
  displayName: string;
}

const api = axios.create({ withCredentials: true });

export default function ShareProjectModal({ project, open, onOpenChange, onChanged }: ShareProjectModalProps) {
  const base = getAppBaseUrl();
  const [owner, setOwner] = useState<ProjectMember | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [myAccess, setMyAccess] = useState<'owner' | 'edit' | 'view'>(project.accessRole || 'owner');
  const [loading, setLoading] = useState(false);

  const [usernameInput, setUsernameInput] = useState('');
  const [role, setRole] = useState<'view' | 'edit'>('view');
  const [suggestions, setSuggestions] = useState<SearchUser[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{
        owner: ProjectMember | null;
        members: ProjectMember[];
        myAccess: 'owner' | 'edit' | 'view';
      }>(`${base}/api/projects/${project.id}/members`);
      setOwner(res.data.owner);
      setMembers(res.data.members || []);
      setMyAccess(res.data.myAccess);
    } catch (err) {
      const msg = axios.isAxiosError(err) ? (err.response?.data as { message?: string })?.message : null;
      setError(msg || 'Could not load project collaborators.');
    } finally {
      setLoading(false);
    }
  }, [base, project.id]);

  useEffect(() => {
    if (open) {
      setNotice(null);
      setError(null);
      void loadMembers();
    }
  }, [open, loadMembers]);

  useEffect(() => {
    if (!open || myAccess !== 'owner') return;
    const timer = window.setTimeout(async () => {
      try {
        const q = usernameInput.trim().replace(/^@/, '');
        const res = await api.get<{ users: SearchUser[] }>(`${base}/api/users/search`, { params: { q } });
        const memberIds = new Set(members.map((m) => m.userId));
        setSuggestions((res.data.users || []).filter((u) => !memberIds.has(u.id)));
      } catch {
        setSuggestions([]);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, myAccess, usernameInput, members, base]);

  if (!open) return null;

  const isOwner = myAccess === 'owner';

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = usernameInput.trim().replace(/^@/, '');
    if (!clean) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.post(`${base}/api/projects/${project.id}/members`, { username: clean, role });
      setUsernameInput('');
      setNotice(`Shared with @${clean} (${role === 'edit' ? 'Can edit' : 'View only'}).`);
      await loadMembers();
      onChanged?.();
    } catch (err) {
      const msg = axios.isAxiosError(err) ? (err.response?.data as { message?: string })?.message : null;
      setError(msg || 'Could not share project.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (memberId: string, nextRole: 'view' | 'edit') => {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`${base}/api/projects/${project.id}/members/${memberId}`, { role: nextRole });
      setMembers((prev) => prev.map((m) => (m.userId === memberId ? { ...m, role: nextRole } : m)));
      onChanged?.();
    } catch (err) {
      const msg = axios.isAxiosError(err) ? (err.response?.data as { message?: string })?.message : null;
      setError(msg || 'Could not update permission.');
    }
  };

  const handleRemove = async (member: ProjectMember) => {
    setError(null);
    setNotice(null);
    try {
      await api.delete(`${base}/api/projects/${project.id}/members/${member.userId}`);
      setMembers((prev) => prev.filter((m) => m.userId !== member.userId));
      setNotice(`Removed @${member.username}.`);
      onChanged?.();
    } catch (err) {
      const msg = axios.isAxiosError(err) ? (err.response?.data as { message?: string })?.message : null;
      setError(msg || 'Could not remove collaborator.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--c3-style-basic-border-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="size-5 text-[var(--michigan-blue)] dark:text-[var(--michigan-maize)]" />
            <div>
              <h2 className="text-base font-bold text-[var(--c3-style-basic-fg-primary)]">
                Share “{project.name || 'Untitled project'}”
              </h2>
              <p className="text-xs text-[var(--c3-style-basic-fg-secondary)]">
                Invite teammates by username with View-only or Can-edit access.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => onOpenChange(false)}
            className="rounded-md p-1 text-[var(--c3-style-basic-fg-secondary)] hover:bg-[var(--c3-style-basic-bg-secondary)]"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error ? (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {notice}
            </div>
          ) : null}

          {isOwner ? (
            <form onSubmit={handleAdd} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-2 text-sm text-[var(--c3-style-basic-fg-secondary)]">@</span>
                  <input
                    type="text"
                    placeholder="Enter username (e.g. sarah)"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    className="w-full rounded-lg border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] pl-7 pr-3 py-2 text-sm text-[var(--c3-style-basic-fg-primary)] outline-none focus:border-[#00274c]"
                  />
                </div>
                <select
                  aria-label="Permission level"
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'view' | 'edit')}
                  className="rounded-lg border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] px-3 py-2 text-sm font-medium text-[var(--c3-style-basic-fg-primary)]"
                >
                  <option value="view">View only</option>
                  <option value="edit">Can edit</option>
                </select>
                <Button type="submit" size="sm" leadingIcon={<UserPlus />} loading={saving} disabled={!usernameInput.trim()}>
                  Share
                </Button>
              </div>

              {suggestions.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--c3-style-basic-fg-secondary)]">Teammates:</span>
                  {suggestions.slice(0, 6).map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setUsernameInput(u.username)}
                      className="rounded-full border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-secondary)] px-2.5 py-0.5 text-xs hover:border-[#00274c]"
                    >
                      @{u.username} <span className="opacity-70">({u.displayName})</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </form>
          ) : (
            <div className="rounded-lg bg-[var(--c3-style-basic-bg-secondary)] px-3 py-2 text-xs text-[var(--c3-style-basic-fg-secondary)]">
              You have <strong>{myAccess === 'edit' ? 'Can edit' : 'View only'}</strong> access. Only the project owner can manage collaborators.
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--c3-style-basic-fg-secondary)]">
              People with access
            </h3>

            {loading ? (
              <p className="text-xs text-[var(--c3-style-basic-fg-secondary)] py-2">Loading collaborators…</p>
            ) : (
              <div className="divide-y divide-[var(--c3-style-basic-border-border)] rounded-lg border border-[var(--c3-style-basic-border-border)]">
                {owner ? (
                  <div className="flex items-center justify-between px-3.5 py-2.5">
                    <div>
                      <div className="text-sm font-semibold text-[var(--c3-style-basic-fg-primary)]">
                        {owner.displayName}
                      </div>
                      <div className="text-xs text-[var(--c3-style-basic-fg-secondary)]">@{owner.username}</div>
                    </div>
                    <span className="rounded-full bg-[#00274c] text-[#ffcb05] px-2.5 py-0.5 text-xs font-semibold">
                      Owner
                    </span>
                  </div>
                ) : null}

                {members.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs text-[var(--c3-style-basic-fg-secondary)]">
                    Not shared with anyone yet.
                  </div>
                ) : (
                  members.map((m) => (
                    <div key={m.userId} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[var(--c3-style-basic-fg-primary)]">
                          {m.displayName}
                        </div>
                        <div className="text-xs text-[var(--c3-style-basic-fg-secondary)]">@{m.username}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isOwner ? (
                          <>
                            <select
                              aria-label={`Permission for @${m.username}`}
                              value={m.role}
                              onChange={(e) => void handleRoleChange(m.userId, e.target.value as 'view' | 'edit')}
                              className="rounded-md border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-primary)] px-2 py-1 text-xs font-medium"
                            >
                              <option value="view">View only</option>
                              <option value="edit">Can edit</option>
                            </select>
                            <button
                              type="button"
                              title={`Remove @${m.username}`}
                              onClick={() => void handleRemove(m)}
                              className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--c3-style-basic-bg-secondary)] px-2.5 py-0.5 text-xs font-medium">
                            {m.role === 'edit' ? <Pencil className="size-3" /> : <Eye className="size-3" />}
                            {m.role === 'edit' ? 'Can edit' : 'View only'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

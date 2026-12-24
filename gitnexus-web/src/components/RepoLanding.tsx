/**
 * RepoLanding
 *
 * Unified landing screen shown when the backend is connected and at least one
 * repository is indexed. Displays pre-indexed repos as selectable cards, plus
 * an "Analyze a New Repository" section powered by RepoAnalyzer.
 *
 * Rendering context:
 *   DropZone (Crossfade, phase="landing")
 *     └─ RepoLanding
 *          ├─ RepoCard (× N)
 *          └─ RepoAnalyzer (variant="onboarding")
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  ArrowRight,
  GitBranch,
  FileCode,
  Layers,
  Trash2,
  Loader2,
  RefreshCw,
  Search,
  AlertTriangle,
} from '@/lib/lucide-icons';
import { RepoAnalyzer } from './RepoAnalyzer';
import {
  deleteRepo,
  fetchRepos,
  repoIdentity,
  startAnalyze,
  streamAnalyzeProgress,
  type BackendRepo,
} from '../services/backend-client';
import { formatBackendError } from '../i18n/error-messages';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatRelativeTime(dateStr: string, t: TFunction): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return t('onboarding:landing.time.justNow');
  if (diffMins < 60) return t('onboarding:landing.time.minutesAgo', { count: diffMins });
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return t('onboarding:landing.time.hoursAgo', { count: diffHours });
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return t('onboarding:landing.time.daysAgo', { count: diffDays });
  return date.toLocaleDateString();
}

// ── Repo card ────────────────────────────────────────────────────────────────

function RepoCard({
  repo,
  isConfirming,
  isDeleting,
  isReanalyzing,
  reanalyzeMessage,
  onClick,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
  onReanalyze,
}: {
  repo: BackendRepo;
  isConfirming: boolean;
  isDeleting: boolean;
  isReanalyzing: boolean;
  reanalyzeMessage: string | null;
  onClick: () => void;
  onRequestDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onReanalyze: () => void;
}) {
  const { t } = useTranslation(['common', 'onboarding', 'header']);
  const stats = repo.stats;
  const staleness = repo.staleness;

  const staleLabel =
    staleness?.status === 'behind' && staleness.commitsBehind != null
      ? t('onboarding:landing.staleBehind', { count: staleness.commitsBehind })
      : staleness?.status === 'diverged'
        ? t('onboarding:landing.staleDiverged')
        : staleness?.status === 'unknown'
          ? t('onboarding:landing.staleUnknown')
          : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isConfirming) {
          e.preventDefault();
          e.stopPropagation();
          onCancelDelete();
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      data-testid="landing-repo-card"
      className="group w-full cursor-pointer rounded-xl border border-border-default bg-elevated p-4 text-left transition-all duration-200 hover:border-accent/40 hover:bg-hover hover:shadow-glow-soft"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="h-4 w-4 shrink-0 text-accent" />
            <h3 className="truncate text-sm font-semibold text-text-primary transition-colors group-hover:text-accent">
              {repo.name}
            </h3>
            {staleLabel && (
              <span
                data-testid="landing-repo-stale"
                title={staleness?.hint ?? staleLabel}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                  staleness?.status === 'unknown'
                    ? 'bg-void text-text-muted'
                    : 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                }`}
              >
                <AlertTriangle className="h-2.5 w-2.5" />
                {staleLabel}
              </span>
            )}
          </div>
          {repo.indexedAt && (
            <p className="mt-1 pl-6 text-xs text-text-muted">
              {t('onboarding:landing.indexed', { time: formatRelativeTime(repo.indexedAt, t) })}
            </p>
          )}
          {isReanalyzing && reanalyzeMessage && (
            <p className="mt-1 pl-6 text-xs text-accent">{reanalyzeMessage}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isConfirming && !isDeleting ? (
            <div
              role="group"
              aria-label={t('onboarding:landing.confirmDelete', { repoName: repo.name })}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1"
            >
              <span className="text-xs font-medium text-red-300">
                {t('onboarding:landing.confirmDelete', { repoName: repo.name })}
              </span>
              <button
                type="button"
                data-testid="landing-repo-delete-confirm"
                onClick={(e) => {
                  e.stopPropagation();
                  onConfirmDelete();
                }}
                className="cursor-pointer rounded bg-red-500/80 px-2 py-0.5 text-xs font-medium text-white transition-colors hover:bg-red-500"
              >
                {t('onboarding:landing.confirmDeleteAction')}
              </button>
              <button
                type="button"
                data-testid="landing-repo-delete-cancel"
                onClick={(e) => {
                  e.stopPropagation();
                  onCancelDelete();
                }}
                className="cursor-pointer rounded px-2 py-0.5 text-xs text-text-secondary transition-colors hover:bg-hover hover:text-text-primary"
              >
                {t('common:actions.cancel')}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isDeleting || isReanalyzing}
                data-testid="landing-repo-reanalyze"
                title={
                  isReanalyzing
                    ? t('header:reanalyzing')
                    : t('header:reanalyzeRepo', { repoName: repo.name })
                }
                aria-label={
                  isReanalyzing
                    ? t('header:reanalyzing')
                    : t('header:reanalyzeRepo', { repoName: repo.name })
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onReanalyze();
                }}
                className="cursor-pointer rounded-md p-1.5 text-text-muted opacity-60 transition-all hover:bg-accent/15 hover:text-accent group-hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${isReanalyzing ? 'animate-spin text-accent' : ''}`} />
              </button>
              <button
                type="button"
                disabled={isDeleting || isReanalyzing}
                data-testid="landing-repo-delete"
                title={t('header:deleteRepo', { repoName: repo.name })}
                aria-label={t('header:deleteRepo', { repoName: repo.name })}
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDelete();
                }}
                className="cursor-pointer rounded-md p-1.5 text-text-muted opacity-60 transition-all hover:bg-red-500/20 hover:text-red-400 group-hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeleting ? (
                  <Loader2 className="h-4 w-4 animate-spin text-red-400" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
              </button>
            </div>
          )}
          <ArrowRight className="h-4 w-4 text-text-muted opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-accent group-hover:opacity-100" />
        </div>
      </div>

      {stats && (stats.files || stats.nodes) && (
        <div className="mt-3 flex flex-wrap gap-2 pl-6">
          {stats.files != null && (
            <span className="inline-flex items-center gap-1 rounded-md bg-void px-2 py-0.5 text-[11px] text-text-muted">
              <FileCode className="h-3 w-3" /> {t('common:counts.files', { count: stats.files })}
            </span>
          )}
          {stats.nodes != null && (
            <span className="inline-flex items-center gap-1 rounded-md bg-void px-2 py-0.5 text-[11px] text-text-muted">
              <Layers className="h-3 w-3" /> {t('common:counts.symbols', { count: stats.nodes })}
            </span>
          )}
          {stats.processes != null && stats.processes > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-void px-2 py-0.5 text-[11px] text-text-muted">
              <Sparkles className="h-3 w-3" />{' '}
              {t('common:counts.flows', { count: stats.processes })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// ── RepoLanding ──────────────────────────────────────────────────────────────

interface RepoLandingProps {
  repos: BackendRepo[];
  onSelectRepo: (repoName: string) => void;
  onAnalyzeComplete: (repoName: string) => void;
  onReposChanged?: (repos: BackendRepo[]) => void;
}

export const RepoLanding = ({
  repos,
  onSelectRepo,
  onAnalyzeComplete,
  onReposChanged,
}: RepoLandingProps) => {
  const { t } = useTranslation(['onboarding', 'errors', 'header']);
  const [confirmingRepo, setConfirmingRepo] = useState<string | null>(null);
  const [deletingRepo, setDeletingRepo] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [reanalyzingRepo, setReanalyzingRepo] = useState<string | null>(null);
  const [reanalyzeMessage, setReanalyzeMessage] = useState<string | null>(null);
  const reanalyzeSseRef = useRef<AbortController | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent');

  useEffect(() => {
    return () => {
      reanalyzeSseRef.current?.abort();
    };
  }, []);

  const visibleRepos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? repos.filter((repo) => repo.name.toLowerCase().includes(query))
      : [...repos];

    if (sortBy === 'name') {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      filtered.sort(
        (a, b) => new Date(b.indexedAt || 0).getTime() - new Date(a.indexedAt || 0).getTime(),
      );
    }
    return filtered;
  }, [repos, searchQuery, sortBy]);

  const handleDeleteRepo = async (identity: string) => {
    setConfirmingRepo(null);
    setDeleteError(null);
    setDeletingRepo(identity);
    try {
      await deleteRepo(identity);
      const updated = await fetchRepos();
      onReposChanged?.(updated);
    } catch (err) {
      console.error('Failed to delete repo:', err);
      setDeleteError(formatBackendError(err, t));
    } finally {
      setDeletingRepo(null);
    }
  };

  const handleReanalyzeRepo = async (repo: BackendRepo) => {
    const identity = repoIdentity(repo);
    setConfirmingRepo(null);
    setDeleteError(null);
    setReanalyzingRepo(identity);
    setReanalyzeMessage(t('header:reanalyzing'));

    try {
      const { jobId } = await startAnalyze({ path: repo.path, force: true });
      reanalyzeSseRef.current?.abort();
      reanalyzeSseRef.current = streamAnalyzeProgress(
        jobId,
        (progress) => {
          setReanalyzeMessage(progress.message || t('header:reanalyzing'));
        },
        async () => {
          try {
            const updated = await fetchRepos();
            onReposChanged?.(updated);
          } finally {
            setReanalyzingRepo(null);
            setReanalyzeMessage(null);
          }
        },
        (errMsg) => {
          setDeleteError(errMsg);
          setReanalyzingRepo(null);
          setReanalyzeMessage(null);
        },
      );
    } catch (err) {
      console.error('Failed to re-analyze repo:', err);
      setDeleteError(formatBackendError(err, t));
      setReanalyzingRepo(null);
      setReanalyzeMessage(null);
    }
  };

  return (
    <div className="relative animate-fade-in overflow-hidden rounded-3xl border border-border-default bg-surface p-7">
      {/* Ambient glows — mirrors OnboardingGuide aesthetic */}
      <div className="pointer-events-none absolute -top-28 -right-28 h-72 w-72 rounded-full bg-accent/6 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-node-function/6 blur-3xl" />

      {/* Header */}
      <div className="relative mb-6">
        <div className="text-center">
          <div className="mb-2 inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-accent/70" />
            <span className="text-[11px] font-medium tracking-widest text-accent/80 uppercase">
              code
            </span>
          </div>

          <h2 className="text-lg leading-snug font-semibold text-text-primary">
            {t('landing.chooseRepository')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-text-secondary">
            {t('landing.description')}
          </p>
        </div>
      </div>

      {/* Repo list */}
      <div className="relative mb-5 space-y-2">
        {repos.length > 1 && (
          <div className="mb-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="landing-repo-search"
                placeholder={t('landing.searchPlaceholder')}
                className="w-full rounded-lg border border-border-default bg-elevated py-1.5 pr-3 pl-8 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex rounded-lg border border-border-default bg-elevated p-0.5 text-[11px]">
              <button
                type="button"
                data-testid="landing-sort-recent"
                onClick={() => setSortBy('recent')}
                className={`cursor-pointer rounded-md px-2 py-1 transition-colors ${
                  sortBy === 'recent'
                    ? 'bg-accent/15 font-medium text-accent'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {t('landing.sortRecent')}
              </button>
              <button
                type="button"
                data-testid="landing-sort-name"
                onClick={() => setSortBy('name')}
                className={`cursor-pointer rounded-md px-2 py-1 transition-colors ${
                  sortBy === 'name'
                    ? 'bg-accent/15 font-medium text-accent'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {t('landing.sortName')}
              </button>
            </div>
          </div>
        )}
        {deleteError && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
          >
            {deleteError}
          </div>
        )}
        {visibleRepos.length === 0 && searchQuery.trim() ? (
          <p className="py-4 text-center text-xs text-text-muted">
            {t('landing.noMatches', { query: searchQuery.trim() })}
          </p>
        ) : (
          visibleRepos.map((repo) => {
            const identity = repoIdentity(repo);
            return (
              <RepoCard
                key={identity}
                repo={repo}
                isConfirming={confirmingRepo === identity}
                isDeleting={deletingRepo === identity}
                isReanalyzing={reanalyzingRepo === identity}
                reanalyzeMessage={reanalyzingRepo === identity ? reanalyzeMessage : null}
                onClick={() => onSelectRepo(identity)}
                onRequestDelete={() => {
                  setDeleteError(null);
                  setConfirmingRepo(identity);
                }}
                onConfirmDelete={() => handleDeleteRepo(identity)}
                onCancelDelete={() => setConfirmingRepo(null)}
                onReanalyze={() => handleReanalyzeRepo(repo)}
              />
            );
          })
        )}
      </div>

      {/* Divider */}
      <div className="mb-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-border-subtle" />
        <span className="text-[11px] tracking-widest text-text-muted uppercase">
          {t('landing.orAnalyzeNew')}
        </span>
        <div className="h-px flex-1 bg-border-subtle" />
      </div>

      {/* Analyzer form */}
      <div className="relative">
        <RepoAnalyzer variant="onboarding" onComplete={onAnalyzeComplete} />
      </div>

      {/* Footer hint */}
      <p className="mt-5 text-center text-[11px] leading-relaxed text-text-muted">
        {t('landing.footer')}
      </p>
    </div>
  );
};

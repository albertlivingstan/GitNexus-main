import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RepoLanding } from '../../src/components/RepoLanding';
import {
  deleteRepo,
  fetchRepos,
  startAnalyze,
  streamAnalyzeProgress,
  type BackendRepo,
} from '../../src/services/backend-client';

vi.mock('../../src/components/RepoAnalyzer', () => ({
  RepoAnalyzer: () => <div data-testid="repo-analyzer" />,
}));

vi.mock('../../src/services/backend-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/backend-client')>();
  return {
    ...actual,
    deleteRepo: vi.fn(),
    fetchRepos: vi.fn(),
    startAnalyze: vi.fn(),
    streamAnalyzeProgress: vi.fn(),
  };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      if (key === 'header:deleteRepo') return `Delete ${options?.repoName ?? ''}`;
      if (key === 'header:reanalyzeRepo') return `Re-analyze ${options?.repoName ?? ''}`;
      if (key === 'header:reanalyzing') return 'Re-analyzing...';
      if (key === 'onboarding:landing.confirmDelete') return `Delete ${options?.repoName ?? ''}?`;
      if (key === 'onboarding:landing.confirmDeleteAction') return 'Delete';
      if (key === 'onboarding:landing.staleBehind')
        return `${options?.count ?? 0} commits behind`;
      if (key === 'onboarding:landing.staleDiverged') return 'Index diverged from HEAD';
      if (key === 'landing.searchPlaceholder') return 'Filter repositories...';
      if (key === 'landing.sortRecent') return 'Recent';
      if (key === 'landing.sortName') return 'Name';
      if (key === 'common:actions.cancel') return 'Cancel';
      return key;
    },
  }),
}));

const sampleRepo: BackendRepo = {
  name: 'demo-repo',
  path: '/tmp/demo-repo',
  indexedAt: '2026-12-20T00:00:00.000Z',
  stats: {
    files: 12,
    nodes: 42,
    edges: 18,
    communities: 2,
    processes: 1,
  },
};

describe('RepoLanding delete confirmation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires confirmation before calling deleteRepo and does not select the repo', () => {
    const onSelectRepo = vi.fn();
    render(
      <RepoLanding
        repos={[sampleRepo]}
        onSelectRepo={onSelectRepo}
        onAnalyzeComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('landing-repo-delete'));

    expect(deleteRepo).not.toHaveBeenCalled();
    expect(onSelectRepo).not.toHaveBeenCalled();
    expect(screen.getByTestId('landing-repo-delete-confirm')).toBeInTheDocument();
    expect(screen.getByTestId('landing-repo-delete-cancel')).toBeInTheDocument();
  });

  it('cancels confirmation without deleting or selecting the repo', () => {
    const onSelectRepo = vi.fn();
    render(
      <RepoLanding
        repos={[sampleRepo]}
        onSelectRepo={onSelectRepo}
        onAnalyzeComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('landing-repo-delete'));
    fireEvent.click(screen.getByTestId('landing-repo-delete-cancel'));

    expect(deleteRepo).not.toHaveBeenCalled();
    expect(onSelectRepo).not.toHaveBeenCalled();
    expect(screen.queryByTestId('landing-repo-delete-confirm')).not.toBeInTheDocument();
    expect(screen.getByTestId('landing-repo-delete')).toBeInTheDocument();
  });

  it('deletes the repo and refreshes the list when confirmed', async () => {
    const onReposChanged = vi.fn();
    const onSelectRepo = vi.fn();
    vi.mocked(deleteRepo).mockResolvedValue(undefined);
    vi.mocked(fetchRepos).mockResolvedValue([]);

    render(
      <RepoLanding
        repos={[sampleRepo]}
        onSelectRepo={onSelectRepo}
        onAnalyzeComplete={vi.fn()}
        onReposChanged={onReposChanged}
      />,
    );

    fireEvent.click(screen.getByTestId('landing-repo-delete'));
    fireEvent.click(screen.getByTestId('landing-repo-delete-confirm'));

    await waitFor(() => {
      expect(deleteRepo).toHaveBeenCalledWith('/tmp/demo-repo');
      expect(fetchRepos).toHaveBeenCalledTimes(1);
      expect(onReposChanged).toHaveBeenCalledWith([]);
    });
    expect(onSelectRepo).not.toHaveBeenCalled();
  });

  it('surfaces an error alert if deleteRepo fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(deleteRepo).mockRejectedValue(new Error('Network error'));

    render(
      <RepoLanding
        repos={[sampleRepo]}
        onSelectRepo={vi.fn()}
        onAnalyzeComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('landing-repo-delete'));
    fireEvent.click(screen.getByTestId('landing-repo-delete-confirm'));

    const alert = await screen.findByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(screen.getByTestId('landing-repo-delete')).not.toBeDisabled();
    errorSpy.mockRestore();
  });

  it('filters and sorts repos when multiple repositories are present', () => {
    const olderAlpha: BackendRepo = {
      name: 'alpha-repo',
      path: '/tmp/alpha',
      indexedAt: '2026-12-10T00:00:00.000Z',
    };
    const newerZeta: BackendRepo = {
      name: 'zeta-repo',
      path: '/tmp/zeta',
      indexedAt: '2026-12-22T00:00:00.000Z',
    };

    render(
      <RepoLanding
        repos={[olderAlpha, newerZeta]}
        onSelectRepo={vi.fn()}
        onAnalyzeComplete={vi.fn()}
      />,
    );

    // Default sort is recent: zeta-repo first
    let headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['zeta-repo', 'alpha-repo']);

    // Sort by name: alpha-repo first
    fireEvent.click(screen.getByTestId('landing-sort-name'));
    headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['alpha-repo', 'zeta-repo']);

    // Filter by search
    fireEvent.change(screen.getByTestId('landing-repo-search'), { target: { value: 'alpha' } });
    headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['alpha-repo']);
  });

  it('displays staleness badge and re-analyzes repo on click', async () => {
    const onReposChanged = vi.fn();
    const staleRepo: BackendRepo = {
      ...sampleRepo,
      staleness: { status: 'behind', commitsBehind: 3 },
    };
    vi.mocked(startAnalyze).mockResolvedValue({ jobId: 'job-99', status: 'running' });
    vi.mocked(fetchRepos).mockResolvedValue([sampleRepo]);
    vi.mocked(streamAnalyzeProgress).mockImplementation((_jobId, _onProgress, onComplete) => {
      onComplete({ repoName: 'demo-repo', repoPath: '/tmp/demo-repo' });
      return new AbortController();
    });

    render(
      <RepoLanding
        repos={[staleRepo]}
        onSelectRepo={vi.fn()}
        onAnalyzeComplete={vi.fn()}
        onReposChanged={onReposChanged}
      />,
    );

    expect(screen.getByTestId('landing-repo-stale')).toHaveTextContent('3 commits behind');

    fireEvent.click(screen.getByTestId('landing-repo-reanalyze'));

    await waitFor(() => {
      expect(startAnalyze).toHaveBeenCalledWith({ path: '/tmp/demo-repo', force: true });
      expect(fetchRepos).toHaveBeenCalledTimes(1);
      expect(onReposChanged).toHaveBeenCalledWith([sampleRepo]);
    });
  });
});

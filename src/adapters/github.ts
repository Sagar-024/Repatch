// GitHub API adapter - PR creation and issue fetching

interface GitHubIssue {
  number: number;
  title: string;
  body: string;
  state: string;
  labels: Array<{ name: string }>;
}

export interface GitHubPR {
  html_url: string;
  number: number;
  title: string;
  body: string;
  state: string;
  head: {
    ref: string;
    repo: {
      html_url: string;
      full_name: string;
    }
  };
  base: {
    ref: string;
  };
}

export async function fetchIssue(repoUrl: string, issueNumber: number): Promise<GitHubIssue> {
  const token = process.env.GH_TOKEN;
  const { owner, repo } = parseRepoUrl(repoUrl);

  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/issues/${issueNumber}`,
    {
      headers: {
        Authorization: token ? `Bearer ${token}` : "",
        Accept: "application/vnd.github.v3+json"
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch issue: ${response.statusText}`);
  }

  return response.json() as Promise<GitHubIssue>;
}

export async function getPullRequest(repoUrl: string, prNumber: number): Promise<GitHubPR> {
  const token = process.env.GH_TOKEN;
  const { owner, repo } = parseRepoUrl(repoUrl);

  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`,
    {
      headers: {
        Authorization: token ? `Bearer ${token}` : "",
        Accept: "application/vnd.github.v3+json"
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch PR: ${response.statusText}`);
  }

  return response.json() as Promise<GitHubPR>;
}

export async function getPullRequestDiff(repoUrl: string, prNumber: number): Promise<string> {
  const token = process.env.GH_TOKEN;
  const { owner, repo } = parseRepoUrl(repoUrl);

  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`,
    {
      headers: {
        Authorization: token ? `Bearer ${token}` : "",
        Accept: "application/vnd.github.v3.diff"
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch PR diff: ${response.statusText}`);
  }

  return response.text();
}

export async function forkRepository(repoUrl: string): Promise<{ owner: string; repo: string; html_url: string }> {
  const token = process.env.GH_TOKEN;
  const { owner, repo } = parseRepoUrl(repoUrl);

  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/forks`,
    {
      method: "POST",
      headers: {
        Authorization: token ? `Bearer ${token}` : "",
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json"
      }
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Failed to fork repository: ${response.statusText} - ${errorBody}`);
  }

  const data = await response.json() as any;
  return {
    owner: data.owner.login,
    repo: data.name,
    html_url: data.html_url
  };
}

export async function getAuthenticatedUser(): Promise<string> {
  const token = process.env.GH_TOKEN;
  const response = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: token ? `Bearer ${token}` : "",
      Accept: "application/vnd.github.v3+json"
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch user: ${response.statusText}`);
  }

  const data = await response.json() as any;
  return data.login;
}

export async function createPullRequest(
  repoUrl: string,
  branch: string,
  title: string,
  body: string,
  baseBranch: string = "main"
): Promise<GitHubPR> {
  const token = process.env.GH_TOKEN;
  const { owner, repo } = parseRepoUrl(repoUrl);

  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/pulls`,
    {
      method: "POST",
      headers: {
        Authorization: token ? `Bearer ${token}` : "",
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title,
        body,
        head: branch,
        base: baseBranch
      })
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Failed to create PR: ${response.statusText} - ${errorBody}`);
  }

  return response.json() as Promise<GitHubPR>;
}

export function parseRepoUrl(url: string): { owner: string; repo: string } {
  // HTTPS: https://github.com/owner/repo
  // SSH: git@github.com:owner/repo.git
  let match = url.match(/github\.com[\/:]([^\/]+)\/([^\/]+)/);

  if (!match) {
    throw new Error("Invalid GitHub URL");
  }

  return {
    owner: match[1],
    repo: match[2].replace(/\.git$/, "")
  };
}

export function hasGitHubToken(): boolean {
  return !!process.env.GH_TOKEN;
}

export async function listIssues(
  repoUrl: string,
  options: { labels?: string[]; state?: "open" | "closed" | "all"; perPage?: number } = {}
): Promise<GitHubIssue[]> {
  const token = process.env.GH_TOKEN;
  const { owner, repo } = parseRepoUrl(repoUrl);
  const labels = options.labels?.join(",") || "";
  const state = options.state || "open";
  const perPage = options.perPage || 30;

  const params = new URLSearchParams({
    state,
    per_page: String(perPage),
    ...(labels && { labels }),
  });

  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/issues?${params}`,
    {
      headers: {
        Authorization: token ? `Bearer ${token}` : "",
        Accept: "application/vnd.github.v3+json"
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to list issues: ${response.statusText}`);
  }

  const issues = await response.json() as any[];
  // Filter out pull requests (they appear in issues API but have pull_request property)
  return issues.filter(i => !i.pull_request);
}

export async function getGoodFirstIssues(repoUrl: string, max: number = 10): Promise<GitHubIssue[]> {
  const issues = await listIssues(repoUrl, { 
    labels: ["good first issue", "good-first-issue", "help wanted", "help-wanted"],
    state: "open",
    perPage: max * 2 // fetch extra to account for filtering
  });
  return issues.slice(0, max);
}
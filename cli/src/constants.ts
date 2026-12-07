export const CLI_NAME = 'nstarter';

export const ALL_REPO_TAG = 'all';

export const DEFAULT_REPO_TAG = 'default';
export const DEFAULT_REPO = 'https://github.com/jiandaoyun/nstarter-templates.git';

export const GIT_COMMIT_IDENTITY = [
    'GIT_AUTHOR_NAME',
    'GIT_AUTHOR_EMAIL',
    'GIT_COMMITTER_NAME',
    'GIT_COMMITTER_EMAIL'
] as const;

export const NON_INTERACTIVE_GIT_ENV = {
    GIT_TERMINAL_PROMPT: '0',
    GCM_INTERACTIVE: 'never',
    GIT_SSH_COMMAND: 'ssh -o BatchMode=yes'
} as const;

export const APP_NAMESPACE = '@support09184/vocalstack';

export const SITES = `${APP_NAMESPACE}/sites`;
export const TRANSCRIPTS = `${APP_NAMESPACE}/transcripts`;

export const API_URL = (process.env.VOCALSTACK_API_URL || 'https://api.vocalstack.com').replace(/\/+$/, '');
export const DASHBOARD_URL = (process.env.VOCALSTACK_DASHBOARD_URL || 'https://app.vocalstack.com').replace(/\/+$/, '');

export const KEY_PREFIX = 'vs_key_';
export const USAGE = `${APP_NAMESPACE}/usage`;
export const CONNECTS = `${APP_NAMESPACE}/connects`;
export const SETUPS = `${APP_NAMESPACE}/setups`;

export const API_VERSION = 'v1';
export const API_PREFIX = `/api/${API_VERSION}`;

export const REQUEST_ID_HEADER = 'x-request-id';
export const CSRF_HEADER_NAME = 'x-sanad-csrf';
export const CSRF_HEADER_VALUE = '1';
export const REFRESH_COOKIE_NAME = 'sanad_refresh_token';

export const PAGINATION_DEFAULT_LIMIT = 20;
export const PAGINATION_MAX_LIMIT = 100;

export const ACCOUNT_TYPES = ['STAFF', 'MERCHANT', 'SYSTEM'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS_AR: Record<AccountType, string> = {
  STAFF: 'موظف',
  MERCHANT: 'تاجر',
  SYSTEM: 'نظام',
};

export const SUPPORTED_LOCALES = ['ar', 'en'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

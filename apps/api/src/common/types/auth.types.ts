import type { AccountType } from '@sanad/shared';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  accountType: AccountType;
  roles: string[];
  permissions: string[];
}

export interface RequestContext {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface JwtAccessPayload {
  sub: string;
  email: string;
  accountType: AccountType;
  /** Matches users.session_version for instant revocation of active access JWTs. */
  sv: number;
  typ: 'access';
  iat?: number;
  exp?: number;
}

// Tablas del servidor OAuth del conector de Claude (#236). Las fechas son TIMESTAMP sin zona, guardadas en UTC.
export interface OAuthClientEntity {
  id: number;
  clientid: string;
  clientname: string;
  redirecturis: string[];
  datecreated: string;
}

export interface OAuthAuthorizationCodeEntity {
  id: number;
  codehash: string;
  clientid: number;
  userid: number;
  redirecturi: string;
  codechallenge: string;
  resource: string | null;
  expiresat: string;
  usedat: string | null;
  datecreated: string;
}

export interface OAuthGrantEntity {
  id: number;
  userid: number;
  clientid: number;
  lastusedat: string | null;
  revokedat: string | null;
  datecreated: string;
}

export interface OAuthRefreshTokenEntity {
  id: number;
  grantid: number;
  tokenhash: string;
  expiresat: string;
  usedat: string | null;
  datecreated: string;
}

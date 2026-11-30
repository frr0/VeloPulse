export type DataProvider = 'intervals' | 'strava' | 'garmin';

export interface ProviderConnection {
  id: string;
  user_id: string;
  provider: DataProvider;
  status: 'connected' | 'disconnected' | 'error';
  external_athlete_id: string | null;
  /** Never read by the app any more: the key stays on the server. */
  api_key?: string | null;
  /** OAuth scopes granted (Strava). */
  scope?: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  updated_at: string;
  /** Profile values Strava shares (weight, FTP, name, place, picture). */
  athlete_profile?: {
    weight_kg?: number;
    ftp?: number;
    full_name?: string;
    city?: string;
    country?: string;
    avatar_url?: string;
  } | null;
}

export interface DbProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  city: string | null;
  country: string | null;
  ftp: number | null;
  weight_kg: number | null;
  max_hr: number | null;
  resting_hr: number | null;
  vo2max: number | null;
  use_imperial: boolean;
  rider_settings: Record<string, unknown> | null;
  sport_settings: unknown[] | null;
}

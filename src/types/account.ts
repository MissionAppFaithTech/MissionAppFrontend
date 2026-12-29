/** A missionary is deactivated; a supporter is deleted (RF 15.5). */
export type AccountClosure = 'DEACTIVATED' | 'DELETED';

export interface FaithCommunityData {
  name: string;
  address1: string;
  address2?: string;
  country: string;
  state: string;
  city: string;
  zipCode: string;
  website?: string;
  churchPhone: string;
  pastorName: string;
  pastorPhone: string;
}

export interface MissionaryAgencyData {
  name: string;
  address1: string;
  address2?: string;
  country: string;
  state: string;
  city: string;
  zipCode: string;
  website?: string;
  phone: string;
}

export interface AccountEntity {
  id: number;
  userid: number;
  institutionid: number;
  currencyid: number;
  name: string;
  type: number;
  isactive: boolean;
  frozensince: string | null;
  notes: string | null;
  datecreated: string;
  dateupdated: string;
}

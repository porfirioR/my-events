// Fila de la tabla assets (#308). Supabase devuelve NUMERIC como string o number según el valor.
export interface AssetEntity {
  id: number;
  userid: number;
  currencyid: number;
  name: string;
  assettype: number;
  purchasedate: string;
  purchaseprice: number | string;
  valuationmethod: number;
  currentvalue: number | string | null;
  annualdepreciationpercentage: number | string | null;
  solddate: string | null;
  saleprice: number | string | null;
  notes: string | null;
  datecreated: string;
  dateupdated: string;
}

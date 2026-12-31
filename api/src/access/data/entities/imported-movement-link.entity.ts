export interface ImportedMovementLinkEntity {
  id: number;
  userid: number;
  importedmovementid: number;
  savingsinstallmentid: number | null;
  loaninstallmentid: number | null;
  savingsgoalid: number | null;
  ignored: boolean;
  datecreated: string;
}

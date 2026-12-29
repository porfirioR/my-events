export class SavingsGoalEntity {
  public id: number
  constructor(
    public userid: number,
    public currencyid: number,
    public name: string,
    public targetamount: number,
    public progressiontypeid: number,
    public statusid: number,
    public startdate: Date,
    public description?: string | null,
    public currentamount?: number,
    public numberofinstallments?: number | null,
    public baseamount?: number | null,
    public incrementamount?: number | null,
    public expectedenddate?: Date | null,
    public completeddate?: Date | null,
    public datecreated?: Date,
    public dateupdated?: Date,
    public frequencyid?: number | null,
    public annual_rate_percentage?: number | null,
    public payment_period?: number | null,
    public institutionid?: number | null,
    public payoutdate?: Date | null,
    public payoutamount?: number | null,
    public planneddestination?: string | null,
    public payoutaccountid?: number | null,
  ) {}

  // Desde cuándo está retenido en una entidad intervenida (#316); null = no retenido. No se manda al crear
  public frozensince?: string | null
}

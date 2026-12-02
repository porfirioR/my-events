import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { BaseAccessService, DbContextService } from '.';
import { TableEnum } from '../../../utility/enums';
import {
  ILoanInstallmentAccessService,
  LoanInstallmentAccessModel,
  CreateLoanInstallmentAccessRequest,
} from '../../contract/loans';
import { LoanInstallmentEntity } from '../entities/loan-installment.entity';

// Supabase devuelve como máximo 1000 filas por consulta
const PAGE_SIZE = 1000;

@Injectable()
export class LoanInstallmentAccessService extends BaseAccessService implements ILoanInstallmentAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public createMany = async (requests: CreateLoanInstallmentAccessRequest[]): Promise<LoanInstallmentAccessModel[]> => {
    const rows = requests.map(r => ({
      loanid: r.loanId,
      installmentnumber: r.installmentNumber,
      duedate: r.dueDate ? r.dueDate.toISOString().split('T')[0] : null,
      totalamount: r.totalAmount,
      principalamount: r.principalAmount,
      interestamount: r.interestAmount,
      remainingbalance: r.remainingBalance,
      statusid: 1,
    }));

    const { data, error } = await this.dbContext
      .from(TableEnum.LoanInstallments)
      .insert(rows)
      .select();

    if (error) throw new InternalServerErrorException(error.message);
    return (data as LoanInstallmentEntity[]).map(this.mapEntityToModel);
  };

  public getByLoanId = async (loanId: number): Promise<LoanInstallmentAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.LoanInstallments)
      .select('*')
      .eq('loanid', loanId)
      .order('installmentnumber', { ascending: true });

    if (error) throw new InternalServerErrorException(error.message);
    return (data as LoanInstallmentEntity[] ?? []).map(this.mapEntityToModel);
  };

  public getPendingByLoanIds = async (loanIds: number[]): Promise<LoanInstallmentAccessModel[]> => {
    if (loanIds.length === 0) return [];
    const { data, error } = await this.dbContext
      .from(TableEnum.LoanInstallments)
      .select('*')
      .in('loanid', loanIds)
      .eq('statusid', 1)
      .order('duedate', { ascending: true })
      .order('installmentnumber', { ascending: true });

    if (error) throw new InternalServerErrorException(error.message);
    return (data as LoanInstallmentEntity[] ?? []).map(this.mapEntityToModel);
  };

  public getPaidByLoanIds = async (loanIds: number[]): Promise<LoanInstallmentAccessModel[]> => {
    if (loanIds.length === 0) return [];
    const result: LoanInstallmentAccessModel[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await this.dbContext
        .from(TableEnum.LoanInstallments)
        .select('*')
        .in('loanid', loanIds)
        .eq('statusid', 2)
        .order('id', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) throw new InternalServerErrorException(error.message);
      result.push(...(data as LoanInstallmentEntity[] ?? []).map(this.mapEntityToModel));
      if (!data || data.length < PAGE_SIZE) return result;
    }
  };

  public getDueBetweenByLoanIds = async (loanIds: number[], from: string, to: string): Promise<LoanInstallmentAccessModel[]> => {
    if (loanIds.length === 0) return [];
    const { data, error } = await this.dbContext
      .from(TableEnum.LoanInstallments)
      .select('*')
      .in('loanid', loanIds)
      .in('statusid', [1, 2])
      .gte('duedate', from)
      .lte('duedate', to);

    if (error) throw new InternalServerErrorException(error.message);
    return (data as LoanInstallmentEntity[] ?? []).map(this.mapEntityToModel);
  };

  public markAsPaid = async (id: number, paidAmount: number, paymentDate?: Date | null): Promise<LoanInstallmentAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.LoanInstallments)
      .update({ statusid: 2, paiddate: (paymentDate ?? new Date()).toISOString(), paidamount: paidAmount })
      .eq('id', id)
      .select()
      .single<LoanInstallmentEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToModel(data);
  };

  public markAsSkipped = async (id: number): Promise<LoanInstallmentAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.LoanInstallments)
      .update({ statusid: 3 })
      .eq('id', id)
      .select()
      .single<LoanInstallmentEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToModel(data);
  };

  private mapEntityToModel = (entity: LoanInstallmentEntity): LoanInstallmentAccessModel =>
    new LoanInstallmentAccessModel(
      entity.id,
      entity.loanid,
      entity.installmentnumber,
      entity.duedate ? new Date(entity.duedate) : null,
      entity.totalamount,
      entity.principalamount,
      entity.interestamount,
      entity.remainingbalance,
      entity.statusid,
      entity.paiddate ? new Date(entity.paiddate) : null,
      entity.paidamount,
    );
}

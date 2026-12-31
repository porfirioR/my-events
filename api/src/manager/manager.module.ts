import { Module } from '@nestjs/common';
import { EventManagerService, MailManagerService, PaymentManagerService, SavingsManagerService, ConfigurationManagerService, UserManagerService, CollaboratorManagerService } from './services';
import { MailModule } from '../access/mail/mail.module';
import { AuthModule } from '../access/auth/auth.module';
import { DataModule } from '../access/data/data.module';
import { TransactionManagerService } from './services/transaction.manager.service';
import { TRANSACTION_TOKENS } from '../utility/constants';
import { ACCOUNT_TOKENS, ASSET_TOKENS, BUDGET_TOKENS, DASHBOARD_TOKENS, IMPORT_TOKENS, FINANCIAL_INSTITUTION_TOKENS, JOBS_TOKENS, LOAN_TOKENS, MCP_TOKENS, OAUTH_TOKENS, RECURRING_EXPENSE_TOKENS, SAVINGS_TOKENS, TRAVEL_TOKENS } from '../utility/constants/injection-tokens.const';
import { FinancialInstitutionManagerService } from './services/financial-institution-manager.service';
import { AccountManagerService } from './services/account-manager.service';
import { TravelManagerService } from './services/travel-manager.service';
import { LoanManagerService } from './services/loan-manager.service';
import { MyMoneyReconciliationManagerService } from './services/mymoney-reconciliation-manager.service';
import { DashboardManagerService } from './services/dashboard-manager.service';
import { ImportManagerService } from './services/import-manager.service';
import { MonthlySummaryManagerService } from './services/monthly-summary-manager.service';
import { WeeklyRemindersManagerService } from './services/weekly-reminders-manager.service';
import { YearInReviewManagerService } from './services/year-in-review-manager.service';
import { McpManagerService } from './services/mcp-manager.service';
import { OAuthManagerService } from './services/oauth-manager.service';
import { AssetManagerService } from './services/asset-manager.service';
import { BudgetManagerService } from './services/budget-manager.service';
import { RecurringExpenseManagerService } from './services/recurring-expense-manager.service';
import { BlobModule } from '../access/blob/blob.module';

@Module({
  imports: [
    MailModule,
    AuthModule,
    DataModule,
    BlobModule
  ],
  controllers: [],
  providers: [
    EventManagerService,
    UserManagerService,
    MailManagerService,
    PaymentManagerService,
    SavingsManagerService,
    ConfigurationManagerService,
    CollaboratorManagerService,
    TransactionManagerService,
    TravelManagerService,
    LoanManagerService,
    DashboardManagerService,
    FinancialInstitutionManagerService,
    {
      provide: FINANCIAL_INSTITUTION_TOKENS.MANAGER_SERVICE,
      useExisting: FinancialInstitutionManagerService,
    },
    AccountManagerService,
    {
      provide: ACCOUNT_TOKENS.MANAGER_SERVICE,
      useExisting: AccountManagerService,
    },
    ImportManagerService,
    {
      provide: IMPORT_TOKENS.MANAGER_SERVICE,
      useExisting: ImportManagerService,
    },
    MyMoneyReconciliationManagerService,
    {
      provide: IMPORT_TOKENS.RECONCILIATION_MANAGER_SERVICE,
      useExisting: MyMoneyReconciliationManagerService,
    },
    {
      provide: DASHBOARD_TOKENS.MANAGER_SERVICE,
      useExisting: DashboardManagerService,
    },
    MonthlySummaryManagerService,
    {
      provide: JOBS_TOKENS.MONTHLY_SUMMARY_MANAGER_SERVICE,
      useExisting: MonthlySummaryManagerService,
    },
    WeeklyRemindersManagerService,
    {
      provide: JOBS_TOKENS.WEEKLY_REMINDERS_MANAGER_SERVICE,
      useExisting: WeeklyRemindersManagerService,
    },
    YearInReviewManagerService,
    {
      provide: JOBS_TOKENS.YEAR_IN_REVIEW_MANAGER_SERVICE,
      useExisting: YearInReviewManagerService,
    },
    McpManagerService,
    {
      provide: MCP_TOKENS.MANAGER_SERVICE,
      useExisting: McpManagerService,
    },
    OAuthManagerService,
    {
      provide: OAUTH_TOKENS.MANAGER_SERVICE,
      useExisting: OAuthManagerService,
    },
    AssetManagerService,
    {
      provide: ASSET_TOKENS.MANAGER_SERVICE,
      useExisting: AssetManagerService,
    },
    BudgetManagerService,
    {
      provide: BUDGET_TOKENS.MANAGER_SERVICE,
      useExisting: BudgetManagerService,
    },
    RecurringExpenseManagerService,
    {
      provide: RECURRING_EXPENSE_TOKENS.MANAGER_SERVICE,
      useExisting: RecurringExpenseManagerService,
    },
    {
      provide: TRANSACTION_TOKENS.MANAGER_SERVICE,
      useExisting: TransactionManagerService,
    },
    {
      provide: SAVINGS_TOKENS.MANAGER_SERVICE,
      useExisting: SavingsManagerService,
    },
    {
      provide: TRAVEL_TOKENS.MANAGER_SERVICE,
      useExisting: TravelManagerService,
    },
    {
      provide: LOAN_TOKENS.MANAGER_SERVICE,
      useExisting: LoanManagerService,
    },
  ],
  exports: [
    EventManagerService,
    UserManagerService,
    MailManagerService,
    PaymentManagerService,
    ConfigurationManagerService,
    CollaboratorManagerService,
    TRANSACTION_TOKENS.MANAGER_SERVICE,
    SAVINGS_TOKENS.MANAGER_SERVICE,
    TRAVEL_TOKENS.MANAGER_SERVICE,
    LOAN_TOKENS.MANAGER_SERVICE,
    DASHBOARD_TOKENS.MANAGER_SERVICE,
    FINANCIAL_INSTITUTION_TOKENS.MANAGER_SERVICE,
    ACCOUNT_TOKENS.MANAGER_SERVICE,
    IMPORT_TOKENS.MANAGER_SERVICE,
    IMPORT_TOKENS.RECONCILIATION_MANAGER_SERVICE,
    JOBS_TOKENS.MONTHLY_SUMMARY_MANAGER_SERVICE,
    JOBS_TOKENS.WEEKLY_REMINDERS_MANAGER_SERVICE,
    JOBS_TOKENS.YEAR_IN_REVIEW_MANAGER_SERVICE,
    MCP_TOKENS.MANAGER_SERVICE,
    OAUTH_TOKENS.MANAGER_SERVICE,
    ASSET_TOKENS.MANAGER_SERVICE,
    BUDGET_TOKENS.MANAGER_SERVICE,
    RECURRING_EXPENSE_TOKENS.MANAGER_SERVICE,
  ]
})
export class ManagerModule {}

export const COLLABORATOR_TOKENS = {
  ACCESS_SERVICE: Symbol('ICollaboratorAccessService'),
  MATCH_ACCESS_SERVICE: Symbol('ICollaboratorMatchAccessService'),
  MATCH_REQUEST_ACCESS_SERVICE: Symbol('ICollaboratorMatchRequestAccessService'),
  MANAGER_SERVICE: Symbol('ICollaboratorManagerService')
} as const;

export const TRANSACTION_TOKENS = {
  ACCESS_SERVICE: Symbol('ITransactionAccessService'),
  REIMBURSEMENT_ACCESS_SERVICE: Symbol('ITransactionReimbursementAccessService'),
  SPLIT_ACCESS_SERVICE: Symbol('ITransactionSplitAccessService'),
  MANAGER_SERVICE: Symbol('ITransactionManagerService')
} as const;

export const SAVINGS_TOKENS = {
  GOAL_ACCESS_SERVICE: Symbol('ISavingsGoalAccessService'),
  INSTALLMENT_ACCESS_SERVICE: Symbol('ISavingsInstallmentAccessService'),
  DEPOSIT_ACCESS_SERVICE: Symbol('ISavingsDepositAccessService'),
  CONFIGURATION_ACCESS_SERVICE: Symbol('IConfigurationAccessService'),
  PROGRAMMED_TERM_ACCESS_SERVICE: Symbol('ISavingsProgrammedTermAccessService'),
  MANAGER_SERVICE: Symbol('ISavingsManagerService')
} as const;

export const LOAN_TOKENS = {
  LOAN_ACCESS_SERVICE: Symbol('ILoanAccessService'),
  INSTALLMENT_ACCESS_SERVICE: Symbol('ILoanInstallmentAccessService'),
  PAYMENT_ACCESS_SERVICE: Symbol('ILoanPaymentAccessService'),
  ENTITY_TERM_ACCESS_SERVICE: Symbol('ILoanEntityTermAccessService'),
  MANAGER_SERVICE: Symbol('ILoanManagerService'),
} as const;

export const DASHBOARD_TOKENS = {
  ACCESS_SERVICE: Symbol('IDashboardAccessService'),
  MANAGER_SERVICE: Symbol('IDashboardManagerService'),
  FINANCIAL_SETTINGS_ACCESS_SERVICE: Symbol('IUserFinancialSettingsAccessService'),
} as const;

export const TRAVEL_TOKENS = {
  ACCESS_SERVICE: Symbol('ITravelAccessService'),
  MEMBER_ACCESS_SERVICE: Symbol('ITravelMemberAccessService'),
  OPERATION_ACCESS_SERVICE: Symbol('ITravelOperationAccessService'),
  OPERATION_PARTICIPANT_ACCESS_SERVICE: Symbol('ITravelOperationParticipantAccessService'),
  OPERATION_APPROVAL_ACCESS_SERVICE: Symbol('ITravelOperationApprovalAccessService'),
  OPERATION_CATEGORY_ACCESS_SERVICE: Symbol('IOperationCategoryAccessService'), // ✅ NUEVO
  OPERATION_ATTACHMENT_ACCESS_SERVICE: Symbol('IOperationAttachmentAccessService'),
  PAYMENT_METHOD_ACCESS_SERVICE: Symbol('IPaymentMethodAccessService'),
  MANAGER_SERVICE: Symbol('ITravelManagerService')
} as const;

export const FINANCIAL_INSTITUTION_TOKENS = {
  ACCESS_SERVICE: Symbol('IFinancialInstitutionAccessService'),
  MANAGER_SERVICE: Symbol('IFinancialInstitutionManagerService'),
} as const;
export const IMPORT_TOKENS = {
  MANAGER_SERVICE: Symbol('IImportManagerService'),
  RECONCILIATION_MANAGER_SERVICE: Symbol('IMyMoneyReconciliationManagerService'),
  CATEGORY_MAPPING_ACCESS_SERVICE: Symbol('IMyMoneyCategoryMappingAccessService'),
  DESCRIPTION_RULE_ACCESS_SERVICE: Symbol('IMyMoneyDescriptionRuleAccessService'),
  IMPORTED_MOVEMENT_ACCESS_SERVICE: Symbol('IImportedMovementAccessService'),
  IMPORTED_MOVEMENT_LINK_ACCESS_SERVICE: Symbol('IImportedMovementLinkAccessService'),
} as const;
export const ACCOUNT_TOKENS = {
  ACCOUNT_ACCESS_SERVICE: Symbol('IAccountAccessService'),
  BALANCE_SNAPSHOT_ACCESS_SERVICE: Symbol('IAccountBalanceSnapshotAccessService'),
  MANAGER_SERVICE: Symbol('IAccountManagerService'),
} as const;

// Bienes no financieros (#308)
export const ASSET_TOKENS = {
  ACCESS_SERVICE: Symbol('IAssetAccessService'),
  MANAGER_SERVICE: Symbol('IAssetManagerService'),
} as const;

export const BUDGET_TOKENS = {
  ACCESS_SERVICE: Symbol('ICategoryBudgetAccessService'),
  MANAGER_SERVICE: Symbol('IBudgetManagerService'),
} as const;

export const RECURRING_EXPENSE_TOKENS = {
  ACCESS_SERVICE: Symbol('IRecurringExpenseDecisionAccessService'),
  MANAGER_SERVICE: Symbol('IRecurringExpenseManagerService'),
} as const;

// Tareas programadas que dispara el workflow de GitHub (#263)
export const JOBS_TOKENS = {
  MONTHLY_SUMMARY_MANAGER_SERVICE: Symbol('IMonthlySummaryManagerService'),
  // Avisos semanales (#311)
  WEEKLY_REMINDERS_MANAGER_SERVICE: Symbol('IWeeklyRemindersManagerService'),
  SENT_REMINDER_ACCESS_SERVICE: Symbol('ISentReminderAccessService'),
  // Resumen del año (#313)
  YEAR_IN_REVIEW_MANAGER_SERVICE: Symbol('IYearInReviewManagerService'),
};

// Conector de Claude (servidor MCP, #214)
export const MCP_TOKENS = {
  MANAGER_SERVICE: Symbol('IMcpManagerService'),
} as const;

// Servidor OAuth del conector de Claude (#236)
export const OAUTH_TOKENS = {
  CLIENT_ACCESS_SERVICE: Symbol('IOAuthClientAccessService'),
  AUTHORIZATION_CODE_ACCESS_SERVICE: Symbol('IOAuthAuthorizationCodeAccessService'),
  GRANT_ACCESS_SERVICE: Symbol('IOAuthGrantAccessService'),
  MANAGER_SERVICE: Symbol('IOAuthManagerService'),
} as const;

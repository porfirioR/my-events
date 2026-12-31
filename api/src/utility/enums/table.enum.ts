export enum TableEnum {
  Events = 'events',
  Users = 'users',
  EventFollows = 'eventfollows',
  Payments = 'payments',
  Savings = 'savings',
  Types = 'types',
  Periods = 'periods',
  Currencies = 'currencies',
  Collaborators = 'collaborators',
  Transactions = 'transactions',
  TransactionSplits = 'transactionsplits',
  CollaboratorMatches = 'collaboratormatches',
  CollaboratorMatchRequests = 'collaboratormatchrequests',
  TransactionReimbursements = "transactionreimbursements",
  PasswordResetTokens = 'passwordresettokens',
  EmailVerificationTokens = 'emailverificationtokens',
  SavingsGoals = 'savingsgoals',
  SavingsInstallments = 'savingsinstallments',
  SavingsDeposits = 'savingsdeposits',
  SavingsProgressionTypes = 'savingsprogressiontypes',
  SavingsStatus = 'savingsstatus',
  InstallmentStatus = 'installmentstatus',
  
  // ===== TRAVEL MODULE TABLES =====
  Travels = 'travels',
  TravelMembers = 'travelmembers',
  TravelOperations = 'traveloperations',
  TravelOperationParticipants = 'traveloperationparticipants',
  TravelOperationApprovals = 'traveloperationapprovals',
  PaymentMethods = 'paymentmethods',
  OperationCategories = 'operationcategories',
  OperationAttachments = 'operationattachments',
  SavingsProgrammedTerms = 'savingsprogrammedterms',

  // ===== LOANS MODULE TABLES =====
  Loans = 'loans',
  LoanInstallments = 'loaninstallments',
  LoanPayments = 'loanpayments',
  LoanEntityTerms = 'loanentityterms',
  FinancialInstitutions = 'financialinstitutions',

  // ===== ACCOUNTS MODULE TABLES =====
  Accounts = 'accounts',
  AccountBalanceSnapshots = 'accountbalancesnapshots',
  UserFinancialSettings = 'userfinancialsettings',
  Assets = 'assets',
  CategoryBudgets = 'categorybudgets',
  RecurringExpenseDecisions = 'recurringexpensedecisions',
  SentReminders = 'sentreminders',

  // ===== MYMONEY IMPORT TABLES =====
  MyMoneyCategoryMappings = 'mymoneycategorymappings',
  MyMoneyDescriptionRules = 'mymoneydescriptionrules',
  ImportedMovements = 'importedmovements',
  ImportedMovementLinks = 'importedmovementlinks',

  // ===== OAUTH DEL CONECTOR DE CLAUDE (#236) =====
  OAuthClients = 'oauthclients',
  OAuthAuthorizationCodes = 'oauthauthorizationcodes',
  OAuthGrants = 'oauthgrants',
  OAuthRefreshTokens = 'oauthrefreshtokens',
}
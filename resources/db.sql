-- ===== SCHEMA POSTGRESQL MÍNIMO - SOLO TABLAS =====

-- Tipos ENUM personalizados
CREATE TYPE matchstatus AS ENUM ('Pending', 'Accepted', 'EmailNotFound');
CREATE TYPE approvalstatus AS ENUM ('Pending', 'Approved', 'Rejected');
CREATE TYPE splittype AS ENUM ('Equal', 'Custom', 'Percentage');
CREATE TYPE travelparticipanttype AS ENUM ('All', 'Selected');

-- Tabla de usuarios
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(150) NOT NULL UNIQUE,
    name VARCHAR(25) NOT NULL,
    surname VARCHAR(25) NOT NULL, 
    password VARCHAR(255) NOT NULL,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_name ON users(name);
CREATE INDEX idx_users_surname ON users(surname);
CREATE INDEX idx_users_fullname ON users(name, surname);

CREATE TABLE passwordresettokens (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    token VARCHAR(255) NOT NULL UNIQUE,
    expiresat TIMESTAMP NOT NULL,
    isused BOOLEAN DEFAULT FALSE,
    createdat TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    usedat TIMESTAMP NULL,
    ipaddress VARCHAR(45) NULL,
    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_password_reset_tokens_token ON passwordresettokens(token);
CREATE INDEX idx_password_reset_tokens_userid_active ON passwordresettokens(userid, expiresat, isused);
CREATE INDEX idx_password_reset_tokens_cleanup ON passwordresettokens(expiresat, isused);

-- Tokens de verificación de email
CREATE TABLE emailverificationtokens (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    token VARCHAR(255) NOT NULL UNIQUE,
    expiresat TIMESTAMP NOT NULL,
    isverified BOOLEAN DEFAULT FALSE,
    createdat TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    verifiedat TIMESTAMP NULL,
    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_email_verification_tokens_token ON emailverificationtokens(token);
CREATE INDEX idx_email_verification_tokens_userid ON emailverificationtokens(userid, expiresat);
CREATE INDEX idx_email_verification_tokens_cleanup ON emailverificationtokens(expiresat, isverified);

-- Actualizar tabla users
ALTER TABLE users ADD COLUMN IF NOT EXISTS isemailverified BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS emailverifiedat TIMESTAMP NULL;

-- Eliminar columna 'code' antigua (ejecutar después de migrar datos si es necesario)
ALTER TABLE users DROP COLUMN IF EXISTS code;

-- Colaboradores
CREATE TABLE collaborators (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    surname VARCHAR(100) NOT NULL,
    email VARCHAR(150),
    userid INT NOT NULL,
    isactive BOOLEAN DEFAULT TRUE,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (userid) REFERENCES users(id)
);

-- Índices para colaboradores
CREATE INDEX idx_collaborators_userid ON collaborators(userid);
CREATE INDEX idx_collaborators_email ON collaborators(email);
CREATE INDEX idx_collaborators_useremail ON collaborators(userid, email);
CREATE INDEX idx_collaborators_usertype ON collaborators(userid, email);

-- Solicitudes de matching entre colaboradores
CREATE TABLE collaboratormatchrequests (
    id SERIAL PRIMARY KEY,
    requesteruserid INT NOT NULL,
    requestercollaboratorid INT NOT NULL,
    targetuserid INT NULL,
    targetcollaboratoremail VARCHAR(150) NOT NULL,
    status matchstatus DEFAULT 'Pending',
    requesteddate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    responsedate TIMESTAMP,
    FOREIGN KEY (requesteruserid) REFERENCES users(id),
    FOREIGN KEY (requestercollaboratorid) REFERENCES collaborators(id),
    FOREIGN KEY (targetuserid) REFERENCES users(id),
    CONSTRAINT uniquerequest UNIQUE (requestercollaboratorid, targetcollaboratoremail)
);

-- Índices para match requests
CREATE INDEX idx_matchrequests_targetstatus ON collaboratormatchrequests(targetuserid, status);
CREATE INDEX idx_matchrequests_requesterstatus ON collaboratormatchrequests(requesteruserid, status);
CREATE INDEX idx_matchrequests_email ON collaboratormatchrequests(targetcollaboratoremail);

-- Matches aceptados entre colaboradores externos (SIN campo email)
CREATE TABLE collaboratormatches (
    id SERIAL PRIMARY KEY,
    collaborator1id INT NOT NULL,
    collaborator2id INT NOT NULL,
    user1id INT NOT NULL,
    user2id INT NOT NULL,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (collaborator1id) REFERENCES collaborators(id),
    FOREIGN KEY (collaborator2id) REFERENCES collaborators(id),
    FOREIGN KEY (user1id) REFERENCES users(id),
    FOREIGN KEY (user2id) REFERENCES users(id),
    CONSTRAINT uniquematch UNIQUE (collaborator1id, collaborator2id)
);

-- Índices para matches
CREATE INDEX idx_matches_user1 ON collaboratormatches(user1id);
CREATE INDEX idx_matches_user2 ON collaboratormatches(user2id);
CREATE INDEX idx_matches_collaborators ON collaboratormatches(collaborator1id, collaborator2id);


-- ===== SISTEMA SEPARADO DE TRANSACCIONES GENERALES =====

-- Transacciones individuales (sin afectar proyectos)
-- ===== TRANSACCIONES INDIVIDUALES =====
CREATE TABLE transactions (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    collaboratorid INT NOT NULL,
    totalamount DECIMAL(10,2) NOT NULL,
    description VARCHAR(255),
    splittype splittype DEFAULT 'Equal',
    whopaid VARCHAR(20) NOT NULL DEFAULT 'user',
    totalreimbursement DECIMAL(10,2) DEFAULT 0.00,
    netamount DECIMAL(10,2) GENERATED ALWAYS AS (totalamount - totalreimbursement) STORED,
    transactiondate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (userid) REFERENCES users(id),
    FOREIGN KEY (collaboratorid) REFERENCES collaborators(id),
    CONSTRAINT check_whopaid CHECK (whopaid IN ('user', 'collaborator')),
    CONSTRAINT check_totalreimbursement CHECK (totalreimbursement >= 0),
    CONSTRAINT check_totalreimbursement_not_exceed CHECK (totalreimbursement <= totalamount)
);

CREATE INDEX idx_transactions_userdate ON transactions(userid, transactiondate);
CREATE INDEX idx_transactions_collaboratordate ON transactions(collaboratorid, transactiondate);
CREATE INDEX idx_transactions_splittype ON transactions(splittype);
CREATE INDEX idx_transactions_whopaid ON transactions(whopaid);

-- ===== REINTEGROS DE TRANSACCIONES =====
CREATE TABLE transactionreimbursements (
    id SERIAL PRIMARY KEY,
    transactionid INT NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    description VARCHAR(255),
    reimbursementdate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (transactionid) REFERENCES transactions(id) ON DELETE CASCADE,
    CONSTRAINT positive_reimbursement_amount CHECK (amount > 0)
);

CREATE INDEX idx_reimbursements_transaction ON transactionreimbursements(transactionid);

-- ===== SPLITS DE TRANSACCIONES =====
CREATE TABLE transactionsplits (
    id SERIAL PRIMARY KEY,
    transactionid INT NOT NULL,
    collaboratorid INT NULL,
    userid INT NULL,
    amount DECIMAL(10,2) NOT NULL,
    sharepercentage DECIMAL(5,2),
    ispayer BOOLEAN DEFAULT FALSE,
    issettled BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (transactionid) REFERENCES transactions(id) ON DELETE CASCADE,
    FOREIGN KEY (collaboratorid) REFERENCES collaborators(id),
    FOREIGN KEY (userid) REFERENCES users(id),
    CONSTRAINT check_collaborator_or_user CHECK (
        (collaboratorid IS NOT NULL AND userid IS NULL) OR 
        (collaboratorid IS NULL AND userid IS NOT NULL)
    ),
    CONSTRAINT check_amount_not_negative CHECK (amount >= 0)
);

CREATE INDEX idx_transactionsplits_transactioncollaborator ON transactionsplits(transactionid, collaboratorid);
CREATE INDEX idx_transactionsplits_transactionuser ON transactionsplits(transactionid, userid);
CREATE INDEX idx_transactionsplits_collaboratorsettled ON transactionsplits(collaboratorid, issettled);
CREATE INDEX idx_transactionsplits_usersettled ON transactionsplits(userid, issettled);
CREATE INDEX idx_transactionsplits_payerstatus ON transactionsplits(ispayer, issettled);

-- ===== MÓDULO DE AHORROS =====

CREATE TABLE currencies (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    symbol VARCHAR(10) NOT NULL,
    country VARCHAR(100) NOT NULL,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO currencies (Id, Name, Symbol, Country) VALUES
(1, 'United States Dollar', '$', 'United States'),
(2, 'Euro', '€', 'Eurozone'),
(3, 'British Pound Sterling', '£', 'United Kingdom'),
(4, 'Guarani', '₲', 'Paraguay'),
(5, 'Argentine Peso', '$', 'Argentina'),
(6, 'Real', 'R$', 'Brazil'),
(7, 'Other', '$', '---');

-- Tabla de tipos de progresión de ahorro
CREATE TABLE savingsprogressiontypes (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT NOT NULL
);

-- Datos iniciales
INSERT INTO savingsprogressiontypes (id, name, description) VALUES
(1, 'Fixed', 'Fixed amount per installment - the same amount is saved in each period'),
(2, 'Ascending', 'Ascending amounts - each installment increases by adding a fixed increment to the previous amount'),
(3, 'Descending', 'Descending amounts - each installment decreases by subtracting a fixed increment from the previous amount'),
(4, 'Random', 'Random amounts - installments are shuffled randomly based on an ascending progression'),
(5, 'FreeForm', 'Free form - no predefined installments, user adds deposits freely until reaching the target amount');

-- Tabla de estados de ahorro
CREATE TABLE savingsstatus (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT NOT NULL
);

INSERT INTO savingsstatus (id, name, description) VALUES
(1, 'Active', 'Savings goal is currently active and accepting deposits'),
(2, 'Completed', 'Savings goal has been completed - target amount reached'),
(3, 'Paused', 'Savings goal is temporarily paused'),
(4, 'Cancelled', 'Savings goal has been cancelled by the user');

-- Tabla de estados de cuota
CREATE TABLE installmentstatus (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT NOT NULL
);

INSERT INTO installmentstatus (id, name, description) VALUES
(1, 'Pending', 'Installment has not been paid yet'),
(2, 'Paid', 'Installment has been fully paid'),
(3, 'Skipped', 'Installment was intentionally skipped by the user');

-- Tabla de frecuencias de ahorro programado
CREATE TABLE savingsfrequencies (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT NOT NULL
);

INSERT INTO savingsfrequencies (id, name, description) VALUES
(1, 'Monthly', 'Payment is due once per month on the same day as the start date');

-- Meta de ahorro principal
CREATE TABLE savingsgoals (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    currencyid INT NOT NULL,

    -- Información básica
    name VARCHAR(200) NOT NULL,
    description TEXT,
    targetamount BIGINT NOT NULL, -- Monto objetivo total (entero)
    currentamount BIGINT DEFAULT 0, -- Monto acumulado actual

    -- Configuración de cuotas (NULL para FreeForm)
    progressiontypeid INT NOT NULL,
    numberofinstallments INT NULL, -- NULL para FreeForm
    baseamount BIGINT NULL, -- NULL para FreeForm
    incrementamount BIGINT NULL, -- Solo para Ascending/Descending

    -- Estado y fechas
    statusid INT NOT NULL DEFAULT 1, -- Default: Active
    startdate DATE NOT NULL,
    expectedenddate DATE NULL, -- Calculado en backend
    completeddate TIMESTAMP NULL,

    -- Timestamps
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (currencyid) REFERENCES currencies(id),
    FOREIGN KEY (progressiontypeid) REFERENCES savingsprogressiontypes(id),
    FOREIGN KEY (statusid) REFERENCES savingsstatus(id),

    -- Validaciones
    CONSTRAINT check_target_positive CHECK (targetamount > 0),
    CONSTRAINT check_current_not_negative CHECK (currentamount >= 0),
    CONSTRAINT check_current_not_exceed_target CHECK (currentamount <= targetamount),
    CONSTRAINT check_freeform_nulls CHECK (
        (progressiontypeid = 5 AND numberofinstallments IS NULL AND baseamount IS NULL) OR
        (progressiontypeid != 5 AND numberofinstallments IS NOT NULL AND baseamount IS NOT NULL)
    ),
    CONSTRAINT check_base_positive CHECK (baseamount IS NULL OR baseamount > 0),
    CONSTRAINT check_installments_positive CHECK (numberofinstallments IS NULL OR numberofinstallments > 0),
    CONSTRAINT check_increment_for_progression CHECK (
        (progressiontypeid IN (1, 5, 6) AND incrementamount IS NULL) OR
        (progressiontypeid IN (2, 3, 4) AND incrementamount IS NOT NULL AND incrementamount > 0)
    )
);

-- Cuotas individuales de ahorro
CREATE TABLE savingsinstallments (
    id SERIAL PRIMARY KEY,
    savingsgoalid INT NOT NULL,

    -- Información de la cuota
    installmentnumber INT NOT NULL, -- Número de cuota (1, 2, 3...)
    amount BIGINT NOT NULL, -- Monto de esta cuota específica
    statusid INT NOT NULL DEFAULT 1, -- Default: Pending

    -- Fechas
    duedate DATE NULL, -- Fecha sugerida (opcional)
    paiddate TIMESTAMP NULL,

    -- Metadata
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (savingsgoalid) REFERENCES savingsgoals(id) ON DELETE CASCADE,
    FOREIGN KEY (statusid) REFERENCES installmentstatus(id),

    -- Validaciones
    CONSTRAINT check_installment_amount_positive CHECK (amount > 0),
    CONSTRAINT check_installment_number_positive CHECK (installmentnumber > 0),
    CONSTRAINT unique_installment_per_goal UNIQUE (savingsgoalid, installmentnumber)
);

-- Depósitos/pagos realizados
CREATE TABLE savingsdeposits (
    id SERIAL PRIMARY KEY,
    savingsgoalid INT NOT NULL,
    installmentid INT NULL, -- NULL si es depósito libre (FreeForm o pago adicional)

    amount BIGINT NOT NULL,
    description VARCHAR(255),
    depositdate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (savingsgoalid) REFERENCES savingsgoals(id) ON DELETE CASCADE,
    FOREIGN KEY (installmentid) REFERENCES savingsinstallments(id) ON DELETE SET NULL,

    CONSTRAINT check_deposit_positive CHECK (amount > 0)
);

-- ===== ÍNDICES PARA AHORROS =====

-- Índices para savingsgoals
CREATE INDEX idx_savingsgoals_user_status ON savingsgoals(userid, statusid);
CREATE INDEX idx_savingsgoals_currency ON savingsgoals(currencyid);
CREATE INDEX idx_savingsgoals_progression_status ON savingsgoals(progressiontypeid, statusid);
CREATE INDEX idx_savingsgoals_status ON savingsgoals(statusid);
CREATE INDEX idx_savingsgoals_user_progression ON savingsgoals(userid, progressiontypeid);

-- Índices para savingsinstallments
CREATE INDEX idx_savingsinstallments_goal_status ON savingsinstallments(savingsgoalid, statusid);
CREATE INDEX idx_savingsinstallments_goal_number ON savingsinstallments(savingsgoalid, installmentnumber);
CREATE INDEX idx_savingsinstallments_status_duedate ON savingsinstallments(statusid, duedate);
CREATE INDEX idx_savingsinstallments_status ON savingsinstallments(statusid);

-- Índices para savingsdeposits
CREATE INDEX idx_savingsdeposits_goal_date ON savingsdeposits(savingsgoalid, depositdate);
CREATE INDEX idx_savingsdeposits_installment ON savingsdeposits(installmentid);
CREATE INDEX idx_savingsdeposits_goal ON savingsdeposits(savingsgoalid);

-- ===== VISTA ÚTIL PARA REPORTES =====

-- Vista que combina información de goals con sus tipos y estados
CREATE VIEW v_savingsgoals_details AS
SELECT 
    sg.id,
    sg.userid,
    sg.name,
    sg.description,
    sg.targetamount,
    sg.currentamount,
    sg.targetamount - sg.currentamount AS remainingamount,
    CASE 
        WHEN sg.targetamount > 0 THEN ROUND((sg.currentamount::NUMERIC / sg.targetamount::NUMERIC) * 100, 2)
        ELSE 0 
    END AS progresspercentage,
    sg.numberofinstallments,
    sg.baseamount,
    sg.incrementamount,
    sg.startdate,
    sg.expectedenddate,
    sg.completeddate,
    sg.datecreated,
    spt.name AS progressiontype,
    spt.description AS progressiondescription,
    ss.name AS status,
    ss.description AS statusdescription,
    c.name AS currencyname,
    c.symbol AS currencysymbol,
    -- Contar cuotas
    (SELECT COUNT(*) FROM savingsinstallments WHERE savingsgoalid = sg.id) AS totalinstallments,
    (SELECT COUNT(*) FROM savingsinstallments WHERE savingsgoalid = sg.id AND statusid = 2) AS paidinstallments,
    (SELECT COUNT(*) FROM savingsinstallments WHERE savingsgoalid = sg.id AND statusid = 1) AS pendinginstallments,
    -- Contar depósitos
    (SELECT COUNT(*) FROM savingsdeposits WHERE savingsgoalid = sg.id) AS totaldeposits
FROM savingsgoals sg
INNER JOIN savingsprogressiontypes spt ON sg.progressiontypeid = spt.id
INNER JOIN savingsstatus ss ON sg.statusid = ss.id
INNER JOIN currencies c ON sg.currencyid = c.id;

-- Vista para cuotas con detalles
CREATE VIEW v_savingsinstallments_details AS
SELECT 
    si.id,
    si.savingsgoalid,
    si.installmentnumber,
    si.amount,
    si.duedate,
    si.paiddate,
    si.datecreated,
    ist.name AS status,
    ist.description AS statusdescription,
    sg.name AS goalname,
    sg.userid,
    -- Total depositado para esta cuota específica
    (SELECT COALESCE(SUM(amount), 0) FROM savingsdeposits WHERE installmentid = si.id) AS totaldepositedforinstallment
FROM savingsinstallments si
INNER JOIN installmentstatus ist ON si.statusid = ist.id
INNER JOIN savingsgoals sg ON si.savingsgoalid = sg.id;

--nuevas tablas

CREATE TYPE travelstatus AS ENUM ('Active', 'Finalized');
CREATE TYPE traveloperationstatus AS ENUM ('Pending', 'Approved', 'Rejected');
CREATE TYPE travelsplittype AS ENUM ('All', 'Selected');

-- =====================================================
-- PARTE 3: ACTUALIZAR TABLA CURRENCIES
-- =====================================================

-- Agregar columna decimalplaces
ALTER TABLE currencies ADD COLUMN IF NOT EXISTS decimalplaces INT DEFAULT 2;

-- Actualizar valores según moneda
UPDATE currencies SET decimalplaces = 0 WHERE id = 4; -- Guaraníes
UPDATE currencies SET decimalplaces = 2 WHERE id IN (1,2,3,5,6,7); -- USD, EUR, GBP, ARS, BRL, Other

-- =====================================================
-- PARTE 4: CREAR TABLA PAYMENTMETHODS
-- =====================================================

CREATE TABLE paymentmethods (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insertar métodos de pago
INSERT INTO paymentmethods (id, name) VALUES
(1, 'Card'),
(2, 'Cash'),
(3, 'Bank')
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- PARTE 5: CREAR TABLA TRAVELS
-- =====================================================

CREATE TABLE travels (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    createdbyuserid INT NOT NULL,
    status travelstatus DEFAULT 'Active',
    startdate DATE,
    enddate DATE,
    defaultcurrencyid INT,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    lastupdatedbyuserid INT,
    updatedat TIMESTAMP,
    finalizeddate TIMESTAMP,
    
    FOREIGN KEY (createdbyuserid) REFERENCES users(id),
    FOREIGN KEY (defaultcurrencyid) REFERENCES currencies(id),
    FOREIGN KEY (lastupdatedbyuserid) REFERENCES users(id)
);

-- =====================================================
-- PARTE 6: CREAR TABLA TRAVELMEMBERS
-- =====================================================

CREATE TABLE travelmembers (
    id SERIAL PRIMARY KEY,
    travelid INT NOT NULL,
    userid INT NOT NULL,
    collaboratorid INT NOT NULL,
    joineddate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (travelid) REFERENCES travels(id) ON DELETE CASCADE,
    FOREIGN KEY (userid) REFERENCES users(id),
    FOREIGN KEY (collaboratorid) REFERENCES collaborators(id),

    CONSTRAINT unique_travel_user UNIQUE (travelid, userid)
);

-- =====================================================
-- PARTE 7: CREAR TABLA TRAVELOPERATIONS
-- =====================================================

CREATE TABLE traveloperations (
    id SERIAL PRIMARY KEY,
    travelid INT NOT NULL,
    createdbyuserid INT NOT NULL,
    currencyid INT NOT NULL,
    paymentmethodid INT NOT NULL,
    whopaidmemberid INT NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    description VARCHAR(255) NOT NULL,
    participanttype travelparticipanttype DEFAULT 'All', -- ✅ NUEVO: Quiénes participan
    splittype splittype DEFAULT 'Equal',                 -- ✅ NUEVO: Cómo se divide
    status traveloperationstatus DEFAULT 'Pending',
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    transactiondate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    lastupdatedbyuserid INT,
    updatedat TIMESTAMP,
    categoryid INT,

    FOREIGN KEY (travelid) REFERENCES travels(id) ON DELETE CASCADE,
    FOREIGN KEY (createdbyuserid) REFERENCES users(id),
    FOREIGN KEY (currencyid) REFERENCES currencies(id),
    FOREIGN KEY (paymentmethodid) REFERENCES paymentmethods(id),
    FOREIGN KEY (whopaidmemberid) REFERENCES travelmembers(id),
    FOREIGN KEY (lastupdatedbyuserid) REFERENCES users(id),
    FOREIGN KEY (categoryid) REFERENCES operationcategories(id),

    CONSTRAINT check_amount_positive CHECK (amount > 0)
);
-- =====================================================
-- PARTE 8: CREAR TABLA TRAVELOPERATIONPARTICIPANTS
-- =====================================================

CREATE TABLE traveloperationparticipants (
    id SERIAL PRIMARY KEY,
    operationid INT NOT NULL,
    travelmemberid INT NOT NULL,
    shareamount DECIMAL(15,2) NOT NULL,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (operationid) REFERENCES traveloperations(id) ON DELETE CASCADE,
    FOREIGN KEY (travelmemberid) REFERENCES travelmembers(id) ON DELETE CASCADE,
    
    CONSTRAINT check_shareamount_not_negative CHECK (shareamount >= 0),
    CONSTRAINT unique_participant_per_operation UNIQUE (operationid, travelmemberid)
);

-- =====================================================
-- PARTE 9: CREAR TABLA TRAVELOPERATIONAPPROVALS
-- =====================================================

CREATE TABLE traveloperationapprovals (
    id SERIAL PRIMARY KEY,
    operationid INT NOT NULL,
    memberid INT NOT NULL,
    status approvalstatus DEFAULT 'Pending',
    approvaldate TIMESTAMP,
    rejectionreason TEXT,

    FOREIGN KEY (operationid) REFERENCES traveloperations(id) ON DELETE CASCADE,
    FOREIGN KEY (memberid) REFERENCES travelmembers(id),

    CONSTRAINT unique_approval UNIQUE (operationid, memberid)
);
-- =====================================================
-- PARTE 14: ATTACHMENTS PARA OPERACIONES
-- =====================================================

CREATE TABLE operationattachments (
    id SERIAL PRIMARY KEY,
    operationid INT NOT NULL,
    externalid VARCHAR(255) NOT NULL,        -- ID genérico del archivo
    storageurl VARCHAR(500) NOT NULL,        -- URL completa
    originalfilename VARCHAR(255) NOT NULL,  -- nombre original del usuario
    filesize INT,                            -- tamaño en bytes
    uploadedbyuserid INT NOT NULL,
    uploadeddate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (operationid) REFERENCES traveloperations(id) ON DELETE CASCADE,
    FOREIGN KEY (uploadedbyuserid) REFERENCES users(id)
);

-- =====================================================
-- PARTE 10: CREAR ÍNDICES
-- =====================================================

-- Índices para paymentmethods
CREATE INDEX idx_paymentmethods_name ON paymentmethods(name);

-- Índices para travels
CREATE INDEX idx_travels_createdbyuser ON travels(createdbyuserid);
CREATE INDEX idx_travels_status ON travels(status);
CREATE INDEX idx_travels_userid_status ON travels(createdbyuserid, status);
CREATE INDEX idx_travels_defaultcurrency ON travels(defaultcurrencyid);

-- Índices para travelmembers
CREATE INDEX idx_travelmembers_travel ON travelmembers(travelid);
CREATE INDEX idx_travelmembers_user ON travelmembers(userid);
CREATE INDEX idx_travelmembers_collaborator ON travelmembers(collaboratorid);
CREATE INDEX idx_travelmembers_traveluser ON travelmembers(travelid, userid);
CREATE INDEX idx_travelmembers_usertravels ON travelmembers(userid, travelid);
CREATE INDEX idx_travelmembers_collaboratortravels ON travelmembers(collaboratorid);

-- Índices para traveloperations
CREATE INDEX idx_traveloperations_travel ON traveloperations(travelid);
CREATE INDEX idx_traveloperations_travelstatus ON traveloperations(travelid, status);
CREATE INDEX idx_traveloperations_createdbyuser ON traveloperations(createdbyuserid);
CREATE INDEX idx_traveloperations_statusdate ON traveloperations(status, datecreated);
CREATE INDEX idx_traveloperations_currency ON traveloperations(currencyid);
CREATE INDEX idx_traveloperations_paymentmethod ON traveloperations(paymentmethodid);
CREATE INDEX idx_traveloperations_whopaid ON traveloperations(whopaidmemberid);
CREATE INDEX idx_traveloperations_transactiondate ON traveloperations(transactiondate);
CREATE INDEX idx_traveloperations_category ON traveloperations(categoryid);
CREATE INDEX idx_traveloperations_travel_category ON traveloperations(travelid, categoryid);

-- Índices para traveloperationparticipants
CREATE INDEX idx_traveloperationparticipants_operation ON traveloperationparticipants(operationid);
CREATE INDEX idx_traveloperationparticipants_member ON traveloperationparticipants(travelmemberid);
CREATE INDEX idx_traveloperationparticipants_operation_member ON traveloperationparticipants(operationid, travelmemberid);

-- Índices para traveloperationapprovals
CREATE INDEX idx_traveloperationapprovals_operation ON traveloperationapprovals(operationid);
CREATE INDEX idx_traveloperationapprovals_member ON traveloperationapprovals(memberid);
CREATE INDEX idx_traveloperationapprovals_operationstatus ON traveloperationapprovals(operationid, status);
CREATE INDEX idx_traveloperationapprovals_memberstatus ON traveloperationapprovals(memberid, status);

-- Índices para operationattachments
CREATE INDEX idx_operationattachments_operation ON operationattachments(operationid);
CREATE INDEX idx_operationattachments_uploadedby ON operationattachments(uploadedbyuserid);
CREATE INDEX idx_operationattachments_upload_date ON operationattachments(uploadeddate);

-- =====================================================
-- PARTE 11: ACTUALIZACIONES FUTURAS
-- =====================================================

-- CREATE TABLE traveloperationpayments (
--     id SERIAL PRIMARY KEY,
--     operationid INT NOT NULL,
--     travelmemberid INT NOT NULL,
--     amount DECIMAL(15,2) NOT NULL,
--     paymentdate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
--     FOREIGN KEY (operationid) REFERENCES traveloperations(id) ON DELETE CASCADE,
--     FOREIGN KEY (travelmemberid) REFERENCES travelmembers(id),
    
--     CONSTRAINT check_payment_positive CHECK (amount > 0)
-- );

-- =====================================================
-- PARTE 12: CATEGORÍAS DE OPERACIONES
-- =====================================================

CREATE TABLE operationcategories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    icon VARCHAR(10) NOT NULL, -- emoji unicode
    color VARCHAR(7) NOT NULL, -- hex color
    isactive BOOLEAN DEFAULT TRUE,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Categorías más comunes de apps como Splitwise, Tricount, etc.
INSERT INTO operationcategories (id, name, icon, color) VALUES
    (1, 'Food & Dining', '🍽️', '#FF6B6B'),
    (2, 'Groceries', '🛒', '#4ECDC4'),
    (3, 'Transportation', '🚗', '#45B7D1'),
    (4, 'Accommodation', '🏨', '#9B59B6'),
    (5, 'Entertainment', '🎭', '#FFA07A'),
    (6, 'Shopping', '🛍️', '#98D8C8'),
    (7, 'Gas & Fuel', '⛽', '#E74C3C'),
    (8, 'Drinks & Bar', '🍻', '#F39C12'),
    (9, 'Coffee & Snacks', '☕', '#D35400'),
    (10, 'Taxi & Uber', '🚕', '#2ECC71'),
    (11, 'Flights', '✈️', '#3498DB'),
    (12, 'Tours & Activities', '🎪', '#E67E22'),
    (13, 'Souvenirs & Gifts', '🎁', '#8E44AD'),
    (14, 'Health & Pharmacy', '💊', '#1ABC9C'),
    (15, 'Parking', '🅿️', '#34495E'),
    (16, 'Tips & Service', '💰', '#F1C40F'),
    (17, 'Insurance', '🛡️', '#7F8C8D'),
    (18, 'Other', '📝', '#BDC3C7')
;

-- Valor por defecto: "Other" para operaciones existentes
UPDATE traveloperations SET categoryid = 18 WHERE categoryid IS NULL;


-- Índices para operationcategories
CREATE INDEX idx_operationcategories_active ON operationcategories(isactive);

-- Índices para traveloperations con categorías
CREATE INDEX idx_traveloperations_category ON traveloperations(categoryid);
CREATE INDEX idx_traveloperations_travel_category ON traveloperations(travelid, categoryid);

-- ✅ FUNCIÓN RPC: Obtener viajes donde el usuario es creador O miembro
CREATE OR REPLACE FUNCTION get_user_travels_with_memberships(user_id INTEGER)
RETURNS TABLE(
    id INTEGER,
    name VARCHAR(200),
    createdbyuserid INTEGER,
    status travelstatus,
    datecreated TIMESTAMP,
    description TEXT,
    startdate DATE,
    enddate DATE,
    defaultcurrencyid INTEGER,
    lastupdatedbyuserid INTEGER,
    updatedat TIMESTAMP,
    finalizeddate TIMESTAMP
)
LANGUAGE sql
SECURITY DEFINER
AS $$
    SELECT 
        t.id,
        t.name,
        t.createdbyuserid,
        t.status,
        t.datecreated,
        t.description,
        t.startdate,
        t.enddate,
        t.defaultcurrencyid,
        t.lastupdatedbyuserid,
        t.updatedat,
        t.finalizeddate
    FROM travels t
    WHERE t.createdbyuserid = user_id
        OR EXISTS (
            SELECT 1 FROM travelmembers tm
            WHERE tm.travelid = t.id AND tm.userid = user_id
        )
    ORDER BY
        COALESCE(t.updatedat, t.datecreated) DESC,
        t.datecreated DESC;
$$;

-- =====================================================
-- PARTE 15: TABLA DE PLAZOS Y TASAS - AHORRO PROGRAMADO
-- =====================================================
-- Almacena los plazos disponibles y sus tasas de interés anual.
-- El rendimiento se calcula con la fórmula de valor futuro de anualidad:
--   FV = P × [(1 + i)^n - 1] / i   donde i = tasa_anual / 12

CREATE TABLE IF NOT EXISTS savingsprogrammedterms (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    term_months INT NOT NULL UNIQUE,
    annual_rate_percentage DECIMAL(5,2) NOT NULL
);

INSERT INTO savingsprogrammedterms (term_months, annual_rate_percentage) VALUES
    (3,  3.00),
    (6,  3.00),
    (9,  3.00),
    (12, 4.00),
    (15, 4.00),
    (18, 4.00),
    (21, 4.00),
    (24, 4.50),
    (36, 7.00),
    (48, 7.50),
    (60, 8.00)
ON CONFLICT (term_months) DO NOTHING;

CREATE INDEX idx_savingsprogrammedterms_months ON savingsprogrammedterms(term_months);

-- =====================================================
-- PARTE 16: COLUMNAS AGREGADAS A TABLAS EXISTENTES
-- =====================================================

ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS frequencyid INT NULL;
ALTER TABLE savingsgoals ADD CONSTRAINT fk_savingsgoals_frequencyid FOREIGN KEY (frequencyid) REFERENCES savingsfrequencies(id);

ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS annual_rate_percentage DECIMAL(5,2) NULL;
ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS payment_period SMALLINT NULL CHECK (payment_period IN (1, 2, 3));

INSERT INTO savingsprogressiontypes (id, name, description) VALUES
(6, 'Scheduled', 'Scheduled savings - fixed monthly deposits with interest yield calculated at maturity')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE savingsgoals DROP CONSTRAINT IF EXISTS check_increment_for_progression;
ALTER TABLE savingsgoals ADD CONSTRAINT check_increment_for_progression CHECK (
    (progressiontypeid IN (1, 5, 6, 7, 8) AND incrementamount IS NULL) OR
    (progressiontypeid IN (2, 3, 4) AND incrementamount IS NOT NULL AND incrementamount > 0)
);

INSERT INTO savingsprogressiontypes (id, name, description) VALUES
(7, 'FixedDeposit', 'Fixed deposit (Plazo Fijo) - single lump-sum deposit locked for a fixed term with simple interest at maturity')
ON CONFLICT (id) DO NOTHING;

INSERT INTO savingsprogressiontypes (id, name, description) VALUES
(8, 'CDA', 'Certificado de Depósito de Ahorro - single lump-sum deposit with higher interest rate, locked for a fixed term')
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- MÓDULO DE PRÉSTAMOS
-- =====================================================

-- Entidades prestamistas
CREATE TABLE loanentities (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    isother BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO loanentities (id, name, isother) VALUES
(1, 'Ueno', false),
(2, 'Itaú', false),
(3, 'Personal', false),
(4, 'Otros', true)
ON CONFLICT (id) DO NOTHING;

-- Plazos/tasas recomendados por entidad
CREATE TABLE loanentityterms (
    id SERIAL PRIMARY KEY,
    loanentityid INT NOT NULL,
    termmonths INT NOT NULL,
    annualratepercentage DECIMAL(5,2) NOT NULL,
    FOREIGN KEY (loanentityid) REFERENCES loanentities(id) ON DELETE CASCADE
);

INSERT INTO loanentityterms (loanentityid, termmonths, annualratepercentage) VALUES
-- Ueno
(1, 3, 90.00),
(1, 6, 85.00),
(1, 12, 80.00),
-- Itaú
(2, 12, 32.00),
(2, 24, 36.00),
(2, 36, 40.00),
(2, 48, 44.00),
(2, 60, 48.00);

-- Tipos de préstamo (propósito del préstamo)
CREATE TABLE loantypes (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT NOT NULL
);

INSERT INTO loantypes (id, name, description) VALUES
(1, 'Personal', 'Personal loan for general expenses'),
(2, 'Hipoteca', 'Mortgage - home purchase or construction'),
(3, 'Auto', 'Vehicle loan'),
(4, 'Tarjeta', 'Credit card debt'),
(5, 'Informal', 'Informal loan between individuals')
ON CONFLICT (id) DO NOTHING;

-- Estado del préstamo
CREATE TABLE loanstatus (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT NOT NULL
);

INSERT INTO loanstatus (id, name, description) VALUES
(1, 'Active', 'Loan is currently active and being paid'),
(2, 'Completed', 'Loan has been fully paid off'),
(3, 'Paused', 'Loan payments are temporarily paused'),
(4, 'Cancelled', 'Loan has been cancelled')
ON CONFLICT (id) DO NOTHING;

-- Préstamos
CREATE TABLE loans (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    currencyid INT NOT NULL,
    loantypeid INT NOT NULL,
    loanentityid INT NOT NULL,
    lendercustomname VARCHAR(200) NULL,

    name VARCHAR(200) NOT NULL,
    description TEXT NULL,

    principalamount BIGINT NOT NULL,
    annualratepercentage DECIMAL(5,2) NOT NULL,
    numberofinstallments INT NOT NULL,

    -- Calculado automáticamente con la fórmula
    calculatedinstallmentamount BIGINT NOT NULL,
    calculatedtotalinterest BIGINT NOT NULL,
    calculatedtotalamount BIGINT NOT NULL,

    -- Real (puede diferir si la entidad aplica cargos adicionales)
    actualinstallmentamount BIGINT NOT NULL,
    actualtotalamount BIGINT NOT NULL,

    currentbalance BIGINT NOT NULL,
    totalpaid BIGINT NOT NULL DEFAULT 0,

    amortizationtype VARCHAR(10) NOT NULL DEFAULT 'french',

    statusid INT NOT NULL DEFAULT 1,
    startdate DATE NOT NULL,
    expectedenddate DATE NULL,
    completeddate TIMESTAMP NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (currencyid) REFERENCES currencies(id),
    FOREIGN KEY (loantypeid) REFERENCES loantypes(id),
    FOREIGN KEY (loanentityid) REFERENCES loanentities(id),
    FOREIGN KEY (statusid) REFERENCES loanstatus(id),

    CONSTRAINT check_loan_principal_positive CHECK (principalamount > 0),
    CONSTRAINT check_loan_installments_positive CHECK (numberofinstallments > 0),
    CONSTRAINT check_loan_rate_positive CHECK (annualratepercentage >= 0),
    CONSTRAINT check_loan_others_name CHECK (loanentityid != 4 OR lendercustomname IS NOT NULL)
);

-- Cuotas del préstamo (tabla de amortización)
CREATE TABLE loaninstallments (
    id SERIAL PRIMARY KEY,
    loanid INT NOT NULL,
    installmentnumber INT NOT NULL,
    duedate DATE NULL,
    totalamount BIGINT NOT NULL,
    principalamount BIGINT NOT NULL,
    interestamount BIGINT NOT NULL,
    remainingbalance BIGINT NOT NULL,
    statusid INT NOT NULL DEFAULT 1,
    paiddate TIMESTAMP NULL,
    paidamount BIGINT NULL,
    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (loanid) REFERENCES loans(id) ON DELETE CASCADE,
    FOREIGN KEY (statusid) REFERENCES installmentstatus(id),

    CONSTRAINT check_loan_installment_amount CHECK (totalamount > 0),
    CONSTRAINT unique_loan_installment UNIQUE (loanid, installmentnumber)
);

-- Pagos realizados
CREATE TABLE loanpayments (
    id SERIAL PRIMARY KEY,
    loanid INT NOT NULL,
    installmentid INT NULL,
    amount BIGINT NOT NULL,
    description VARCHAR(255) NULL,
    paymentdate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (loanid) REFERENCES loans(id) ON DELETE CASCADE,
    FOREIGN KEY (installmentid) REFERENCES loaninstallments(id) ON DELETE SET NULL,

    CONSTRAINT check_loan_payment_positive CHECK (amount > 0)
);

-- Índices
CREATE INDEX idx_loans_user_status ON loans(userid, statusid);
CREATE INDEX idx_loans_user ON loans(userid);
CREATE INDEX idx_loaninstallments_loan_status ON loaninstallments(loanid, statusid);
CREATE INDEX idx_loaninstallments_loan_number ON loaninstallments(loanid, installmentnumber);
CREATE INDEX idx_loanpayments_loan ON loanpayments(loanid);

-- =====================================================
-- PARTE 17: TIPO DE AHORRO "FONDO MUTUO" (aportes y retiros libres)
-- =====================================================
-- A diferencia de los demás tipos, permite retiros. movement_type distingue
-- depósito (1, default) de retiro (2); el default preserva el comportamiento
-- de todos los tipos existentes, que solo insertan depósitos.

ALTER TABLE savingsdeposits ADD COLUMN IF NOT EXISTS movement_type SMALLINT NOT NULL DEFAULT 1 CHECK (movement_type IN (1, 2));
-- NOTA: la columna de arriba quedó con guión bajo por error; el resto del código
-- (DatabaseColumns.MovementType, SavingsDepositEntity) sigue la convención sin
-- guión bajo usada en el resto del schema. Ver fix más abajo (fin del archivo).

INSERT INTO savingsprogressiontypes (id, name, description) VALUES
(9, 'MutualFund', 'Fondo mutuo - aportes y retiros libres, tasa anual informativa, sin monto ni plazo fijo')
ON CONFLICT (id) DO NOTHING;

-- MutualFund (9) tampoco usa incrementamount, igual que Fixed/FreeForm/Scheduled/FixedDeposit/CDA
ALTER TABLE savingsgoals DROP CONSTRAINT IF EXISTS check_increment_for_progression;
ALTER TABLE savingsgoals ADD CONSTRAINT check_increment_for_progression CHECK (
    (progressiontypeid IN (1, 5, 6, 7, 8, 9) AND incrementamount IS NULL) OR
    (progressiontypeid IN (2, 3, 4) AND incrementamount IS NOT NULL AND incrementamount > 0)
);

-- MutualFund (9) tampoco usa numberofinstallments ni baseamount, igual que FreeForm (5):
-- balance libre movido por depósitos/retiros, sin cuota ni monto base fijo.
ALTER TABLE savingsgoals DROP CONSTRAINT IF EXISTS check_freeform_nulls;
ALTER TABLE savingsgoals ADD CONSTRAINT check_freeform_nulls CHECK (
    (progressiontypeid IN (5, 9) AND numberofinstallments IS NULL AND baseamount IS NULL) OR
    (progressiontypeid NOT IN (5, 9) AND numberofinstallments IS NOT NULL AND baseamount IS NOT NULL)
);

-- MutualFund (9) crea la meta con targetamount = 0 (sin monto objetivo fijo, ver
-- saving-manager.service.ts createSavingsGoal), a diferencia de todos los demás tipos.
ALTER TABLE savingsgoals DROP CONSTRAINT IF EXISTS check_target_positive;
ALTER TABLE savingsgoals ADD CONSTRAINT check_target_positive CHECK (
    targetamount > 0 OR progressiontypeid = 9
);

-- Fix: la columna se creó como movement_type (con guión bajo) en la Parte 17,
-- pero DatabaseColumns.MovementType / SavingsDepositEntity esperan "movementtype"
-- (sin guión bajo), igual que el resto de columnas del schema. Renombrar si quedó
-- creada con el nombre viejo; crearla si por algún motivo nunca se aplicó.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'savingsdeposits' AND column_name = 'movement_type'
    ) THEN
        ALTER TABLE savingsdeposits RENAME COLUMN movement_type TO movementtype;
    ELSIF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'savingsdeposits' AND column_name = 'movementtype'
    ) THEN
        ALTER TABLE savingsdeposits ADD COLUMN movementtype SMALLINT NOT NULL DEFAULT 1 CHECK (movementtype IN (1, 2));
    END IF;
END $$;

-- Fix: MutualFund (9) se crea con targetamount = 0 y su currentamount crece libremente
-- con cada aporte, sin techo — check_current_not_exceed_target nunca contempló esto,
-- así que el UPDATE de currentamount fallaba después de insertar el depósito
-- (el depósito quedaba guardado pero el saldo del goal no se actualizaba).
ALTER TABLE savingsgoals DROP CONSTRAINT IF EXISTS check_current_not_exceed_target;
ALTER TABLE savingsgoals ADD CONSTRAINT check_current_not_exceed_target CHECK (
    currentamount <= targetamount OR progressiontypeid = 9
);

CREATE INDEX idx_loanpayments_installment ON loanpayments(installmentid);

-- =====================================================
-- PARTE 18: EDICIÓN DE TRANSACCIONES (atómica)
-- =====================================================
-- Actualiza la transacción, reemplaza sus splits y (si corresponde) su reintegro
-- en una sola transacción de base: si algo falla, no queda nada a medias.
-- p_replace_reimbursement = false conserva los reintegros existentes (caso de
-- transacciones con más de un reintegro, que se gestionan desde el detalle).
-- Si la fecha no cambia se conserva la hora original; si cambia se guarda a las
-- 12:00 para que la UI (que convierte a hora local) no muestre el día anterior.
CREATE OR REPLACE FUNCTION update_transaction_with_splits(
    p_transaction_id INTEGER,
    p_collaborator_id INTEGER,
    p_total_amount DECIMAL(10,2),
    p_description VARCHAR(255),
    p_split_type splittype,
    p_who_paid VARCHAR(20),
    p_transaction_date DATE,
    p_replace_reimbursement BOOLEAN,
    p_reimbursement_amount DECIMAL(10,2),
    p_reimbursement_description VARCHAR(255),
    p_splits JSONB
)
RETURNS SETOF transactions
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_total_reimbursement DECIMAL(10,2);
BEGIN
    IF p_replace_reimbursement THEN
        DELETE FROM transactionreimbursements WHERE transactionid = p_transaction_id;
        v_total_reimbursement := COALESCE(p_reimbursement_amount, 0);
        IF v_total_reimbursement > 0 THEN
            INSERT INTO transactionreimbursements (transactionid, amount, description)
            VALUES (p_transaction_id, v_total_reimbursement, p_reimbursement_description);
        END IF;
    ELSE
        SELECT COALESCE(SUM(amount), 0) INTO v_total_reimbursement
        FROM transactionreimbursements
        WHERE transactionid = p_transaction_id;
    END IF;

    UPDATE transactions SET
        collaboratorid = p_collaborator_id,
        totalamount = p_total_amount,
        description = p_description,
        splittype = p_split_type,
        whopaid = p_who_paid,
        totalreimbursement = v_total_reimbursement,
        transactiondate = CASE
            WHEN p_transaction_date IS NULL OR p_transaction_date = transactiondate::DATE THEN transactiondate
            ELSE p_transaction_date + TIME '12:00'
        END
    WHERE id = p_transaction_id;

    DELETE FROM transactionsplits WHERE transactionid = p_transaction_id;
    INSERT INTO transactionsplits (transactionid, collaboratorid, userid, amount, sharepercentage, ispayer)
    SELECT
        p_transaction_id,
        (s->>'collaboratorid')::INTEGER,
        (s->>'userid')::INTEGER,
        (s->>'amount')::DECIMAL(10,2),
        (s->>'sharepercentage')::DECIMAL(5,2),
        (s->>'ispayer')::BOOLEAN
    FROM jsonb_array_elements(p_splits) AS s;

    RETURN QUERY SELECT * FROM transactions WHERE id = p_transaction_id;
END;
$$;

-- =====================================================
-- PARTE 19: ENTIDADES FINANCIERAS (generaliza loanentities) - issue #216
-- =====================================================
-- Un único catálogo de entidades para préstamos, ahorros y cuentas.
-- Se renombra la tabla (conserva ids 1-4 y las FKs de loans/loanentityterms);
-- las columnas loanentityid NO se renombran para no romper el código existente.
-- userid NULL = entidad del sistema (visible para todos, solo lectura);
-- userid con valor = entidad creada por ese usuario.
-- type: 1 Bank, 2 Cooperative, 3 Cash, 4 Person, 5 Other

ALTER TABLE loanentities RENAME TO financialinstitutions;

ALTER TABLE financialinstitutions ADD COLUMN IF NOT EXISTS type SMALLINT NOT NULL DEFAULT 5 CHECK (type BETWEEN 1 AND 5);
ALTER TABLE financialinstitutions ADD COLUMN IF NOT EXISTS userid INT NULL REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE financialinstitutions ADD COLUMN IF NOT EXISTS datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

UPDATE financialinstitutions SET type = 1 WHERE id IN (1, 2); -- Ueno, Itaú
UPDATE financialinstitutions SET type = 4 WHERE id = 3;       -- Personal
UPDATE financialinstitutions SET type = 5 WHERE id = 4;       -- Otros

INSERT INTO financialinstitutions (id, name, isother, type) VALUES
(5, 'Cooperativa Universitaria', false, 2),
(6, 'Efectivo', false, 3)
ON CONFLICT (id) DO NOTHING;

-- Los ids se insertaron a mano: mover la secuencia para que las entidades de usuario no colisionen
SELECT setval(pg_get_serial_sequence('financialinstitutions', 'id'), (SELECT MAX(id) FROM financialinstitutions));

-- El nombre no se repite entre las del sistema ni dentro de las de un mismo usuario
CREATE UNIQUE INDEX IF NOT EXISTS ux_financialinstitutions_user_name
    ON financialinstitutions (COALESCE(userid, 0), lower(name));
CREATE INDEX IF NOT EXISTS idx_financialinstitutions_user ON financialinstitutions(userid);

-- =====================================================
-- PARTE 19.1: DESACTIVAR RLS EN EL MÓDULO DE PRÉSTAMOS
-- =====================================================
-- Estas tablas se crearon con Row Level Security activado y sin políticas: la API
-- (que usa la key anon desde el servidor) no veía ninguna fila ni podía insertar.
-- El resto del schema funciona sin RLS; se igualan para que la API pueda leerlas.

ALTER TABLE financialinstitutions DISABLE ROW LEVEL SECURITY;
ALTER TABLE loanentityterms DISABLE ROW LEVEL SECURITY;
ALTER TABLE loantypes DISABLE ROW LEVEL SECURITY;
ALTER TABLE loanstatus DISABLE ROW LEVEL SECURITY;
ALTER TABLE loans DISABLE ROW LEVEL SECURITY;
ALTER TABLE loaninstallments DISABLE ROW LEVEL SECURITY;
ALTER TABLE loanpayments DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 20: AHORROS VINCULADOS A UNA ENTIDAD FINANCIERA - issue #217
-- =====================================================
-- En qué entidad está cada ahorro. NULL permitido: metas antiguas y metas "sobre"
-- (tipos 1-5 sin entidad, que no suman al patrimonio). Para los tipos 6-9
-- (Scheduled, FixedDeposit, CDA, MutualFund) la entidad la exige el backend.
-- ON DELETE RESTRICT (default): no se puede borrar una entidad con ahorros vinculados.

ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS institutionid INT NULL REFERENCES financialinstitutions(id);
CREATE INDEX IF NOT EXISTS idx_savingsgoals_institution ON savingsgoals(institutionid);

-- =====================================================
-- PARTE 21: RUEDA (Rotating), LIQUIDEZ POR TIPO Y ESTADO WITHDRAWN - issue #218
-- =====================================================

-- Liquidez de cada tipo de ahorro (para el patrimonio):
-- 1 Immediate, 2 Days, 3 Locked, NULL = depende de la meta (tipos 1-5: con entidad
-- es inmediata, sin entidad es un "sobre" y no suma). Ver resources/net-worth-model.md
ALTER TABLE savingsprogressiontypes ADD COLUMN IF NOT EXISTS liquidity SMALLINT NULL CHECK (liquidity IN (1, 2, 3));

-- Rueda: cuota fija mensual, sin interés, se devuelve en una fecha posterior a la
-- última cuota (o antes si se gana el sorteo). No se puede retirar antes.
INSERT INTO savingsprogressiontypes (id, name, description) VALUES
(10, 'Rotating', 'Rotating savings (rueda) - fixed monthly installments without interest, paid out after the last installment or when winning the draw')
ON CONFLICT (id) DO NOTHING;

UPDATE savingsprogressiontypes SET liquidity = 2 WHERE id = 9;              -- MutualFund
UPDATE savingsprogressiontypes SET liquidity = 3 WHERE id IN (6, 7, 8, 10); -- Scheduled, FixedDeposit, CDA, Rotating

-- Rotating (10) no usa incrementAmount; usa numberofinstallments y baseamount (queda en el
-- grupo NOT IN (5, 9) de check_freeform_nulls, que no cambia)
ALTER TABLE savingsgoals DROP CONSTRAINT IF EXISTS check_increment_for_progression;
ALTER TABLE savingsgoals ADD CONSTRAINT check_increment_for_progression CHECK (
    (progressiontypeid IN (1, 5, 6, 7, 8, 9, 10) AND incrementamount IS NULL) OR
    (progressiontypeid IN (2, 3, 4) AND incrementamount IS NOT NULL AND incrementamount > 0)
);

-- Cobro: payoutdate = fecha estimada mientras no se cobra (obligatoria en la rueda) y
-- fecha real al cobrar; payoutamount = monto efectivamente cobrado (al pasar a Withdrawn)
ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS payoutdate DATE NULL;
ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS payoutamount BIGINT NULL CHECK (payoutamount IS NULL OR payoutamount > 0);
ALTER TABLE savingsgoals ADD CONSTRAINT check_rotating_payout CHECK (
    progressiontypeid <> 10 OR (payoutdate IS NOT NULL AND annual_rate_percentage IS NULL)
);

-- Withdrawn: la plata ya se cobró/retiró. Completed sigue sumando al patrimonio (ej. un
-- ahorro programado pagado pero no vencido); Withdrawn y Cancelled no suman.
INSERT INTO savingsstatus (id, name, description) VALUES
(5, 'Withdrawn', 'Savings goal has been paid out or withdrawn - no longer counts toward net worth')
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- PARTE 22: PRÉSTAMOS OTORGADOS (direction) Y AMORTIZACIÓN 'flat' - issue #219
-- =====================================================
-- direction: 1 Borrowed (me prestan, resta al patrimonio), 2 Lent (yo presto, suma).
-- En un préstamo Lent, lendercustomname es el deudor y los pagos son cobros.
ALTER TABLE loans ADD COLUMN IF NOT EXISTS direction SMALLINT NOT NULL DEFAULT 1 CHECK (direction IN (1, 2));
ALTER TABLE loans ADD CONSTRAINT check_loan_lent_debtor CHECK (direction = 1 OR lendercustomname IS NOT NULL);

-- 'flat': tasa total sobre el capital (ej. 10% en 4 meses), no anual.
-- interés = capital × totalratepercentage / 100, repartido en cuotas iguales; la cuota se
-- redondea hacia arriba (a 1.000 en guaraníes). annualratepercentage guarda la tasa anual
-- equivalente (total × 12 / cuotas), solo informativa: convertir y volver pierde precisión.
ALTER TABLE loans ADD COLUMN IF NOT EXISTS totalratepercentage DECIMAL(5,2) NULL CHECK (totalratepercentage IS NULL OR totalratepercentage >= 0);
ALTER TABLE loans ADD CONSTRAINT check_loan_amortization_type CHECK (amortizationtype IN ('french', 'simple', 'flat'));
ALTER TABLE loans ADD CONSTRAINT check_loan_flat_total_rate CHECK (amortizationtype <> 'flat' OR totalratepercentage IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_loans_user_direction_status ON loans(userid, direction, statusid);


-- =====================================================
-- PARTE 22.1: VIAJES MULTIUSUARIO (travelmembers.memberuserid)
-- =====================================================
-- travelmembers.userid es el DUEÑO del registro de colaborador (quien agregó al miembro) y
-- se usa para leer el nombre del colaborador; no es el usuario del miembro. Por eso los
-- demás miembros no veían el viaje. memberuserid = usuario real del miembro:
--   - creador: su colaborador interno (email del colaborador = email del usuario)
--   - vinculado: el otro usuario del match del colaborador (collaboratormatches)
--   - NULL: miembro sin cuenta vinculada (no ve el viaje; sus gastos los carga otro miembro)
ALTER TABLE travelmembers ADD COLUMN IF NOT EXISTS memberuserid INT NULL REFERENCES users(id);

UPDATE travelmembers tm
SET memberuserid = c.userid
FROM collaborators c
JOIN users u ON u.id = c.userid
WHERE c.id = tm.collaboratorid
  AND lower(c.email) = lower(u.email)
  AND tm.memberuserid IS NULL;

UPDATE travelmembers tm
SET memberuserid = CASE WHEN cm.collaborator1id = tm.collaboratorid THEN cm.user2id ELSE cm.user1id END
FROM collaboratormatches cm
WHERE (cm.collaborator1id = tm.collaboratorid OR cm.collaborator2id = tm.collaboratorid)
  AND tm.memberuserid IS NULL;

-- userid se repite en un mismo viaje (es el dueño del colaborador): la restricción original
-- impedía tener más de un miembro agregado por la misma persona
ALTER TABLE travelmembers DROP CONSTRAINT IF EXISTS unique_travel_user;

-- Un usuario aparece una sola vez por viaje. Antes de crearlo, verificar que no haya duplicados:
--   SELECT travelid, memberuserid, count(*) FROM travelmembers
--   WHERE memberuserid IS NOT NULL GROUP BY travelid, memberuserid HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS ux_travelmembers_travel_memberuser
    ON travelmembers(travelid, memberuserid) WHERE memberuserid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_travelmembers_memberuser ON travelmembers(memberuserid);

-- =====================================================
-- PARTE 22.2: COBRO DE LA TARJETA EN OPERACIONES DE VIAJE
-- =====================================================
-- Lo que el banco cobró en la moneda local por un gasto con tarjeta (ej. R$ 300 → Gs. 412.000),
-- registrado días después. Es informativo (opción A): las deudas siguen en la moneda de la
-- operación. Cotización real = chargedamount / amount.
ALTER TABLE traveloperations ADD COLUMN IF NOT EXISTS chargedamount BIGINT NULL CHECK (chargedamount IS NULL OR chargedamount > 0);
ALTER TABLE traveloperations ADD COLUMN IF NOT EXISTS chargedcurrencyid INT NULL REFERENCES currencies(id);
ALTER TABLE traveloperations ADD CONSTRAINT check_traveloperation_charge CHECK ((chargedamount IS NULL) = (chargedcurrencyid IS NULL));

-- =====================================================
-- PARTE 22.3: ENTIDAD DEL MEDIO DE PAGO EN OPERACIONES DE VIAJE
-- =====================================================
-- Con qué tarjeta o banco se pagó (ej. tarjeta Itaú). Opcional y solo para los métodos
-- 1 Card y 3 Bank; para efectivo queda NULL. Sirve para el cobro de la tarjeta y para la
-- futura conciliación con MyMoney (#233).
ALTER TABLE traveloperations ADD COLUMN IF NOT EXISTS paymentinstitutionid INT NULL REFERENCES financialinstitutions(id);
CREATE INDEX IF NOT EXISTS idx_traveloperations_paymentinstitution ON traveloperations(paymentinstitutionid);

-- =====================================================
-- PARTE 23: CUENTAS LÍQUIDAS (#220)
-- =====================================================
-- Plata que no es ahorro ni préstamo: cuentas a la vista y efectivo.
-- Regla contra el doble conteo: si la plata de una entidad ya está registrada como ahorros
-- (ej. los ahorros "Ña" en la Coop Universitaria), NO se crea además una cuenta para esa
-- entidad; solo el excedente que no figura en ningún ahorro.
CREATE TABLE IF NOT EXISTS accounts (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    institutionid INT NOT NULL,
    currencyid INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    -- 1 Checking (cuenta corriente), 2 SavingsAccount (caja de ahorro), 3 Cash (efectivo)
    type SMALLINT NOT NULL,
    isactive BOOLEAN NOT NULL DEFAULT TRUE,
    notes TEXT NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (institutionid) REFERENCES financialinstitutions(id),
    FOREIGN KEY (currencyid) REFERENCES currencies(id),
    CONSTRAINT check_account_type CHECK (type IN (1, 2, 3))
);

CREATE INDEX IF NOT EXISTS idx_accounts_user_active ON accounts(userid, isactive);
-- Un nombre de cuenta por usuario (sin distinguir mayúsculas)
CREATE UNIQUE INDEX IF NOT EXISTS ux_accounts_user_name ON accounts(userid, lower(name));

ALTER TABLE accounts DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 24: SALDOS MENSUALES DE CUENTAS (#221)
-- =====================================================
-- Una foto del saldo por cuenta y por mes; el saldo actual de una cuenta es su último snapshot.
-- Cargar dos veces el mismo mes actualiza (UNIQUE + upsert), no duplica.
CREATE TABLE IF NOT EXISTS accountbalancesnapshots (
    id SERIAL PRIMARY KEY,
    accountid INT NOT NULL,
    -- Siempre el día 1 del mes
    snapshotdate DATE NOT NULL,
    -- Puede ser negativo (ej. cuenta corriente en sobregiro)
    balance BIGINT NOT NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (accountid) REFERENCES accounts(id) ON DELETE CASCADE,
    CONSTRAINT ux_accountbalancesnapshots_account_date UNIQUE (accountid, snapshotdate),
    CONSTRAINT check_snapshot_month_start CHECK (snapshotdate = date_trunc('month', snapshotdate)::date)
);

CREATE INDEX IF NOT EXISTS idx_accountbalancesnapshots_date ON accountbalancesnapshots(snapshotdate);

ALTER TABLE accountbalancesnapshots DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 25: DESTINO PLANEADO DE CADA AHORRO (#226)
-- =====================================================
-- Texto libre opcional: qué se piensa hacer con la plata cuando el ahorro vence o se cobra
-- (ej. "pagar la tarjeta", "renovar en CDA"). Se muestra en el calendario de vencimientos.
ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS planneddestination VARCHAR(200) NULL;

-- =====================================================
-- PARTE 26: TASAS SUGERIDAS DE PRÉSTAMOS REALES
-- =====================================================
-- Las tasas cargadas al crear el módulo eran de ejemplo (Ueno 80–90% TAN) y el formulario las
-- autocompleta. Se deja solo la tasa confirmada: Ueno 12 meses, 22,71% TAN (préstamo real 2026).
-- Sin tasa sugerida el campo queda vacío para cargar la del banco.
DELETE FROM loanentityterms WHERE loanentityid = 1 AND termmonths IN (3, 6);
UPDATE loanentityterms SET annualratepercentage = 22.71 WHERE loanentityid = 1 AND termmonths = 12;

-- =====================================================
-- PARTE 27: TASAS SUGERIDAS DE ITAÚ
-- =====================================================
-- Valores provisorios hasta tener préstamos reales: 15% a 12 meses, 28% para plazos más largos.
UPDATE loanentityterms SET annualratepercentage = 15.00 WHERE loanentityid = 2 AND termmonths = 12;
UPDATE loanentityterms SET annualratepercentage = 28.00 WHERE loanentityid = 2 AND termmonths IN (24, 36, 48, 60);

-- =====================================================
-- PARTE 28: SE QUITAN LAS NOTIFICACIONES PUSH
-- =====================================================
-- El cron con web-push nunca funcionó en Azure Functions (disparador HTTP) y se eliminó del código.
-- La tabla solo guardaba una suscripción de prueba.
DROP TABLE IF EXISTS webpushtoken;

-- =====================================================
-- PARTE 29: CUENTA DE ORIGEN O DESTINO EN COBROS Y PAGOS
-- =====================================================
-- Al cobrar o pagar una cuota (préstamo o ahorro) o al registrar un movimiento de un ahorro, se
-- puede elegir la cuenta por la que entró o salió la plata. Ese saldo se ajusta en el momento
-- (snapshot del mes actual) y la cuenta queda guardada para revertir el ajuste si se borra el
-- movimiento y para la futura conciliación con MyMoney (#233). NULL = no se tocó ningún saldo.
ALTER TABLE loanpayments ADD COLUMN IF NOT EXISTS accountid INT NULL REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE savingsdeposits ADD COLUMN IF NOT EXISTS accountid INT NULL REFERENCES accounts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_loanpayments_account ON loanpayments(accountid);
CREATE INDEX IF NOT EXISTS idx_savingsdeposits_account ON savingsdeposits(accountid);

-- =====================================================
-- PARTE 30: PARÁMETROS FINANCIEROS PARA INDICADORES DE SALUD (#228)
-- =====================================================
-- Ingreso neto y gasto esencial mensuales cargados a mano en el perfil (en la fase 5 se reemplazan
-- por lo importado de MyMoney), más los umbrales de los colores verde/amarillo/rojo.
-- Por ahora todo es en guaraníes (currencyid 4): los indicadores solo miran esa moneda.
CREATE TABLE IF NOT EXISTS userfinancialsettings (
    userid INT PRIMARY KEY,
    currencyid INT NOT NULL DEFAULT 4,
    monthlynetincome BIGINT NULL CHECK (monthlynetincome IS NULL OR monthlynetincome > 0),
    monthlyessentialexpense BIGINT NULL CHECK (monthlyessentialexpense IS NULL OR monthlyessentialexpense > 0),

    -- Meses de colchón: verde si >= green, amarillo si >= yellow, rojo debajo
    cushiongreenmonths DECIMAL(4,1) NOT NULL DEFAULT 6,
    cushionyellowmonths DECIMAL(4,1) NOT NULL DEFAULT 3,
    -- % de ahorro: verde si >= green, amarillo si >= yellow, rojo debajo
    savingsgreenpercentage DECIMAL(5,2) NOT NULL DEFAULT 20,
    savingsyellowpercentage DECIMAL(5,2) NOT NULL DEFAULT 10,
    -- % de cuotas (más bajo es mejor): verde si <= green, amarillo si <= yellow, rojo arriba
    debtgreenpercentage DECIMAL(5,2) NOT NULL DEFAULT 30,
    debtyellowpercentage DECIMAL(5,2) NOT NULL DEFAULT 40,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (currencyid) REFERENCES currencies(id),
    CONSTRAINT check_financialsettings_cushion CHECK (cushiongreenmonths >= cushionyellowmonths AND cushionyellowmonths >= 0),
    CONSTRAINT check_financialsettings_savings CHECK (savingsgreenpercentage >= savingsyellowpercentage AND savingsyellowpercentage >= 0),
    CONSTRAINT check_financialsettings_debt CHECK (debtgreenpercentage <= debtyellowpercentage AND debtgreenpercentage >= 0)
);

ALTER TABLE userfinancialsettings DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 31: MAPEO DE CATEGORÍAS DE MYMONEY (#231)
-- =====================================================
-- Cada categoría de MyMoney (por su id de Firestore) se clasifica para no contar dos veces:
-- un "gasto" que en realidad es plata que va a un ahorro o paga un préstamo es una transferencia,
-- no consumo. La importación mensual (#232) usa esta tabla para decidir qué hacer con cada movimiento.
--   movementtype: 1 Expense (gasto), 2 Income (ingreso). Loans gasto y Loans ingreso son categorías
--                 distintas en MyMoney, con ids distintos, así que se clasifican por separado.
--   kind:         1 Consumption, 2 Transfer, 3 Income, 4 Refund
--                 (gasto: Consumption o Transfer; ingreso: Income, Transfer o Refund)
--   isessential:  solo para Consumption; isextraordinary: solo para Income.
--   accountid / savingsgoalid / loanid: destino opcional de una transferencia (a lo sumo uno).
--   needsreview:  categoría que apareció después de la primera sincronización; se clasificó con el
--                 default de su tipo y se muestra marcada hasta que el usuario la guarde.
CREATE TABLE IF NOT EXISTS mymoneycategorymappings (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    categoryexternalid VARCHAR(64) NOT NULL,
    categoryname VARCHAR(100) NOT NULL,
    movementtype SMALLINT NOT NULL CHECK (movementtype IN (1, 2)),
    kind SMALLINT NOT NULL,
    isessential BOOLEAN NOT NULL DEFAULT FALSE,
    isextraordinary BOOLEAN NOT NULL DEFAULT FALSE,
    accountid INT NULL,
    savingsgoalid INT NULL,
    loanid INT NULL,
    needsreview BOOLEAN NOT NULL DEFAULT FALSE,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (accountid) REFERENCES accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (savingsgoalid) REFERENCES savingsgoals(id) ON DELETE SET NULL,
    FOREIGN KEY (loanid) REFERENCES loans(id) ON DELETE SET NULL,
    CONSTRAINT ux_mymoneycategorymappings_user_category UNIQUE (userid, categoryexternalid),
    CONSTRAINT check_mymoneycategorymappings_kind CHECK (
        (movementtype = 1 AND kind IN (1, 2)) OR (movementtype = 2 AND kind IN (2, 3, 4))
    ),
    CONSTRAINT check_mymoneycategorymappings_essential CHECK (NOT isessential OR kind = 1),
    CONSTRAINT check_mymoneycategorymappings_extraordinary CHECK (NOT isextraordinary OR kind = 3),
    CONSTRAINT check_mymoneycategorymappings_single_target CHECK (
        num_nonnulls(accountid, savingsgoalid, loanid) <= 1
    )
);

ALTER TABLE mymoneycategorymappings DISABLE ROW LEVEL SECURITY;

-- Mapeo por descripción: el memorándum de un movimiento que empieza con el patrón (sin distinguir
-- mayúsculas, como palabra completa: "Ña 1" no toma "Ña 12") se vincula a una cuenta, un ahorro o un
-- préstamo. Ej. "Ña 12" → programado Itaú, "Aho3" → Aho3, "Rueda" → rueda. Lo usan #232 y #233.
CREATE TABLE IF NOT EXISTS mymoneydescriptionrules (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    pattern VARCHAR(100) NOT NULL CHECK (length(trim(pattern)) > 0),
    accountid INT NULL,
    savingsgoalid INT NULL,
    loanid INT NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (accountid) REFERENCES accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (savingsgoalid) REFERENCES savingsgoals(id) ON DELETE CASCADE,
    FOREIGN KEY (loanid) REFERENCES loans(id) ON DELETE CASCADE,
    CONSTRAINT check_mymoneydescriptionrules_single_target CHECK (
        num_nonnulls(accountid, savingsgoalid, loanid) = 1
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_mymoneydescriptionrules_user_pattern ON mymoneydescriptionrules(userid, lower(pattern));

ALTER TABLE mymoneydescriptionrules DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 32: CUENTA DONDE SE ACREDITÓ EL COBRO DE UN AHORRO
-- =====================================================
-- Al registrar el cobro de un ahorro se puede elegir la cuenta donde entró la plata (#268), pero solo
-- se ajustaba su saldo. Ahora también queda guardada para mostrar "Acreditado en …" en el ahorro.
-- NULL = el cobro no tocó ninguna cuenta.
ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS payoutaccountid INT NULL REFERENCES accounts(id) ON DELETE SET NULL;

-- =====================================================
-- PARTE 33: MOVIMIENTOS IMPORTADOS DESDE MYMONEY (#232)
-- =====================================================
-- Copia de cada movimiento del export de MyMoney, identificado por su id de Firestore (externalid):
-- reimportar el mismo archivo no duplica (upsert por externalid) y actualiza lo editado en MyMoney.
-- Lo que estaba importado dentro del rango (from–to) del archivo y ya no viene, se borró en MyMoney
-- y se borra acá. La clasificación no se copia: sale de mymoneycategorymappings por categoryexternalid,
-- así un cambio en el mapeo vale también para lo ya importado.
--   movementtype: 1 Expense (gasto), 2 Income (ingreso)
CREATE TABLE IF NOT EXISTS importedmovements (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    externalid VARCHAR(64) NOT NULL,
    categoryexternalid VARCHAR(64) NOT NULL,
    movementdate DATE NOT NULL,
    movementtype SMALLINT NOT NULL CHECK (movementtype IN (1, 2)),
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    note VARCHAR(500) NOT NULL DEFAULT '',

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT ux_importedmovements_user_external UNIQUE (userid, externalid)
);

CREATE INDEX IF NOT EXISTS ix_importedmovements_user_date ON importedmovements(userid, movementdate);

ALTER TABLE importedmovements DISABLE ROW LEVEL SECURITY;


-- =====================================================
-- PARTE 34: CONCILIACIÓN DE TRANSFERENCIAS CON CUOTAS (#233)
-- =====================================================
-- Un movimiento importado de MyMoney (aporte a un ahorro o cuota de un préstamo) se concilia con la(s)
-- cuota(s) de my-events que paga. Casi siempre es una, pero un aporte mensual puede pagar varias
-- (Ña 10 septiembre = cuotas 8 a 11). Cada cuota se concilia con un solo movimiento.
-- Reimportar no borra el vínculo (el movimiento se actualiza, no se recrea); si el movimiento se borró
-- en MyMoney o se borra la cuota, el vínculo se va con él, pero el pago queda.
CREATE TABLE IF NOT EXISTS importedmovementlinks (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    importedmovementid INT NOT NULL,
    savingsinstallmentid INT NULL,
    loaninstallmentid INT NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (importedmovementid) REFERENCES importedmovements(id) ON DELETE CASCADE,
    FOREIGN KEY (savingsinstallmentid) REFERENCES savingsinstallments(id) ON DELETE CASCADE,
    FOREIGN KEY (loaninstallmentid) REFERENCES loaninstallments(id) ON DELETE CASCADE,
    CONSTRAINT check_importedmovementlinks_single_installment CHECK (
        num_nonnulls(savingsinstallmentid, loaninstallmentid) = 1
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_importedmovementlinks_savingsinstallment ON importedmovementlinks(savingsinstallmentid) WHERE savingsinstallmentid IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_importedmovementlinks_loaninstallment ON importedmovementlinks(loaninstallmentid) WHERE loaninstallmentid IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_importedmovementlinks_user_movement ON importedmovementlinks(userid, importedmovementid);

ALTER TABLE importedmovementlinks DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 35: RESUMEN MENSUAL POR EMAIL (#263)
-- =====================================================
-- El día 1 un workflow de GitHub llama a POST /api/jobs/monthly-summary y cada usuario recibe un email
-- con lo que vence en el mes, cuotas, cobros, patrimonio, indicadores y lo que falta hacer.
-- Activado por defecto; el idioma es el de la app al guardar los parámetros financieros.
-- Un usuario sin fila en userfinancialsettings también lo recibe (activado y en español).
ALTER TABLE userfinancialsettings ADD COLUMN IF NOT EXISTS monthlysummaryemail BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE userfinancialsettings ADD COLUMN IF NOT EXISTS language VARCHAR(2) NOT NULL DEFAULT 'es';
ALTER TABLE userfinancialsettings DROP CONSTRAINT IF EXISTS check_financialsettings_language;
ALTER TABLE userfinancialsettings ADD CONSTRAINT check_financialsettings_language CHECK (language IN ('es', 'en'));

-- =====================================================
-- PARTE 36: EXPORT V2 DE MYMONEY, AHORROS (#286)
-- =====================================================
-- MyMoney v2 agrega el tipo "saving" con dirección: aporte (deposit), retiro (withdrawal) o
-- rendimiento (yield). En importedmovements no cambia nada: el aporte se guarda como gasto (1), el
-- retiro como ingreso (2) y el rendimiento no se guarda (queda en el ahorro y llega con el retiro).
-- Las categorías de ahorro se mapean con movementtype 3 (Saving), siempre como transferencia (kind 2)
-- y, si se elige, con el ahorro de my-events al que van (nunca cuenta ni préstamo).
ALTER TABLE mymoneycategorymappings DROP CONSTRAINT IF EXISTS mymoneycategorymappings_movementtype_check;
ALTER TABLE mymoneycategorymappings ADD CONSTRAINT mymoneycategorymappings_movementtype_check CHECK (movementtype IN (1, 2, 3));
ALTER TABLE mymoneycategorymappings DROP CONSTRAINT IF EXISTS check_mymoneycategorymappings_kind;
ALTER TABLE mymoneycategorymappings ADD CONSTRAINT check_mymoneycategorymappings_kind CHECK (
    (movementtype = 1 AND kind IN (1, 2)) OR (movementtype = 2 AND kind IN (2, 3, 4)) OR (movementtype = 3 AND kind = 2)
);
ALTER TABLE mymoneycategorymappings DROP CONSTRAINT IF EXISTS check_mymoneycategorymappings_saving_target;
ALTER TABLE mymoneycategorymappings ADD CONSTRAINT check_mymoneycategorymappings_saving_target CHECK (
    movementtype <> 3 OR (accountid IS NULL AND loanid IS NULL)
);

-- Conciliación de un retiro de MyMoney con el cobro de un ahorro de my-events (payoutdate/payoutamount):
-- un vínculo apunta a una cuota de ahorro, a una cuota de préstamo o (nuevo) al ahorro cobrado.
-- Un ahorro se cobra una sola vez, así que se concilia con un solo retiro.
ALTER TABLE importedmovementlinks ADD COLUMN IF NOT EXISTS savingsgoalid INT NULL REFERENCES savingsgoals(id) ON DELETE CASCADE;
ALTER TABLE importedmovementlinks DROP CONSTRAINT IF EXISTS check_importedmovementlinks_single_installment;
ALTER TABLE importedmovementlinks ADD CONSTRAINT check_importedmovementlinks_single_installment CHECK (
    num_nonnulls(savingsinstallmentid, loaninstallmentid, savingsgoalid) = 1
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_importedmovementlinks_savingsgoal ON importedmovementlinks(savingsgoalid) WHERE savingsgoalid IS NOT NULL;

-- =====================================================
-- PARTE 37: SERVIDOR OAUTH DEL CONECTOR DE CLAUDE (#236)
-- =====================================================
-- Cada usuario conecta su propia cuenta de Claude con el login de my-events (OAuth 2.1 con PKCE).
-- Ningún secreto se guarda en claro: códigos y refresh tokens se guardan como hash SHA-256.
--
-- Clientes registrados solos (registro dinámico, RFC 7591): Claude web, escritorio, Claude Code...
-- Son clientes públicos (sin secreto): la seguridad la dan PKCE y las redirect_uri registradas.
CREATE TABLE IF NOT EXISTS oauthclients (
    id SERIAL PRIMARY KEY,
    clientid VARCHAR(64) NOT NULL UNIQUE,
    clientname VARCHAR(200) NOT NULL,
    redirecturis TEXT[] NOT NULL CHECK (cardinality(redirecturis) BETWEEN 1 AND 10),

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE oauthclients DISABLE ROW LEVEL SECURITY;

-- Código que se emite cuando el usuario toca "Permitir": un solo uso (usedat) y vence en minutos.
-- Guarda lo que hay que volver a comprobar al canjearlo: cliente, redirect_uri, PKCE y recurso.
CREATE TABLE IF NOT EXISTS oauthauthorizationcodes (
    id SERIAL PRIMARY KEY,
    codehash VARCHAR(64) NOT NULL UNIQUE,
    clientid INT NOT NULL,
    userid INT NOT NULL,
    redirecturi TEXT NOT NULL,
    codechallenge VARCHAR(128) NOT NULL,
    resource TEXT NULL,
    expiresat TIMESTAMP NOT NULL,
    usedat TIMESTAMP NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (clientid) REFERENCES oauthclients(id) ON DELETE CASCADE,
    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE
);

ALTER TABLE oauthauthorizationcodes DISABLE ROW LEVEL SECURITY;

-- Conexión de un usuario con un cliente (una por cada vez que autoriza). Revocarla corta el acceso al
-- instante: cada access token lleva el id de la conexión y se comprueba en cada llamada al MCP.
CREATE TABLE IF NOT EXISTS oauthgrants (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    clientid INT NOT NULL,
    lastusedat TIMESTAMP NULL,
    revokedat TIMESTAMP NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (clientid) REFERENCES oauthclients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_oauthgrants_user ON oauthgrants(userid);

ALTER TABLE oauthgrants DISABLE ROW LEVEL SECURITY;

-- Refresh tokens con rotación: cada uso marca usedat y emite uno nuevo. Si llega uno ya usado, alguien
-- lo copió: se revoca toda la conexión.
CREATE TABLE IF NOT EXISTS oauthrefreshtokens (
    id SERIAL PRIMARY KEY,
    grantid INT NOT NULL,
    tokenhash VARCHAR(64) NOT NULL UNIQUE,
    expiresat TIMESTAMP NOT NULL,
    usedat TIMESTAMP NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (grantid) REFERENCES oauthgrants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_oauthrefreshtokens_grant ON oauthrefreshtokens(grantid);

ALTER TABLE oauthrefreshtokens DISABLE ROW LEVEL SECURITY;


-- =====================================================
-- PARTE 38: BIENES NO FINANCIEROS EN EL PATRIMONIO (#308)
-- =====================================================
-- Auto, moto, casa, terreno…: suman al patrimonio como "no líquido" y nunca cuentan como plata disponible.
-- El valor se carga a mano (valuationmethod = 1) o se calcula con una depreciación anual desde la compra
-- (valuationmethod = 2). Un bien vendido deja de sumar desde el día de la venta.
CREATE TABLE IF NOT EXISTS assets (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    currencyid INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    -- 1 Vehicle (vehículo), 2 RealEstate (inmueble o terreno), 3 Other
    assettype SMALLINT NOT NULL CHECK (assettype BETWEEN 1 AND 3),
    purchasedate DATE NOT NULL,
    purchaseprice NUMERIC(15, 2) NOT NULL CHECK (purchaseprice > 0),
    -- 1 Manual (valor estimado), 2 Depreciation (% anual sobre el precio de compra)
    valuationmethod SMALLINT NOT NULL CHECK (valuationmethod IN (1, 2)),
    currentvalue NUMERIC(15, 2) NULL CHECK (currentvalue >= 0),
    annualdepreciationpercentage NUMERIC(5, 2) NULL CHECK (annualdepreciationpercentage BETWEEN 0 AND 100),
    solddate DATE NULL,
    saleprice NUMERIC(15, 2) NULL CHECK (saleprice >= 0),
    notes TEXT NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (currencyid) REFERENCES currencies(id),
    CHECK (valuationmethod <> 1 OR currentvalue IS NOT NULL),
    CHECK (valuationmethod <> 2 OR annualdepreciationpercentage IS NOT NULL),
    CHECK (solddate IS NULL OR solddate >= purchasedate)
);

CREATE INDEX IF NOT EXISTS ix_assets_user ON assets(userid);

ALTER TABLE assets DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 39: PLATA RETENIDA EN UNA ENTIDAD INTERVENIDA (#316)
-- =====================================================
-- Banco o cooperativa intervenida / en quiebra: la plata sigue siendo del usuario pero no tiene fecha de retiro.
-- No suma al patrimonio ni cuenta como disponible: se muestra aparte. frozensince = desde cuándo está retenida
-- (NULL = no retenida); los meses anteriores de la evolución la siguen sumando.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS frozensince DATE NULL;
ALTER TABLE savingsgoals ADD COLUMN IF NOT EXISTS frozensince DATE NULL;

-- =====================================================
-- PARTE 40: PRESUPUESTO MENSUAL POR CATEGORÍA DE MYMONEY (#309)
-- =====================================================
-- Tope mensual de una categoría de consumo de MyMoney (categoryexternalid = id de Firestore, como en el mapeo).
-- Cada cambio guarda una fila desde un mes (validfrom = día 1): el tope de un mes sale de la última fila
-- con validfrom <= ese mes, así cambiar el tope no altera los meses anteriores.
--   source 1 = cargado en my-events: gana sobre MyMoney. amount NULL = volver a usar el de MyMoney; 0 = sin tope.
--   source 2 = traído del export de MyMoney: se guarda una fila solo cuando el tope cambió. 0 = sin tope.
CREATE TABLE IF NOT EXISTS categorybudgets (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    categoryexternalid VARCHAR(64) NOT NULL,
    source SMALLINT NOT NULL CHECK (source IN (1, 2)),
    currencyid INT NOT NULL DEFAULT 4,
    amount NUMERIC(15, 2) NULL CHECK (amount >= 0),
    validfrom DATE NOT NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (currencyid) REFERENCES currencies(id),
    CONSTRAINT ux_categorybudgets_user_category_source_month UNIQUE (userid, categoryexternalid, source, validfrom),
    CONSTRAINT check_categorybudgets_month_start CHECK (validfrom = date_trunc('month', validfrom)::date),
    CONSTRAINT check_categorybudgets_mymoney_amount CHECK (source = 1 OR amount IS NOT NULL)
);

ALTER TABLE categorybudgets DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 41: GASTOS RECURRENTES DETECTADOS EN MYMONEY (#312)
-- =====================================================
-- Los gastos recurrentes se detectan al vuelo a partir de importedmovements; acá solo se guarda lo que el
-- usuario decidió sobre cada uno. recurringkey = id de la categoría de MyMoney | descripción normalizada.
--   status 0 = sin decidir (solo se le cambió el nombre), 1 = confirmado, 2 = ignorado (no vuelve a aparecer).
--   name = nombre elegido por el usuario (NULL = el sugerido).
CREATE TABLE IF NOT EXISTS recurringexpensedecisions (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    recurringkey VARCHAR(600) NOT NULL,
    status SMALLINT NOT NULL DEFAULT 0 CHECK (status IN (0, 1, 2)),
    name VARCHAR(100) NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dateupdated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT ux_recurringexpensedecisions_user_key UNIQUE (userid, recurringkey)
);

ALTER TABLE recurringexpensedecisions DISABLE ROW LEVEL SECURITY;

-- =====================================================
-- PARTE 42: TRANSFERENCIAS DE MYMONEY QUE NO CORRESPONDEN A NINGUNA CUOTA
-- =====================================================
-- En la conciliación, el usuario puede marcar una transferencia como "No corresponde": deja de proponerse
-- y de contar como pendiente. Se guarda como un vínculo sin cuota ni ahorro (ignored = TRUE); Deshacer lo borra.
ALTER TABLE importedmovementlinks ADD COLUMN IF NOT EXISTS ignored BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE importedmovementlinks DROP CONSTRAINT IF EXISTS check_importedmovementlinks_single_installment;
ALTER TABLE importedmovementlinks ADD CONSTRAINT check_importedmovementlinks_single_installment CHECK (
    (ignored AND num_nonnulls(savingsinstallmentid, loaninstallmentid, savingsgoalid) = 0)
    OR (NOT ignored AND num_nonnulls(savingsinstallmentid, loaninstallmentid, savingsgoalid) = 1)
);

-- =====================================================
-- PARTE 43: AVISOS SEMANALES POR EMAIL (#311)
-- =====================================================
-- Los lunes un workflow de GitHub llama a POST /api/jobs/weekly-reminders y cada usuario recibe un solo email
-- con lo que vence en los próximos 7 días y lo que quedó atrasado. Activado por defecto.
-- sentreminders guarda qué se avisó para no repetirlo: reminderkey identifica el aviso (p. ej. la cuota y su
-- vencimiento, o la categoría del presupuesto y el mes). Lo atrasado no se guarda: se recuerda cada semana.
ALTER TABLE userfinancialsettings ADD COLUMN IF NOT EXISTS weeklyremindersemail BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS sentreminders (
    id SERIAL PRIMARY KEY,
    userid INT NOT NULL,
    reminderkey VARCHAR(200) NOT NULL,
    sentat DATE NOT NULL,

    datecreated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT ux_sentreminders_user_key UNIQUE (userid, reminderkey)
);

ALTER TABLE sentreminders DISABLE ROW LEVEL SECURITY;
